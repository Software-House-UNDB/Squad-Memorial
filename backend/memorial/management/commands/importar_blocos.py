"""Importa o acervo de fotos organizado em blocos de 10 anos e, dentro de cada bloco, por área.

Estrutura esperada (a pasta "FOTOS ATUALIZADAS" do Drive, já no servidor):

    Bloco 1 (58-67)/Arte/…          → Sala 04 · Artes
    Bloco 1 (58-67)/Esporte/…       → Sala 05 · Esportes
    Bloco 1 (58-67)/Festividades e Formatura/…  → Sala 01 · Fundação (festividades, solenidades e formaturas)
    Bloco 1 (58-67)/Ciências/…      → Sala 03 · Educadores
    Bloco 1 (58-67)/Sala de Aula/…  → Sala 03 · Educadores

- Ano: o do nome do arquivo, se tiver ("1996 cont.-03.jpg" → 1996; "30 de maio 64.pdf" no Bloco 1 → 1964, porque
  64 cabe no bloco); senão o primeiro ano do bloco (58 → 1958). No totem,
  a aba Fotos agrupa em blocos de 10 anos a partir da fundação, os mesmos das pastas.
- Legenda: a do nome do arquivo quando ele descreve a foto ("DIRETORA ELIZABETH 1988" → "Diretora Elizabeth");
  nomes de câmera/scanner ("IMG_9659", "Digitalização em 28 de out…") ficam com o nome da área ("Esporte").
- PDF entra com uma foto por página; .docx, ._ do macOS e outros arquivos são ignorados e contados.
- Rodar de novo não duplica: cada foto guarda o caminho de origem (Foto.origem) e o que já entrou é pulado.
  Dá para importar um bloco de cada vez com --bloco N. Outras pastas (ex.: "álbuns FUNDADORES") são ignoradas.

Uso (pasta copiada para o container, ver docs/08-operacao.md):
    python manage.py importar_blocos /tmp/acervo --simular
    python manage.py importar_blocos /tmp/acervo [--bloco 1]
"""

import os
import re
import unicodedata
from pathlib import Path

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Max

from memorial.management.commands.importar_fotos import MAX_BYTES, _ignorar, _imagem_valida
from memorial.media import PdfInvalido, contar_paginas_pdf, imagens_do_pdf, legenda_generica, ler_nome_da_foto
from memorial.models import ANO_MINIMO, Foto, Sala, ano_atual

BLOCO = re.compile(r"bloco\s*(\d+)\s*\(\s*(\d{2,4})\s*-\s*(\d{2,4})\s*\)", re.IGNORECASE)

# área (nome da pasta, sem acento e em minúsculas) → (slug da sala, legenda padrão)
AREAS = [
    (("arte",), "artes", "Arte"),
    (("esporte",), "esporte", "Esporte"),
    (("festividade", "formatura", "solenidade"), "fundacao", "Festividades e formaturas"),
    (("ciencia",), "educadores", "Ciências"),
    (("sala de aula", "aula"), "educadores", "Sala de aula"),
]


def _sem_acento(texto):
    return "".join(c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn").lower().strip()


def area_da_pasta(nome):
    """(slug da sala, legenda padrão) da pasta de área, ou None se não reconhecer."""
    chave = _sem_acento(nome)
    for prefixos, slug, legenda in AREAS:
        if chave.startswith(prefixos):
            return slug, legenda
    return None


def ano_curto(nome, inicio, fim):
    """Ano de 2 dígitos solto no nome ("Escola normal 67") que cabe no bloco; None se não houver."""
    for m in re.finditer(r"(?:(?<=\s)|^)(\d{2})(?=\s|$)", Path(nome).stem):
        for seculo in (1900, 2000):
            if inicio <= seculo + int(m.group(1)) <= fim:
                return seculo + int(m.group(1))
    return None


def ano_do_bloco(texto):
    """58 → 1958, 08 → 2008; 1958 fica 1958."""
    ano = int(texto)
    if ano >= 100:
        return ano
    return 1900 + ano if ano >= 50 else 2000 + ano


class Command(BaseCommand):
    help = "Importa a pasta do acervo (Bloco N (AA-BB)/área/fotos) para as salas, sem duplicar."

    def add_arguments(self, parser):
        parser.add_argument("origem", help="Pasta no servidor (dentro do container) com os blocos.")
        parser.add_argument("--bloco", type=int, action="append", help="Só este bloco (pode repetir: --bloco 1 --bloco 2).")
        parser.add_argument("--simular", action="store_true", help="Confere tudo e mostra o que faria, sem gravar.")

    def handle(self, *args, origem, bloco, simular, **opcoes):
        raiz = Path(origem)
        if not raiz.is_dir():
            raise CommandError(f"Pasta não encontrada: {origem}")
        if not os.access(raiz, os.R_OK | os.X_OK):
            raise CommandError(
                f"Sem permissão para ler {origem}. Libere com: docker compose ... exec -T -u root backend chmod -R a+rX {origem}"
            )
        salas = {s.slug: s for s in Sala.objects.all()}
        blocos = sorted(
            (p for p in raiz.rglob("*") if p.is_dir() and BLOCO.search(p.name)),
            key=lambda p: int(BLOCO.search(p.name).group(1)),
        )
        if bloco:
            blocos = [p for p in blocos if int(BLOCO.search(p.name).group(1)) in bloco]
        if not blocos:
            raise CommandError('Nenhuma pasta "Bloco N (AA-BB)" encontrada. Confira o caminho da pasta.')

        total, ja, ignorados = 0, 0, []
        por_sala = {}
        for pasta_bloco in blocos:
            m = BLOCO.search(pasta_bloco.name)
            ano_bloco, fim_bloco = ano_do_bloco(m.group(2)), ano_do_bloco(m.group(3))
            self.stdout.write(self.style.MIGRATE_HEADING(f"{pasta_bloco.name} → sem ano no nome: {ano_bloco}"))
            for pasta_area in sorted(p for p in pasta_bloco.iterdir() if p.is_dir()):
                area = area_da_pasta(pasta_area.name)
                if not area:
                    ignorados.append(f"{pasta_bloco.name}/{pasta_area.name}/ (área não reconhecida)")
                    continue
                slug, legenda_area = area
                sala = salas.get(slug)
                if not sala:
                    ignorados.append(f"{pasta_bloco.name}/{pasta_area.name}/ (não existe a sala {slug})")
                    continue
                n, com_ano, rep = self._area(raiz, pasta_area, sala, (ano_bloco, fim_bloco), legenda_area, simular, ignorados)
                total += n
                ja += rep
                por_sala[sala] = por_sala.get(sala, 0) + n
                extra = f", {com_ano} com ano no nome" if com_ano else ""
                extra += f", {rep} já importada(s)" if rep else ""
                self.stdout.write(f"  {pasta_area.name:<28} → {sala}: {n} foto(s){extra}")
        if ignorados:
            self.stdout.write(self.style.WARNING(f"{len(ignorados)} arquivo(s)/pasta(s) ignorado(s):"))
            for i in ignorados:
                self.stdout.write(f"  {i}")
        resumo = "; ".join(f"{s}: {n}" for s, n in sorted(por_sala.items(), key=lambda x: x[0].numero))
        if ja:
            resumo += f"; {ja} já importada(s) antes, pulada(s)"
        if simular:
            self.stdout.write(self.style.WARNING(f"Simulação: {total} foto(s) ({resumo}); nada foi gravado."))
            return
        self.stdout.write(self.style.SUCCESS(
            f"{total} foto(s) adicionada(s) ({resumo}). Os totens mostram na próxima atualização (até 5 min)."
        ))

    def _area(self, raiz, pasta_area, sala, bloco, legenda_area, simular, ignorados):
        """Importa as fotos de uma pasta de área. Devolve (adicionadas, com ano no nome, já importadas)."""
        ordem = (Foto.objects.filter(sala=sala).aggregate(m=Max("ordem"))["m"] or 0) + 1
        n = com_ano = repetidas = 0
        arquivos = sorted(
            (p for p in pasta_area.rglob("*") if p.is_file() and not _ignorar(p.name)), key=lambda p: str(p).lower()
        )
        for arq in arquivos:
            rel = str(arq.relative_to(raiz))
            if arq.stat().st_size > MAX_BYTES:
                ignorados.append(f"{rel} (maior que 60 MB)")
                continue
            ano_nome, legenda = ler_nome_da_foto(arq.name)
            if ano_nome and not ANO_MINIMO <= ano_nome <= ano_atual():
                ano_nome = None
            ano_nome = ano_nome or ano_curto(arq.name, *bloco)
            ano = ano_nome or bloco[0]
            if legenda_generica(legenda):
                legenda = legenda_area
            dados = arq.read_bytes()
            if arq.suffix.lower() == ".pdf":
                try:
                    paginas = contar_paginas_pdf(ContentFile(dados, name="foto.pdf"))
                except PdfInvalido as exc:
                    ignorados.append(f"{rel} ({exc})")
                    continue
                fotos = [
                    (f"{rel}#p{i}", f"{arq.stem}-p{i}.jpg", jpeg, f"{legenda} (página {i})" if paginas > 1 else legenda)
                    for i, jpeg in enumerate(imagens_do_pdf(dados), start=1)
                ]
            else:
                motivo = _imagem_valida(arq.name, dados)
                if motivo:
                    ignorados.append(f"{rel} ({motivo})")
                    continue
                fotos = [(rel, arq.name, dados, legenda)]
            for origem, nome, conteudo, leg in fotos:
                if Foto.objects.filter(origem=origem).exists():
                    repetidas += 1
                    continue
                if simular:
                    n += 1
                    com_ano += bool(ano_nome)
                    continue
                foto = Foto(sala=sala, ano=ano, legenda=leg[:140], ordem=ordem + n, origem=origem)
                foto.imagem.save(nome, ContentFile(conteudo), save=False)
                try:
                    foto.full_clean()
                    foto.save()
                except (ValidationError, OSError) as exc:
                    foto.imagem.delete(save=False)
                    ignorados.append(f"{rel} ({exc})")
                    continue
                n += 1
                com_ano += bool(ano_nome)
        return n, com_ano, repetidas
