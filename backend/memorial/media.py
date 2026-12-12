"""Processamento de mídia: versões redimensionadas de fotos e metadados de vídeo."""

import json
import logging
import re
import subprocess
import tempfile
import uuid
from io import BytesIO
from pathlib import Path

import pypdfium2 as pdfium
from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener

# HEIC/HEIF: o formato padrão da câmera de iPhones e de muitos Android. O Chrome do celular não consegue
# reduzir essas fotos antes do envio (checkin/reduzir.ts), então elas chegam como saíram da câmera.
register_heif_opener()

log = logging.getLogger(__name__)

# Imagens gigantes (bomba de descompressão) viram erro em vez de travar o servidor.
Image.MAX_IMAGE_PIXELS = 60_000_000

# Fotos enviadas pelo celular no check-in
# MPO: JPEG com mais de uma imagem (modo retrato de alguns Samsung). Tudo vira JPEG em gerar_versao_imagem.
FORMATOS_ACEITOS = {"JPEG", "MPO", "PNG", "WEBP", "HEIF", "AVIF"}
FORMATOS_TEXTO = "JPG, PNG, WEBP ou HEIC"
TAMANHO_MAXIMO = 10 * 1024 * 1024  # por foto
MEGAPIXELS_MAXIMO = 40_000_000


class ImagemInvalida(ValueError):
    pass


def validar_imagem_enviada(arquivo):
    """Confere tamanho, formato real (não a extensão) e dimensões de uma foto enviada pelo público.

    Levanta ImagemInvalida com uma mensagem para o visitante. A foto aceita é depois reencodada
    em JPEG sem metadados (gerar_versao_imagem), e o original nunca é guardado.
    """
    if arquivo.size > TAMANHO_MAXIMO:
        raise ImagemInvalida("Cada foto pode ter até 10 MB.")
    try:
        arquivo.seek(0)
        with Image.open(arquivo) as img:
            formato = img.format
            largura, altura = img.size
            img.verify()
    except (UnidentifiedImageError, OSError, SyntaxError, Image.DecompressionBombError):
        raise ImagemInvalida(f"Não conseguimos abrir uma das fotos. Envie em {FORMATOS_TEXTO}.") from None
    finally:
        arquivo.seek(0)
    if formato not in FORMATOS_ACEITOS:
        raise ImagemInvalida(f"Envie as fotos em {FORMATOS_TEXTO}.")
    if largura * altura > MEGAPIXELS_MAXIMO:
        raise ImagemInvalida("Uma das fotos é grande demais. Envie em até 40 megapixels.")


def gerar_versao_imagem(campo, lado_maior):
    """Retorna (ContentFile JPEG, largura, altura) com o lado maior limitado a `lado_maior`.

    Corrige a rotação EXIF (fotos de celular) e remove metadados.
    """
    campo.open("rb")
    campo.seek(0)
    with Image.open(campo) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "L"):
            fundo = Image.new("RGB", img.size, (255, 255, 255))
            if img.mode in ("RGBA", "LA", "P"):
                img = img.convert("RGBA")
                fundo.paste(img, mask=img.split()[-1])
            else:
                fundo.paste(img.convert("RGB"))
            img = fundo
        img.thumbnail((lado_maior, lado_maior), Image.Resampling.LANCZOS)
        buf = BytesIO()
        img.convert("RGB").save(buf, "JPEG", quality=85, optimize=True, progressive=True)
        largura, altura = img.size
    campo.seek(0)
    return ContentFile(buf.getvalue(), name=f"{uuid.uuid4().hex}.jpg"), largura, altura


def ler_metadados_video(caminho):
    """(duração em segundos, codec de vídeo) via ffprobe. Retorna (None, '') se falhar."""
    try:
        saida = subprocess.run(
            [
                "ffprobe", "-v", "error", "-select_streams", "v:0",
                "-show_entries", "stream=codec_name:format=duration",
                "-of", "json", str(caminho),
            ],
            capture_output=True, text=True, timeout=60, check=True,
        )
        dados = json.loads(saida.stdout)
        duracao = float(dados.get("format", {}).get("duration") or 0)
        streams = dados.get("streams") or [{}]
        return (round(duracao) or None), streams[0].get("codec_name", "")
    except (OSError, subprocess.SubprocessError, ValueError) as exc:
        log.warning("ffprobe falhou em %s: %s", caminho, exc)
        return None, ""


def capturar_quadro(caminho, segundo=1.0):
    """Extrai um quadro do vídeo como JPEG (largura máx. 960). Retorna ContentFile ou None."""
    with tempfile.TemporaryDirectory() as tmp:
        destino = Path(tmp) / "capa.jpg"
        try:
            subprocess.run(
                [
                    "ffmpeg", "-y", "-loglevel", "error", "-ss", str(segundo),
                    "-i", str(caminho), "-frames:v", "1",
                    "-vf", "scale='min(960,iw)':-2", "-q:v", "3", str(destino),
                ],
                capture_output=True, timeout=120, check=True,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            log.warning("ffmpeg não gerou capa para %s: %s", caminho, exc)
            return None
        if not destino.exists():
            return None
        return ContentFile(destino.read_bytes(), name=f"{uuid.uuid4().hex}.jpg")


# ---------------------------------------------------------------- informativos em PDF
# O totem não abre PDF: cada página vira uma imagem no envio (lado maior PAGINA_LADO, para ler o texto com zoom)
# e uma miniatura. Jornais escaneados costumam ter 8 a 30 páginas.

PAGINA_LADO = 2400
PAGINA_MINIATURA = 480
CAPA_LADO = 720
PDF_PAGINAS_MAXIMO = 120
PDF_TAMANHO_MAXIMO = 200 * 1024 * 1024

MESES = {
    "jan": "Janeiro", "fev": "Fevereiro", "mar": "Março", "abr": "Abril", "mai": "Maio", "jun": "Junho",
    "jul": "Julho", "ago": "Agosto", "set": "Setembro", "out": "Outubro", "nov": "Novembro", "dez": "Dezembro",
}


class PdfInvalido(ValueError):
    pass


def _ler_bytes(arquivo):
    arquivo.open("rb")
    arquivo.seek(0)
    dados = arquivo.read()
    arquivo.seek(0)
    return dados


def _abrir_pdf(dados):
    if not dados.startswith(b"%PDF"):
        raise PdfInvalido("O arquivo não é um PDF.")
    try:
        return pdfium.PdfDocument(dados)
    except pdfium.PdfiumError:
        raise PdfInvalido("Não conseguimos abrir o PDF (arquivo corrompido ou protegido por senha).") from None


def contar_paginas_pdf(arquivo):
    """Confere o PDF enviado e devolve quantas páginas ele tem. Levanta PdfInvalido com a mensagem para a equipe."""
    if arquivo.size > PDF_TAMANHO_MAXIMO:
        raise PdfInvalido("O PDF pode ter até 200 MB.")
    pdf = _abrir_pdf(_ler_bytes(arquivo))
    try:
        total = len(pdf)
    finally:
        pdf.close()
    if total == 0:
        raise PdfInvalido("O PDF não tem páginas.")
    if total > PDF_PAGINAS_MAXIMO:
        raise PdfInvalido(f"O PDF tem {total} páginas; o limite é {PDF_PAGINAS_MAXIMO}. Divida em edições.")
    return total


def _jpeg(img, lado_maior):
    copia = img.copy()
    copia.thumbnail((lado_maior, lado_maior), Image.Resampling.LANCZOS)
    buf = BytesIO()
    copia.convert("RGB").save(buf, "JPEG", quality=82, optimize=True, progressive=True)
    return ContentFile(buf.getvalue(), name=f"{uuid.uuid4().hex}.jpg"), copia.size


def paginas_do_pdf(arquivo):
    """Gera, página a página: (imagem para leitura, miniatura, largura, altura). Uma página por vez na memória."""
    pdf = _abrir_pdf(_ler_bytes(arquivo))
    try:
        for pagina in pdf:
            largura, altura = pagina.get_size()
            escala = PAGINA_LADO / max(largura, altura, 1)
            img = pagina.render(scale=escala).to_pil()
            pagina.close()
            leitura, (w, h) = _jpeg(img, PAGINA_LADO)
            miniatura, _ = _jpeg(img, PAGINA_MINIATURA)
            yield leitura, miniatura, w, h
            img.close()
    finally:
        pdf.close()


def capa_do_pdf(arquivo):
    """A primeira página como capa do cartão (JPEG de até CAPA_LADO)."""
    pdf = _abrir_pdf(_ler_bytes(arquivo))
    try:
        pagina = pdf[0]
        largura, altura = pagina.get_size()
        img = pagina.render(scale=CAPA_LADO / max(largura, altura, 1)).to_pil()
        return _jpeg(img, CAPA_LADO)[0]
    finally:
        pdf.close()


def ler_nome_do_pdf(nome):
    """Ano e título a partir do nome do arquivo, no padrão dos jornais digitalizados.

    "1995 Dom Bosco In_Out_.pdf" → (1995, "Dom Bosco In · Outubro"); "Dom Bosco Integral.pdf" → (None, "Dom Bosco Integral").
    """
    base = Path(nome).name
    base = re.sub(r"\.pdf$", "", base, flags=re.IGNORECASE)
    m = re.match(r"^\s*((?:19|20)\d\d)\.?\s*(.*)$", base)
    ano, resto = (int(m.group(1)), m.group(2)) if m else (None, base)
    partes = []
    for parte in re.split(r"_+", resto):
        parte = re.sub(r"\s+", " ", parte).strip(" .-")
        if not parte or parte.lower() == "pdf" or (ano and parte == str(ano)):
            continue
        partes.append(MESES.get(parte.lower()[:3], parte) if len(parte) == 3 else parte)
    return ano, " · ".join(partes)[:80]


# ---------------------------------------------------------------- fotos: ano e legenda pelo nome do arquivo
# Para pastas como "álbuns FUNDADORES", em que cada foto tem o próprio ano e assunto no nome:
# "DIRETORA ELIZABETH 1988.jpg" → (1988, "Diretora Elizabeth").

SIGLAS = {"CEE", "DB", "UFMA", "JEMS", "SBPC", "UNDB", "MA", "CRAS", "ONU"}
CONECTIVOS = {"a", "o", "as", "os", "de", "da", "do", "das", "dos", "e", "em", "no", "na", "nos", "nas", "com", "para", "por"}
_ROMANO = re.compile(r"^[IVXLC]+$")
_ANO = re.compile(r"(?<!\d)((?:19|20)\d\d)(?!\d)")


def _palavra(p, primeira):
    """Caixa de título só onde o nome veio em CAIXA ALTA ou com erro de Shift ("MAria"); siglas e romanos ficam."""
    letras = "".join(c for c in p if c.isalpha())
    if not letras:
        return p
    if letras.upper() in SIGLAS or (_ROMANO.match(letras) and len(letras) <= 4 and letras.isupper()):
        return p.upper()
    shift = len(letras) > 2 and letras[:2].isupper() and letras[2:].islower()
    if not (letras.isupper() or shift):
        return p
    p = p.lower()
    if not primeira and p in CONECTIVOS:
        return p
    return p[:1].upper() + p[1:]


def ler_nome_da_foto(nome):
    """Ano (ou None) e legenda a partir do nome do arquivo de uma foto.

    Tira a extensão, o ano, datas e horas de exportação do celular ("em 6 de ago. de 2026, 09_36_11"),
    numeração de cópia ("-1", "(7)", " 2") e acerta a caixa: "1993 II ECONTRO NORTE NORDESTE-1.jpg" →
    (1993, "II Econtro Norte Nordeste").
    """
    base = Path(nome).stem
    base = re.sub(r"\s+em\s+\d{1,2}\s+de\s+\w+\.?\s+de\s+\d{4},?\s*\d\d_\d\d_\d\d", " ", base)
    m = _ANO.search(base)
    ano = int(m.group(1)) if m else None
    if m:
        base = base[: m.start()] + " " + base[m.end():]
    base = re.sub(r"^\s*\d{1,2}[_./-]\d{1,2}[_./-]?\s+", " ", base)  # "08_04_" de "08_04_1987 ..."
    base = re.sub(r"[_]+", " ", base)
    for _ in range(3):  # sobras no fim: "-1", "(7)", "-02", " 2", "CEE4"
        base = re.sub(r"\s*\(\d{1,3}\)\s*$|\s*[-–]\s*\d{1,3}\s*$|\s+\d{1,2}\s*$|(?<=[A-Z])\d{1,2}\s*$", "", base)
    base = re.sub(r"\s+", " ", base).strip(" .,-–")
    palavras = base.split(" ")
    legenda = " ".join(_palavra(p, i == 0) for i, p in enumerate(palavras))
    return ano, legenda[:140]


def imagens_do_pdf(dados):
    """As páginas de um PDF de foto escaneada, cada uma como JPEG (lado maior PAGINA_LADO)."""
    for leitura, _miniatura, _w, _h in paginas_do_pdf(ContentFile(dados, name="foto.pdf")):
        yield leitura.read()


# Nomes que não dizem o que a foto mostra: câmera, celular, scanner ("IMG_9659", "Digitalização em 28 de out…",
# "DESMEMBRAR-03", "cont.-03"). Nesses casos a importação usa a área da pasta como legenda.
_GENERICOS = re.compile(
    r"^(img|dsc|dscn|dcim|pxl|mvimg|foto|fotos|image|imagem|scan|scanner|digitaliz\w*|desmembrar|whatsapp|captura|"
    r"screenshot|sem titulo|untitled|cont|copia|copy|documento)\b",
    re.IGNORECASE,
)


def legenda_generica(legenda):
    """True se a legenda tirada do nome do arquivo não descreve a foto."""
    letras = re.sub(r"[^A-Za-zÀ-ÿ]", "", legenda)
    return len(letras) < 5 or bool(_GENERICOS.match(legenda.strip())) or bool(re.search(r"\d{4,}", legenda))
