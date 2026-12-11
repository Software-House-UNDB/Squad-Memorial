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
