"""Adiciona as fotos de uma pasta a uma sala, todas com o mesmo ano e a mesma legenda.

As fotos chegam pela entrada padrão como um pacote .tar ou .zip, então nada precisa ser copiado para o
servidor antes. Do Windows (Prompt de Comando), com a pasta no próprio computador:

    tar -cf - -C "C:\\Fotos\\Festival 1985" . | ssh usuario@servidor "cd /opt/composers/memorial &&
      docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_fotos -
      --sala 4 --ano 1985 --legenda 'Festival de música'"     (tudo numa linha só; ver docs/08-operacao.md)

No servidor (pasta já lá): ... importar_fotos /caminho/no/container --sala 4 --ano 1985 --legenda "..."

Opções: --aba informativos | opera (abas próprias, só em sala com a aba ligada), --credito, --simular (confere sem gravar).
Cada foto vira um registro de Foto: o sistema gera a versão de exibição e a miniatura, corrige a rotação e tira
os metadados (EXIF), como no envio pelo painel. Arquivos que não são imagem são ignorados e listados no fim.
"""

import io
import sys
import tarfile
import zipfile
from pathlib import Path, PurePosixPath

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Max
from PIL import Image, UnidentifiedImageError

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
        parser.add_argument("--ano", type=int, required=True, help="Ano de todas as fotos (define o período no totem).")
        parser.add_argument("--legenda", required=True, help="Legenda de todas as fotos (até 140 caracteres).")
        parser.add_argument(
            "--aba", choices=Foto.Colecao.values, default=Foto.Colecao.FOTOS,
            help="fotos (padrão), informativos (Sala 01) ou opera (Sala de Artes).",
        )
        parser.add_argument("--credito", default="", help="Crédito/fonte (opcional).")
        parser.add_argument("--simular", action="store_true", help="Confere tudo e mostra o que faria, sem gravar.")

    def handle(self, *args, origem, sala, ano, legenda, aba, credito, simular, **opcoes):
        try:
            s = Sala.objects.get(numero=sala)
        except Sala.DoesNotExist as exc:
            raise CommandError(f"Não existe a sala {sala}.") from exc
        legenda = " ".join(legenda.split())
        if not legenda:
            raise CommandError("Informe a legenda.")
        if len(legenda) > 140:
            raise CommandError(f"A legenda tem {len(legenda)} caracteres; o máximo é 140.")
        if not ANO_MINIMO <= ano <= ano_atual():
            raise CommandError(f"O ano precisa estar entre {ANO_MINIMO} e {ano_atual()}.")
        nome_aba = Foto.Colecao(aba).label.split(" (")[0]
        if not s.tem_aba(aba):
            raise CommandError(f'{s} não tem a aba {nome_aba}. Ligue "aba {nome_aba}" na sala ou use --aba fotos.')

        destino = f"{s} › {nome_aba}"
        self.stdout.write(f"{destino}, ano {ano}, legenda \"{legenda}\".")
        arquivos = ler_entrada(sys.stdin.buffer) if origem == "-" else ler_pasta(origem)
        ordem = (Foto.objects.filter(sala=s).aggregate(m=Max("ordem"))["m"] or 0) + 1
        gravadas, recebidos, ignorados = 0, 0, []
        for nome, dados in arquivos:
            recebidos += 1
            motivo = _imagem_valida(nome, dados)
            if motivo:
                ignorados.append(f"{nome} ({motivo})")
                continue
            if simular:
                gravadas += 1
                self.stdout.write(f"  ok  {nome}")
                continue
            foto = Foto(sala=s, colecao=aba, ano=ano, legenda=legenda, credito=credito, ordem=ordem + gravadas)
            foto.imagem.save(PurePosixPath(nome).name, ContentFile(dados), save=False)
            try:
                foto.full_clean()
                foto.save()  # gera a versão de exibição e a miniatura
            except (ValidationError, OSError) as exc:
                foto.imagem.delete(save=False)
                ignorados.append(f"{nome} ({exc})")
                continue
            gravadas += 1
            self.stdout.write(f"  ok  {nome}")
        if not recebidos:
            raise CommandError("Nenhum arquivo recebido. Confira o caminho da pasta.")
        self._ignorados(ignorados)
        if simular:
            self.stdout.write(self.style.WARNING(f"Simulação: {gravadas} foto(s) seriam adicionadas; nada foi gravado."))
            return
        self.stdout.write(self.style.SUCCESS(
            f"{gravadas} foto(s) adicionada(s) em {destino}. Os totens mostram na próxima atualização (até 5 min)."
        ))

    def _ignorados(self, ignorados):
        if ignorados:
            self.stdout.write(self.style.WARNING(f"{len(ignorados)} arquivo(s) ignorado(s):"))
            for i in ignorados:
                self.stdout.write(f"  {i}")
