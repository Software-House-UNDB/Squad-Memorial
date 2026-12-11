"""Adiciona jornais e revistas em PDF à aba Informativos (Sala 01, por padrão).

Ano e título saem do nome de cada arquivo: "1995 Dom Bosco In_Out_.pdf" vira 1995, "Dom Bosco In · Outubro".
Os PDFs chegam pela entrada padrão como um pacote .tar ou .zip, então nada precisa ser copiado para o servidor
antes. Do Windows (Prompt de Comando), com a pasta no próprio computador:

    tar -cf - -C "C:\\Informativos" . | ssh usuario@servidor "cd /opt/composers/memorial &&
      docker compose -f docker-compose.prod.yml exec -T backend python manage.py importar_informativos -"
                                                       (tudo numa linha só; ver docs/08-operacao.md)

No servidor (pasta já lá): ... importar_informativos /caminho/no/container

Opções: --sala N (padrão 1), --ano A (para os arquivos sem ano no nome), --simular (confere sem gravar).
Um informativo com o mesmo título e ano na sala é pulado (rodar de novo não duplica). Arquivos que não são PDF
(inclusive os "._" do macOS) são ignorados e listados no fim. Cada página vira imagem, como no envio pelo painel.
"""

import sys
from pathlib import PurePosixPath

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Max

from memorial.management.commands.importar_fotos import ler_entrada, ler_pasta
from memorial.media import PdfInvalido, contar_paginas_pdf, ler_nome_do_pdf
from memorial.models import ANO_MINIMO, Publicacao, Sala, ano_atual


class Command(BaseCommand):
    help = "Adiciona os PDFs de uma pasta (ou de um .tar/.zip pela entrada padrão) à aba Informativos."

    def add_arguments(self, parser):
        parser.add_argument("origem", help='Pasta no servidor, ou "-" para ler um .tar/.zip da entrada padrão.')
        parser.add_argument("--sala", type=int, default=1, help="Número da sala (padrão: 1, Fundação).")
        parser.add_argument("--ano", type=int, help="Ano dos arquivos cujo nome não começa pelo ano.")
        parser.add_argument("--simular", action="store_true", help="Confere tudo e mostra o que faria, sem gravar.")

    def handle(self, *args, origem, sala, ano, simular, **opcoes):
        try:
            s = Sala.objects.get(numero=sala)
        except Sala.DoesNotExist as exc:
            raise CommandError(f"Não existe a sala {sala}.") from exc
        if not s.aba_informativos:
            raise CommandError(f'{s} não tem a aba Informativos. Ligue "aba Informativos" na sala.')
        if ano is not None and not ANO_MINIMO <= ano <= ano_atual():
            raise CommandError(f"O ano precisa estar entre {ANO_MINIMO} e {ano_atual()}.")

        self.stdout.write(f"{s} › Informativos.")
        arquivos = ler_entrada(sys.stdin.buffer) if origem == "-" else ler_pasta(origem)
        ordem = (Publicacao.objects.filter(sala=s).aggregate(m=Max("ordem"))["m"] or 0) + 1
        gravados, recebidos, ignorados, paginas = 0, 0, [], 0
        for nome, dados in arquivos:
            recebidos += 1
            base = PurePosixPath(nome).name
            if not base.lower().endswith(".pdf"):
                ignorados.append(f"{nome} (não é PDF)")
                continue
            ano_nome, titulo = ler_nome_do_pdf(base)
            ano_pub = ano_nome or ano
            if not ano_pub:
                ignorados.append(f"{nome} (sem ano no nome: use --ano)")
                continue
            titulo = titulo or "Informativo"
            if Publicacao.objects.filter(sala=s, ano=ano_pub, titulo=titulo).exists():
                ignorados.append(f"{nome} (já existe: {ano_pub} · {titulo})")
                continue
            try:
                total = contar_paginas_pdf(ContentFile(dados, name=base))
            except PdfInvalido as exc:
                ignorados.append(f"{nome} ({exc})")
                continue
            if simular:
                gravados += 1
                paginas += total
                self.stdout.write(f"  ok  {ano_pub} · {titulo} ({total} páginas)")
                continue
            pub = Publicacao(sala=s, ano=ano_pub, titulo=titulo, ordem=ordem + gravados)
            pub.arquivo.save(base, ContentFile(dados), save=False)
            try:
                pub.full_clean()
                pub.save()  # gera a capa e as imagens das páginas
            except (ValidationError, OSError) as exc:
                pub.arquivo.delete(save=False)
                ignorados.append(f"{nome} ({exc})")
                continue
            gravados += 1
            paginas += pub.total_paginas
            self.stdout.write(f"  ok  {ano_pub} · {titulo} ({pub.total_paginas} páginas)")
        if not recebidos:
            raise CommandError("Nenhum arquivo recebido. Confira o caminho da pasta.")
        if ignorados:
            self.stdout.write(self.style.WARNING(f"{len(ignorados)} arquivo(s) ignorado(s):"))
            for i in ignorados:
                self.stdout.write(f"  {i}")
        if simular:
            self.stdout.write(self.style.WARNING(
                f"Simulação: {gravados} informativo(s), {paginas} página(s); nada foi gravado."
            ))
            return
        self.stdout.write(self.style.SUCCESS(
            f"{gravados} informativo(s) adicionado(s), {paginas} página(s). Os totens mostram na próxima atualização "
            "(até 5 min)."
        ))
