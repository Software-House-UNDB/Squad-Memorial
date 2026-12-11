"""Adiciona as fotos de uma pasta a uma sala, todas com o mesmo ano e a mesma legenda.

As fotos chegam pela entrada padrão como um pacote .tar ou .zip, então nada precisa ser copiado para o
servidor antes. Do Windows (Prompt de Comando), com a pasta no próprio computador:

    tar -cf - -C "C:\\Fotos\\Festival 1985" . | ssh usuario@servidor "cd /opt/composers/memorial &&
      docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_fotos -
      --sala 4 --ano 1985 --legenda 'Festival de música'"     (tudo numa linha só; ver docs/08-operacao.md)

No servidor (pasta já lá): ... importar_fotos /caminho/no/container --sala 4 --ano 1985 --legenda "..."

Opções: --aba informativos | opera (abas próprias, só em sala com a aba ligada), --credito, --simular (confere sem gravar).

--pelo-nome: cada foto ganha o ano e a legenda do próprio nome do arquivo ("DIRETORA ELIZABETH 1988.jpg" vira 1988,
"Diretora Elizabeth"); --ano vira o ano das que não têm ano no nome (sem --ano, elas são puladas e listadas) e
--legenda não é usada. PDFs (fotos escaneadas) entram com uma foto por página.
Cada foto vira um registro de Foto: o sistema gera a versão de exibição e a miniatura, corrige a rotação e tira
os metadados (EXIF), como no envio pelo painel. Arquivos que não são imagem são ignorados e listados no fim.
"""

import io
import os
import sys
import tarfile
import zipfile
from pathlib import Path, PurePosixPath

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Max
from PIL import Image, UnidentifiedImageError

from memorial.media import PdfInvalido, contar_paginas_pdf, imagens_do_pdf, ler_nome_da_foto
from memorial.models import ANO_MINIMO, Foto, Sala, ano_atual

EXTENSOES = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".tif", ".tiff", ".bmp", ".gif"}
MAX_BYTES = 60 * 1024 * 1024  # por foto: fotos escaneadas em alta resolução passam de 20 MB


def _ignorar(nome):
    """Arquivos de sistema que vêm junto da pasta (Windows e macOS)."""
    base = PurePosixPath(nome).name
    return not base or base.startswith(("._", ".")) or base.lower() in {"thumbs.db", "desktop.ini"}


def ler_entrada(entrada):
    """(nome, bytes) de um .tar (lido aos poucos: uma foto por vez na memória) ou de um .zip pela entrada padrão."""
    inicio = entrada.peek(4)[:4] if hasattr(entrada, "peek") else b""
    if inicio == b"PK\x03\x04":
        dados = io.BytesIO(entrada.read())  # o .zip precisa ser lido inteiro (o índice fica no fim)
        with zipfile.ZipFile(dados) as z:
            for info in z.infolist():
                if not info.is_dir() and not _ignorar(info.filename) and info.file_size <= MAX_BYTES:
                    yield info.filename, z.read(info)
        return
    try:
        with tarfile.open(fileobj=entrada, mode="r|*") as t:
            for m in t:
                if m.isfile() and not _ignorar(m.name) and m.size <= MAX_BYTES:
                    yield m.name, t.extractfile(m).read()
    except tarfile.TarError as exc:
        raise CommandError("A entrada não é um pacote .tar nem .zip. Veja o exemplo no início do comando.") from exc


def ler_pasta(caminho):
    pasta = Path(caminho)
    if not pasta.is_dir():
        raise CommandError(f"Pasta não encontrada: {caminho}")
    # sem permissão, o Python percorre a pasta sem avisar e ela parece vazia
    if not os.access(pasta, os.R_OK | os.X_OK):
        raise CommandError(
            f"Sem permissão para ler {caminho}. Libere com: docker compose ... exec -T -u root backend chmod -R a+rX {caminho}"
        )
    for p in sorted(pasta.rglob("*"), key=lambda p: str(p).lower()):
        if p.is_file() and not _ignorar(p.name) and p.stat().st_size <= MAX_BYTES:
            yield str(p.relative_to(pasta)), p.read_bytes()


def _imagem_valida(nome, dados):
    """None se a foto serve; senão, o motivo."""
    if Path(nome).suffix.lower() not in EXTENSOES:
        return "não é imagem"
    try:
        with Image.open(io.BytesIO(dados)) as im:
            im.verify()
    except (UnidentifiedImageError, OSError, SyntaxError):
        return "imagem corrompida ou formato não reconhecido"
    return None


class Command(BaseCommand):
    help = "Adiciona as fotos de uma pasta (ou de um .tar/.zip pela entrada padrão) a uma sala, com o mesmo ano e legenda."

    def add_arguments(self, parser):
        parser.add_argument("origem", help='Pasta no servidor, ou "-" para ler um .tar/.zip da entrada padrão.')
        parser.add_argument("--sala", type=int, required=True, help="Número da sala (1 a 6). Artes é a 4.")
        parser.add_argument("--ano", type=int, help="Ano de todas as fotos (com --pelo-nome: das que não têm ano no nome).")
        parser.add_argument("--legenda", help="Legenda de todas as fotos (até 140 caracteres). Não vale com --pelo-nome.")
        parser.add_argument(
            "--pelo-nome", action="store_true",
            help="Ano e legenda de cada foto saem do nome do arquivo (revise depois no painel).",
        )
        parser.add_argument(
            "--aba", choices=Foto.Colecao.values, default=Foto.Colecao.FOTOS,
            help="fotos (padrão), informativos (Sala 01) ou opera (Sala de Artes).",
        )
        parser.add_argument("--credito", default="", help="Crédito/fonte (opcional).")
        parser.add_argument("--simular", action="store_true", help="Confere tudo e mostra o que faria, sem gravar.")

    def handle(self, *args, origem, sala, ano, legenda, pelo_nome, aba, credito, simular, **opcoes):
        try:
            s = Sala.objects.get(numero=sala)
        except Sala.DoesNotExist as exc:
            raise CommandError(f"Não existe a sala {sala}.") from exc
        if pelo_nome:
            legenda = ""
        else:
            legenda = " ".join((legenda or "").split())
            if ano is None or not legenda:
                raise CommandError("Informe --ano e --legenda (ou use --pelo-nome para tirar os dois do nome de cada arquivo).")
            if len(legenda) > 140:
                raise CommandError(f"A legenda tem {len(legenda)} caracteres; o máximo é 140.")
        if ano is not None and not ANO_MINIMO <= ano <= ano_atual():
            raise CommandError(f"O ano precisa estar entre {ANO_MINIMO} e {ano_atual()}.")
        nome_aba = Foto.Colecao(aba).label.split(" (")[0]
        if not s.tem_aba(aba):
            raise CommandError(f'{s} não tem a aba {nome_aba}. Ligue "aba {nome_aba}" na sala ou use --aba fotos.')

        destino = f"{s} › {nome_aba}"
        if pelo_nome:
            extra = f"; sem ano no nome: {ano}" if ano else "; sem ano no nome: pula"
            self.stdout.write(f"{destino}, ano e legenda pelo nome do arquivo{extra}.")
        else:
            self.stdout.write(f"{destino}, ano {ano}, legenda \"{legenda}\".")
        arquivos = ler_entrada(sys.stdin.buffer) if origem == "-" else ler_pasta(origem)
        ordem = (Foto.objects.filter(sala=s).aggregate(m=Max("ordem"))["m"] or 0) + 1
        gravadas, recebidos, ignorados = 0, 0, []
        for nome, dados, ano_foto, legenda_foto in self._fotos(arquivos, ano, legenda, pelo_nome, ignorados):
            recebidos += 1
            if ano_foto is None:
                continue
            rotulo = f"{nome}  →  {ano_foto} · {legenda_foto}" if pelo_nome else nome
            if simular:
                gravadas += 1
                self.stdout.write(f"  ok  {rotulo}")
                continue
            foto = Foto(sala=s, colecao=aba, ano=ano_foto, legenda=legenda_foto, credito=credito, ordem=ordem + gravadas)
            foto.imagem.save(PurePosixPath(nome).name, ContentFile(dados), save=False)
            try:
                foto.full_clean()
                foto.save()  # gera a versão de exibição e a miniatura
            except (ValidationError, OSError) as exc:
                foto.imagem.delete(save=False)
                ignorados.append(f"{nome} ({exc})")
                continue
            gravadas += 1
            self.stdout.write(f"  ok  {rotulo}")
        if not recebidos and not ignorados:
            raise CommandError("Nenhum arquivo recebido. Confira o caminho da pasta.")
        self._ignorados(ignorados)
        if simular:
            self.stdout.write(self.style.WARNING(f"Simulação: {gravadas} foto(s) seriam adicionadas; nada foi gravado."))
            return
        self.stdout.write(self.style.SUCCESS(
            f"{gravadas} foto(s) adicionada(s) em {destino}. Os totens mostram na próxima atualização (até 5 min)."
        ))

    def _fotos(self, arquivos, ano, legenda, pelo_nome, ignorados):
        """(nome, bytes da imagem, ano, legenda) de cada foto; ano None = pular (já anotado em `ignorados`).

        Um PDF vira uma foto por página ("nome-p2.jpg", legenda com "página 2" quando há mais de uma).
        """
        for nome, dados in arquivos:
            ano_foto, legenda_foto = ano, legenda
            if pelo_nome:
                ano_nome, legenda_foto = ler_nome_da_foto(nome)
                ano_foto = ano_nome or ano
                legenda_foto = legenda_foto or "Foto"
            if Path(nome).suffix.lower() == ".pdf":
                try:
                    total = contar_paginas_pdf(ContentFile(dados, name="foto.pdf"))
                except PdfInvalido as exc:
                    ignorados.append(f"{nome} ({exc})")
                    yield nome, b"", None, ""
                    continue
                if ano_foto is None:
                    ignorados.append(f"{nome} (sem ano no nome: use --ano)")
                    yield nome, b"", None, ""
                    continue
                for n, jpeg in enumerate(imagens_do_pdf(dados), start=1):
                    leg = f"{legenda_foto} (página {n})"[:140] if total > 1 else legenda_foto
                    yield f"{Path(nome).with_suffix('')}-p{n}.jpg", jpeg, ano_foto, leg
                continue
            motivo = _imagem_valida(nome, dados)
            if motivo:
                ignorados.append(f"{nome} ({motivo})")
                yield nome, b"", None, ""
            elif ano_foto is None:
                ignorados.append(f"{nome} (sem ano no nome: use --ano)")
                yield nome, b"", None, ""
            else:
                yield nome, dados, ano_foto, legenda_foto

    def _ignorados(self, ignorados):
        if ignorados:
            self.stdout.write(self.style.WARNING(f"{len(ignorados)} arquivo(s) ignorado(s):"))
            for i in ignorados:
                self.stdout.write(f"  {i}")
