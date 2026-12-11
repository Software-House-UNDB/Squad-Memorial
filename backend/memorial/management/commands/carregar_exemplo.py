"""Carrega o conteúdo de exemplo do protótipo "Tour do Memorial Dom Bosco".

Fonte: memorial/exemplo/tour.json (igual a frontend/src/dados/exemplo.json, do modo demonstração: mude os dois juntos).
Tudo é marcado como `demonstrativo` (para a equipe achar e remover; o totem não mostra selo) e NADA disto é
fato histórico da escola: são textos e pessoas fictícios para avaliar as telas.

    docker compose exec backend python manage.py carregar_exemplo
    docker compose exec backend python manage.py carregar_exemplo --limpar   # apaga o conteúdo das salas antes
    docker compose exec backend python manage.py carregar_exemplo --remover  # só remove o que é exemplo

Cria, em cada um dos 6 espaços: a apresentação, 7 pontos na linha do tempo (um marco por ano), fotos de exemplo em todos os
períodos de 5 anos (sem imagem real: o totem mostra uma moldura provisória) e vídeos curtos gerados
com ffmpeg. Na Sala 06, também 22 ex-alunos, com avatares e fotos aprovadas desenhados aqui mesmo.

Nada disto entra nas entradas e saídas do sistema (/administracao/): não é movimento real.

Ex-alunos reais (que fizeram check-in) nunca são apagados por este comando, nem com --limpar.
"""

import json
import random
import shutil
import subprocess
import tempfile
from datetime import date, datetime, time, timedelta
from io import BytesIO
from pathlib import Path

from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from memorial.models import (
    Aluno,
    Apresentacao,
    ConfiguracaoMemorial,
    Decada,
    Foto,
    FotoAluno,
    Publicacao,
    Sala,
    Video,
    ano_atual,
)
from memorial.redes import de_campos_antigos
from memorial.redes import gravar as gravar_redes
from memorial.registro import sem_registro

from .carregar_textos import DADOS, gravar_apresentacao, gravar_linha_do_tempo

CREDITO = "Conteúdo de exemplo · Memorial Dom Bosco"
# Data da proposta do protótipo: os check-ins de exemplo ficam a mesma distância de "hoje".
REFERENCIA = date(2026, 10, 27)
TONS = ["#8A7F70", "#A08C6E", "#7E7A74", "#968670", "#8C8378", "#A49174", "#857C71", "#9A8A73"]


def periodos(ano_inicial, fim):
    """Blocos de 5 anos a partir do ano inicial: [(1958, 1962), (1963, 1967), …, (2023, 2026)]."""
    return [(a, min(a + 4, fim)) for a in range(ano_inicial, fim + 1, 5)]


def fotos_do_periodo(dados, sala, indice, inicio, fim):
    """Mesma regra do protótipo (photosFor): legendas da sala e anos espalhados no período."""
    rotulo, quantidade = dados["periods"][indice] if indice < len(dados["periods"]) else (None, 0)
    legendas = dados["captions"][sala]
    geradas = [
        (min(inicio + j % 5, fim), legendas[(j + indice * 3) % len(legendas)]) for j in range(quantidade)
    ]
    geradas.sort(key=lambda x: x[0])
    especial = dados["fotos"][sala]
    if indice == especial["act"]:
        proprias = [(ano, legenda) for _, ano, legenda in especial["items"]]
        return proprias + [(fim, legenda) for _, legenda in geradas[len(proprias):]]
    return geradas


def _cor(hexa):
    return tuple(int(hexa[i:i + 2], 16) for i in (1, 3, 5))


def imagem_exemplo(largura, altura, tom, pessoa=False, semente=0):
    """JPEG com degradê quente (como as molduras do protótipo); `pessoa` desenha um avatar."""
    base = Image.new("RGB", (largura, altura), _cor(tom))
    claro = Image.new("RGB", (largura, altura), tuple(min(255, c + 46) for c in _cor(tom)))
    mascara = Image.new("L", (largura, altura), 0)
    d = ImageDraw.Draw(mascara)
    r = int(max(largura, altura) * 0.55)
    cx, cy = largura // 2, int(altura * 0.42)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=210)
    base = Image.composite(claro, base, mascara.filter(ImageFilter.GaussianBlur(r * 0.45)))
    d = ImageDraw.Draw(base)
    traco = (255, 255, 255)
    if pessoa:
        cab = int(min(largura, altura) * 0.17)
        d.ellipse((cx - cab, int(altura * 0.38) - cab, cx + cab, int(altura * 0.38) + cab), fill=(245, 240, 232))
        om = int(min(largura, altura) * 0.34)
        d.pieslice((cx - om, int(altura * 0.62), cx + om, int(altura * 0.62) + 2 * om), 180, 360, fill=(245, 240, 232))
    else:
        rnd = random.Random(semente)
        w = int(largura * 0.16)
        x0, y0 = cx - w, cy - int(w * 0.7)
        d.rounded_rectangle((x0, y0, x0 + 2 * w, y0 + int(w * 1.4)), radius=6, outline=traco, width=3)
        d.ellipse((x0 + w // 3, y0 + w // 4, x0 + w // 3 + w // 3, y0 + w // 4 + w // 3), outline=traco, width=3)
        d.line((x0 + 6, y0 + int(w * 1.25), x0 + w, y0 + int(w * (0.6 + rnd.random() * 0.2)), x0 + 2 * w - 6, y0 + int(w * 1.1)),
               fill=traco, width=3)
    buf = BytesIO()
    base.save(buf, "JPEG", quality=86)
    return ContentFile(buf.getvalue(), name="exemplo.jpg")


def pdf_exemplo(titulo, ano, paginas, deitadas=()):
    """PDF com cara de jornal escaneado (papel creme, cabeçalho, colunas de texto e foto), para a aba Informativos."""
    rnd = random.Random(ano)
    imagens = []
    for n in range(1, paginas + 1):
        largura, altura = (1700, 1200) if n in deitadas else (1200, 1700)
        img = Image.new("RGB", (largura, altura), (246, 240, 226))
        d = ImageDraw.Draw(img)
        vinho, cinza = (122, 28, 46), (150, 142, 130)
        if n == 1:
            d.rectangle((60, 60, largura - 60, 260), fill=vinho)
            d.text((100, 110), "INFORMATIVO DE EXEMPLO", fill=(246, 240, 226), font=ImageFont.load_default(72))
            d.text((100, 200), f"{titulo} · {ano}", fill=(232, 200, 120), font=ImageFont.load_default(40))
            topo = 320
        else:
            d.text((60, 60), f"{titulo} · p. {n}", fill=vinho, font=ImageFont.load_default(36))
            topo = 140
        colunas = 3 if largura > altura else 2
        larg_col = (largura - 120 - (colunas - 1) * 40) // colunas
        for c in range(colunas):
            x = 60 + c * (larg_col + 40)
            y = topo
            if c == (n % colunas):
                d.rectangle((x, y, x + larg_col, y + int(larg_col * 0.7)), fill=_cor(TONS[(n + c) % len(TONS)]))
                y += int(larg_col * 0.7) + 30
            while y < altura - 80:
                d.rectangle((x, y, x + int(larg_col * rnd.uniform(0.7, 1)), y + 12), fill=cinza)
                y += 30
        imagens.append(img)
    buf = BytesIO()
    imagens[0].save(buf, "PDF", save_all=True, append_images=imagens[1:], resolution=150)
    return ContentFile(buf.getvalue(), name="exemplo.pdf")


class Command(BaseCommand):
    help = "Carrega o conteúdo de exemplo dos 6 espaços (marcado como demonstrativo)."

    def add_arguments(self, parser):
        parser.add_argument("--limpar", action="store_true",
                            help="Apaga TODO o conteúdo das salas (apresentações, décadas, fotos, vídeos) e os ex-alunos de exemplo antes.")
        parser.add_argument("--remover", action="store_true",
                            help="Só remove o conteúdo de exemplo, sem carregar de novo.")

    def handle(self, *args, **opts):
        with sem_registro():
            self.executar(*args, **opts)

    def executar(self, *args, limpar=False, remover=False, **opts):
        conteudo = (Apresentacao, Decada, Foto, Publicacao, Video)
        if remover:
            exemplos = [m.objects.filter(demonstrativo=True) for m in (*conteudo, Aluno)]
            self.stdout.write(f"Removidos: {self.apagar(*exemplos)} itens de exemplo.")
            return
        if limpar:
            n = self.apagar(*[m.objects.all() for m in conteudo], Aluno.objects.filter(demonstrativo=True))
            self.stdout.write(f"Conteúdo das salas apagado ({n} itens).")
        elif Foto.objects.filter(demonstrativo=True).exists() or Aluno.objects.filter(demonstrativo=True).exists():
            self.stdout.write("O conteúdo de exemplo já está carregado. Use --limpar para recarregar.")
            return

        dados = json.loads(DADOS.read_text(encoding="utf-8"))
        with transaction.atomic():
            self.carregar_salas(dados)
            self.carregar_alunos(dados)
        self.carregar_publicacoes(dados)
        self.carregar_videos(dados)
        self.stdout.write(self.style.SUCCESS("Conteúdo de exemplo carregado."))

    @staticmethod
    def apagar(*querysets):
        # delete() um a um dispara os signals que apagam os arquivos do disco
        n = 0
        for qs in querysets:
            for obj in qs.iterator():
                obj.delete()
                n += 1
        return n

    def carregar_salas(self, dados):
        config = ConfiguracaoMemorial.atual()
        blocos = periodos(config.ano_inicial, ano_atual())
        comum = {"demonstrativo": True, "publicado": True}
        for chave, r in dados["R"].items():
            sala = Sala.objects.get(numero=int(chave))
            # Os textos podem já estar lá, gravados pelo carregar_textos (ou cadastrados pela equipe): ficam como estão.
            if not Apresentacao.objects.filter(sala=sala).exists():
                gravar_apresentacao(sala, r, **comum)
            if not Decada.objects.filter(sala=sala).exists():
                gravar_linha_do_tempo(sala, r, dados, **comum)
            fotos = []
            for indice, (inicio, fim) in enumerate(blocos):
                for ordem, (ano, legenda) in enumerate(fotos_do_periodo(dados, chave, indice, inicio, fim)):
                    fotos.append(Foto(sala=sala, ano=ano, legenda=legenda, credito=CREDITO, ordem=ordem, **comum))
            # abas próprias, por década: Informativos (Sala 01) e Ópera (Sala de Artes)
            extras = []
            for colecao in (Foto.Colecao.INFORMATIVOS, Foto.Colecao.OPERA):
                lista = dados.get(colecao, {}).get(chave, []) if sala.tem_aba(colecao) else []
                for ordem, (ano, legenda) in enumerate(lista):
                    fotos.append(Foto(
                        sala=sala, ano=ano, legenda=legenda, credito=CREDITO, ordem=ordem, colecao=colecao, **comum,
                    ))
                if lista:
                    extras.append(f"+{len(lista)} em {Foto.Colecao(colecao).label.split(' (')[0]}")
            Foto.objects.bulk_create(fotos)
            n_extras = sum(1 for f in fotos if f.colecao != Foto.Colecao.FOTOS)
            extra = f" ({', '.join(extras)})" if extras else ""
            self.stdout.write(
                f"Sala {chave}: {len(r['dec'])} pontos na linha do tempo, {len(fotos) - n_extras} fotos de exemplo{extra}."
            )

    def carregar_publicacoes(self, dados):
        """Jornais de exemplo na aba Informativos (as páginas viram imagem como num envio de verdade)."""
        for chave, lista in dados.get("publicacoes", {}).items():
            sala = Sala.objects.get(numero=int(chave))
            if not sala.aba_informativos:
                continue
            for ordem, (ano, titulo, paginas, *deitadas) in enumerate(lista):
                Publicacao.objects.create(
                    sala=sala, ano=ano, titulo=titulo, ordem=ordem, demonstrativo=True,
                    descricao="Conteúdo de exemplo", arquivo=pdf_exemplo(titulo, ano, paginas, deitadas),
                )
            self.stdout.write(f"Sala {chave}: {len(lista)} informativo(s) em PDF de exemplo.")

    def carregar_alunos(self, dados):
        config = ConfiguracaoMemorial.atual()
        agora = timezone.now()
        for i, p in enumerate(dados["people"]):
            dia = datetime.strptime(p["ck"], "%d/%m/%Y").date()
            atras = max(1, (REFERENCIA - dia).days)
            redes = {rede: endereco.split("/", 1)[1] for rede, endereco in p.get("social", [])}
            aluno = Aluno(
                nome=p["name"], ano=p["year"], turma=p["turma"],
                visitante=p.get("visitante", False), papel=p.get("papel", ""), papel_outro=p.get("papelOutro", ""),
                instagram=redes.get("insta", ""), facebook=redes.get("fb", ""),
                consentimento=True, consentimento_em=agora, consentimento_versao=config.termo_versao,
                checkin_em=timezone.make_aware(datetime.combine(agora.date() - timedelta(days=atras), time(10 + i % 8, 15))),
                origem=Aluno.Origem.CHECKIN, status=Aluno.Status.APROVADO, demonstrativo=True,
            )
            if p.get("pic"):
                aluno.foto = imagem_exemplo(480, 480, TONS[i % len(TONS)], pessoa=True)
            aluno.save()
            gravar_redes(aluno, de_campos_antigos(aluno.instagram, aluno.facebook))
            for j, (_, ano, legenda) in enumerate(p.get("fotos", [])):
                FotoAluno.objects.create(
                    aluno=aluno, imagem=imagem_exemplo(1200, 900, TONS[(i * 3 + j) % len(TONS)], semente=i * 10 + j),
                    legenda=legenda, ano=ano, status=FotoAluno.Status.APROVADA,
                )
        visitantes = sum(1 for p in dados["people"] if p.get("visitante"))
        self.stdout.write(f"Sala 06: {len(dados['people']) - visitantes} ex-alunos e {visitantes} visitantes de exemplo.")

    def carregar_videos(self, dados):
        if not shutil.which("ffmpeg"):
            self.stdout.write("ffmpeg não encontrado: vídeos de exemplo não criados.")
            return
        with tempfile.TemporaryDirectory() as tmp:
            # WebM VP9 + Opus: toca no Android e no Chromium dos testes (que não tem H.264).
            arq = Path(tmp) / "exemplo.webm"
            subprocess.run(
                ["ffmpeg", "-y", "-loglevel", "error",
                 "-f", "lavfi", "-i", "gradients=s=960x540:c0=0x4E4842:c1=0xB6A88F:x0=0:y0=0:x1=960:y1=540:speed=0.015:duration=12:rate=24",
                 "-f", "lavfi", "-i", "sine=frequency=220:duration=12,volume=0.15",
                 "-c:v", "libvpx-vp9", "-b:v", "350k", "-deadline", "realtime", "-cpu-used", "8",
                 "-c:a", "libopus", "-b:a", "48k", "-shortest", str(arq)],
                check=True,
            )
            conteudo = arq.read_bytes()
            total = 0
            for chave, (destaque, outros) in dados["vids"].items():
                sala = Sala.objects.get(numero=int(chave))
                for ordem, (tipo, _duracao, titulo, descricao) in enumerate([destaque, *outros]):
                    Video.objects.create(
                        sala=sala, titulo=titulo, descricao=descricao, tipo=tipo, destaque=ordem == 0, ordem=ordem,
                        demonstrativo=True, arquivo=ContentFile(conteudo, name="exemplo.webm"),
                    )
                    total += 1
        self.stdout.write(f"{total} vídeos de exemplo criados.")
