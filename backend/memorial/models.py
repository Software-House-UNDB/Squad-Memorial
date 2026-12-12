"""Memorial Dom Bosco Maria Izabel Rodrigues: seis espaços, um totem por espaço.

Todas as salas têm apresentação (Apresentacao), linha do tempo por décadas (Decada, com seus
Acontecimentos), fotos por período (Foto) e vídeos (Video). A Sala 06 (Alunos,
tipo fechamento) tem também a aba Colegas: os ex-alunos (Aluno) que fizeram check-in pelo celular,
com as fotos que enviaram (FotoAluno) depois de aprovadas pela equipe.

Registro guarda as entradas e saídas do sistema, para o painel da administração (/administracao/).
"""

import re
import unicodedata
import uuid
from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ValidationError
from django.core.validators import FileExtensionValidator, MaxValueValidator, MinValueValidator, RegexValidator
from django.db import models
from django.db.models import Q
from django.utils import timezone
from django.utils.deconstruct import deconstructible

from . import redes
from .media import PdfInvalido, capa_do_pdf, contar_paginas_pdf, gerar_versao_imagem, paginas_do_pdf

ANO_MINIMO = 1900

# Mesmo texto de frontend/src/dados/termo.ts (a primeira linha é o título da caixa no check-in).
# Instalações já em uso guardam o texto no banco (Configuração do memorial): este é só o valor inicial.
TERMO_PADRAO = "\n".join([
    "Termo de uso dos dados e da imagem",
    "",
    "Ao fazer o check-in no Memorial Dom Bosco Maria Izabel Rodrigues, da UNDB, autorizo, de forma livre e informada, "
    "o uso dos meus dados e das minhas fotos, nos termos da Lei Geral de Proteção de Dados (Lei nº 13.709/2018).",
    "",
    "1. O que é usado. Nome, ano e turma em que estudei, e-mail, rede social e fotos, quando informados.",
    "",
    "2. Para quê. Montar meu perfil na Sala 06 (Alunos), exibido nos totens e nas telas do Memorial para que colegas "
    "me encontrem pelo nome. O e-mail não é exibido: só a equipe o usa, para falar comigo sobre este cadastro. As fotos "
    "só aparecem depois de aprovadas pela equipe, e declaro ter o direito de usá-las.",
    "",
    "3. Uso restrito. Meus dados e minhas imagens não serão vendidos, usados em publicidade nem compartilhados com "
    "terceiros, salvo obrigação legal.",
    "",
    "4. Meus direitos. Posso pedir acesso, correção ou remoção dos meus dados e revogar esta autorização a qualquer "
    "momento, pelo e-mail de contato no fim desta página ou na recepção do Memorial. Os dados ficam armazenados "
    "enquanto o Memorial exibir esta sala ou até o meu pedido.",
])
TERMO_VERSAO_PADRAO = "2.0"


@deconstructible
class _caminho:
    """Nome de arquivo único preservando a extensão: evita colisão e acentos na URL.

    As migrações antigas (0001 a 0006) também usam esta classe; não remova.
    """

    def __init__(self, pasta):
        self.pasta = pasta

    def __call__(self, instance, filename):
        ext = Path(filename).suffix.lower()
        return f"{self.pasta}/{uuid.uuid4().hex}{ext}"

    def __eq__(self, other):
        return isinstance(other, _caminho) and other.pasta == self.pasta


def normalizar(texto):
    """Minúsculo, sem acento e com espaços simples: base da busca por nome."""
    sem_acento = unicodedata.normalize("NFD", texto or "")
    sem_acento = "".join(c for c in sem_acento if unicodedata.category(c) != "Mn")
    return re.sub(r"\s+", " ", sem_acento).strip().lower()


def chave_turma(turma):
    """'3º A', '3o a' e '3ª A' viram '3a': compara turmas escritas de jeitos diferentes."""
    t = normalizar(turma).replace("º", " ").replace("ª", " ").replace("°", " ")
    t = re.sub(r"(\d)[oa]\s+(?=\S)", r"\1 ", t)  # "3o A" → "3 A" (o "a" de "3 A" é a turma, fica)
    return re.sub(r"[^0-9a-z]", "", t)


def ano_atual():
    return timezone.localdate().year


class Timestamped(models.Model):
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class ItemSala(Timestamped):
    """Campos comuns ao conteúdo das salas."""

    sala = models.ForeignKey("Sala", on_delete=models.CASCADE)
    publicado = models.BooleanField(default=True)
    demonstrativo = models.BooleanField(
        default=False,
        help_text="Conteúdo de exemplo (carregar_exemplo). O totem não mostra selo: serve para a equipe achar e "
        "remover o que não é oficial.",
    )
    ordem = models.PositiveIntegerField(default=0)

    class Meta:
        abstract = True


class Icone(models.TextChoices):
    """Ícones que o totem sabe desenhar (frontend/src/componentes/Icone.tsx)."""

    BOARD = "board", "Quadro"
    CAP = "cap", "Capelo"
    BOOK = "book", "Livro"
    FLASK = "flask", "Laboratório"
    LAPTOP = "laptop", "Computador"
    USERS = "users", "Pessoas"
    APPLE = "apple", "Maçã"
    TROPHY = "trophy", "Troféu"
    MEDAL = "medal", "Medalha"
    STAR = "star", "Estrela"
    MUSIC = "music", "Música"
    PALETTE = "palette", "Paleta"
    MASK = "mask", "Teatro"
    HEART = "heart", "Coração"
    IMAGE = "image", "Imagem"
    DOOR = "door", "Porta"
    HOME = "home", "Casa"
    CLOCK = "clock", "Relógio"


class ItemComFoto(ItemSala):
    """Conteúdo com foto de época. Sem foto, o totem mostra a moldura provisória com o ícone."""

    # Fica em fotos/ de propósito: o service worker do totem guarda /media/fotos/ para o modo offline.
    foto = models.ImageField(
        "foto de época", upload_to=_caminho("fotos/epoca"), blank=True,
        help_text="Opcional. Vira um JPEG de até 1600 px, sem metadados.",
    )

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        if _arquivo_mudou(self, "foto") and self.foto:
            self.foto, _, _ = gerar_versao_imagem(self.foto, 1600)
        super().save(*args, **kwargs)


# ---------------------------------------------------------------- salas

class Sala(Timestamped):
    class Tipo(models.TextChoices):
        CONTEUDO = "conteudo", "Conteúdo (as 5 abas)"
        FECHAMENTO = "fechamento", "Alunos (as 5 abas e a aba Colegas)"

    numero = models.PositiveSmallIntegerField(
        "número", unique=True, validators=[MinValueValidator(1), MaxValueValidator(6)],
        help_text="O totem desta sala abre em /sala/N.",
    )
    slug = models.SlugField(unique=True)
    nome = models.CharField(max_length=40, help_text='Curto, vai no cabeçalho: "Fundação".')
    titulo = models.CharField("título", max_length=120)
    subtitulo = models.CharField("subtítulo", max_length=200, blank=True)
    cor = models.CharField(
        max_length=7, validators=[RegexValidator(r"^#[0-9A-Fa-f]{6}$", "Use o formato #RRGGBB.")],
        help_text="Selo da sala, aba ativa e destaques. O texto sobre ela é branco: precisa de contraste 4,5:1 com #FFFFFF.",
    )
    tipo = models.CharField(max_length=12, choices=Tipo.choices, default=Tipo.CONTEUDO)
    ativa = models.BooleanField(default=True)
    aba_informativos = models.BooleanField(
        "aba Informativos", default=False,
        help_text="Mostra a aba Informativos antes de Fotos: o álbum de fundadores e diretores (fotos da aba Informativos, "
        "por década). Ligada na Sala 01 (Fundação).",
    )
    aba_opera = models.BooleanField(
        "aba Ópera", default=False,
        help_text="Mostra a aba exclusiva Ópera ao lado de Fotos, com as fotos da coleção Ópera por década. Ligada na Sala de Artes.",
    )

    class Meta:
        ordering = ["numero"]

    def __str__(self):
        return f"Sala {self.numero} · {self.nome}"

    def tem_aba(self, colecao):
        """A sala mostra a aba dessa coleção de fotos? Fotos existe em todas; as outras dependem do campo aba_*."""
        campo = Foto.CAMPO_DA_ABA.get(colecao)
        return True if campo is None else getattr(self, campo)


# ---------------------------------------------------------------- conteúdo das salas

class Apresentacao(ItemComFoto):
    """Texto de abertura da sala (aba Apresentação). Um por sala."""

    titulo = models.CharField("título", max_length=120)
    texto = models.TextField(help_text="Separe os parágrafos com uma linha em branco.")
    legenda = models.CharField("legenda da foto", max_length=140, blank=True)
    icone = models.CharField(
        "ícone", max_length=10, choices=Icone.choices, default=Icone.IMAGE, help_text="Aparece enquanto não há foto.",
    )

    class Meta:
        verbose_name = "apresentação"
        verbose_name_plural = "apresentações"
        ordering = ["sala"]
        constraints = [models.UniqueConstraint(fields=["sala"], name="uma_apresentacao_por_sala")]

    def __str__(self):
        return self.titulo

    @property
    def paragrafos(self):
        return [p.strip() for p in re.split(r"\n\s*\n", self.texto or "") if p.strip()]


class Decada(ItemComFoto):
    """Um ponto da aba Linha do tempo (um marco por ponto): ano, etiqueta, foto e resumo."""

    rotulo = models.CharField(
        "rótulo", max_length=20,
        help_text='O ano, como aparece na linha e em destaque no painel: "1958". Também vale um período curto: "2001 a 2007".',
    )
    periodo = models.CharField(
        "período", max_length=30, help_text='Etiqueta curta abaixo do ano, na linha e no painel: "Pequeno Polegar".',
    )
    titulo = models.CharField("título", max_length=60)
    resumo = models.CharField(max_length=240, blank=True, help_text="Uma ou duas frases.")
    icone = models.CharField(
        "ícone", max_length=10, choices=Icone.choices, default=Icone.STAR, help_text="Aparece enquanto não há foto.",
    )

    class Meta:
        verbose_name = "década"
        ordering = ["sala", "ordem", "id"]

    def __str__(self):
        return f"{self.rotulo} · {self.titulo}"


class Acontecimento(Timestamped):
    """Um fato de um ponto da linha do tempo (opcional: a lista só aparece quando há algum)."""

    decada = models.ForeignKey(Decada, on_delete=models.CASCADE, related_name="acontecimentos")
    ano = models.PositiveSmallIntegerField(validators=[MinValueValidator(ANO_MINIMO)])
    texto = models.CharField(max_length=140)
    ordem = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["decada", "ordem", "ano", "id"]

    def __str__(self):
        return f"{self.ano} · {self.texto}"


class Foto(ItemSala):
    class Colecao(models.TextChoices):
        FOTOS = "fotos", "Fotos"
        INFORMATIVOS = "informativos", "Informativos (álbum de fundadores e diretores)"
        OPERA = "opera", "Ópera (aba exclusiva)"

    # Abas próprias: a foto só aparece na sua aba, e só em sala com o campo ligado (Sala.tem_aba).
    CAMPO_DA_ABA = {Colecao.INFORMATIVOS: "aba_informativos", Colecao.OPERA: "aba_opera"}

    colecao = models.CharField(
        "aba", max_length=12, choices=Colecao.choices, default=Colecao.FOTOS,
        help_text="Em que aba a foto aparece. Informativos e Ópera têm aba própria (por década) e só valem nas salas com "
        "essa aba ligada; a foto não aparece em Fotos.",
    )
    imagem = models.ImageField(
        upload_to=_caminho("fotos/original"), blank=True,
        help_text="Sem imagem, o totem mostra uma moldura provisória (útil para o conteúdo de exemplo).",
    )
    # Versões geradas automaticamente: o totem nunca baixa o original
    exibicao = models.ImageField(upload_to=_caminho("fotos/exibicao"), blank=True, editable=False)
    miniatura = models.ImageField(upload_to=_caminho("fotos/miniatura"), blank=True, editable=False)
    largura = models.PositiveIntegerField(null=True, blank=True, editable=False)
    altura = models.PositiveIntegerField(null=True, blank=True, editable=False)
    ano = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(ANO_MINIMO)],
        help_text="Define o bloco em que a foto aparece: de 10 anos em Fotos (1958–1967…), a década em Ópera.",
    )
    legenda = models.CharField(max_length=140, help_text="O que e quem aparece. Até 140 caracteres.")
    credito = models.CharField("crédito / fonte", max_length=160, blank=True)
    alt = models.CharField("texto alternativo", max_length=250, blank=True, help_text="Para leitor de tela. Vazio = legenda.")
    # Caminho do arquivo no acervo, gravado pela importação em lote: rodar de novo pula o que já entrou.
    origem = models.CharField(max_length=400, blank=True, default="", editable=False, db_index=True)

    class Meta:
        ordering = ["sala", "ano", "ordem", "id"]

    def __str__(self):
        prefixo = "" if self.colecao == self.Colecao.FOTOS else f"{self.Colecao(self.colecao).label.split(' (')[0]} · "
        return f"{prefixo}{self.ano} · {self.legenda}"

    def save(self, *args, **kwargs):
        if _arquivo_mudou(self, "imagem"):
            if self.imagem:
                self.exibicao, self.largura, self.altura = gerar_versao_imagem(self.imagem, 2560)
                self.miniatura, _, _ = gerar_versao_imagem(self.imagem, 480)
            else:
                self.exibicao = self.miniatura = None
                self.largura = self.altura = None
        super().save(*args, **kwargs)

    def clean(self):
        super().clean()
        if self.sala_id and not self.sala.tem_aba(self.colecao):
            aba = self.Colecao(self.colecao).label.split(" (")[0]
            raise ValidationError({"colecao": f"{self.sala} não tem a aba {aba}. Ligue \"aba {aba}\" na sala ou use Fotos."})


class Publicacao(ItemSala):
    """Jornal ou revista da escola em PDF, na aba Informativos (por década).

    O totem não abre PDF: no envio, cada página vira uma imagem (PaginaPublicacao) e a primeira, a capa.
    """

    titulo = models.CharField(
        "título", max_length=80,
        help_text='Ex.: "Dom Bosco In · Outubro". O ano aparece à parte, no cartão.',
    )
    ano = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(ANO_MINIMO)], help_text="Define a década em que o informativo aparece.",
    )
    descricao = models.CharField(
        "descrição", max_length=140, blank=True, help_text='Opcional. Ex.: "Edição dos 37 anos do colégio".',
    )
    arquivo = models.FileField(
        "arquivo PDF", upload_to=_caminho("informativos/pdf"), validators=[FileExtensionValidator(["pdf"])],
        help_text="O PDF do jornal ou revista (até 120 páginas). As páginas viram imagens ao salvar: "
        "pode levar alguns segundos.",
    )
    # Fica em fotos/ de propósito: o service worker do totem guarda /media/fotos/ para o modo offline.
    capa = models.ImageField(upload_to=_caminho("fotos/informativos/capas"), blank=True, editable=False)
    total_paginas = models.PositiveSmallIntegerField("páginas", default=0, editable=False)

    class Meta:
        ordering = ["sala", "ano", "ordem", "id"]
        verbose_name = "informativo (PDF)"
        verbose_name_plural = "informativos (PDF)"

    def __str__(self):
        return f"{self.ano} · {self.titulo}"

    def save(self, *args, **kwargs):
        mudou = _arquivo_mudou(self, "arquivo")
        if mudou:
            self.capa = capa_do_pdf(self.arquivo) if self.arquivo else None
        super().save(*args, **kwargs)
        if mudou:
            self.gerar_paginas()

    def clean(self):
        super().clean()
        if self.sala_id and not self.sala.aba_informativos:
            raise ValidationError({"sala": f"{self.sala} não tem a aba Informativos. Ligue \"aba Informativos\" na sala."})
        if self.arquivo and _arquivo_mudou(self, "arquivo"):
            try:
                contar_paginas_pdf(self.arquivo)
            except PdfInvalido as erro:
                raise ValidationError({"arquivo": str(erro)}) from None

    def gerar_paginas(self):
        """Refaz as imagens das páginas a partir do PDF (as antigas saem do disco pelo signal)."""
        for antiga in self.paginas.all():
            antiga.delete()
        total = 0
        if self.arquivo:
            for total, (leitura, miniatura, largura, altura) in enumerate(paginas_do_pdf(self.arquivo), start=1):
                PaginaPublicacao.objects.create(
                    publicacao=self, numero=total, imagem=leitura, miniatura=miniatura, largura=largura, altura=altura,
                )
        Publicacao.objects.filter(pk=self.pk).update(total_paginas=total)
        self.total_paginas = total


class PaginaPublicacao(models.Model):
    publicacao = models.ForeignKey(Publicacao, on_delete=models.CASCADE, related_name="paginas")
    numero = models.PositiveSmallIntegerField("página")
    imagem = models.ImageField(upload_to=_caminho("fotos/informativos/paginas"))
    miniatura = models.ImageField(upload_to=_caminho("fotos/informativos/miniaturas"))
    largura = models.PositiveIntegerField()
    altura = models.PositiveIntegerField()

    class Meta:
        ordering = ["publicacao", "numero"]
        verbose_name = "página de publicação"
        verbose_name_plural = "páginas de publicações"
        constraints = [models.UniqueConstraint(fields=["publicacao", "numero"], name="uma_pagina_por_numero")]

    def __str__(self):
        return f"{self.publicacao} · página {self.numero}"


class Video(ItemSala):
    titulo = models.CharField("título", max_length=80)
    descricao = models.CharField("descrição", max_length=140, blank=True)
    tipo = models.CharField(
        max_length=30, default="Depoimento",
        help_text='Sugestões: Depoimento, Documentário, Acervo, Institucional. Aceita texto livre ("O jogo").',
    )
    arquivo = models.FileField(
        upload_to=_caminho("videos"),
        validators=[FileExtensionValidator(["mp4", "webm", "m4v"])],
        help_text="Use MP4 (H.264 + AAC), até 1080p. É o formato que todo Android reproduz.",
    )
    capa = models.ImageField(
        upload_to=_caminho("videos/capas"), blank=True,
        help_text="Se vazio, um quadro do vídeo é capturado automaticamente.",
    )
    legenda = models.FileField(
        "legenda (WebVTT)", upload_to=_caminho("videos/legendas"), blank=True,
        validators=[FileExtensionValidator(["vtt"])],
        help_text="Opcional. Arquivo .vtt com as falas, para quem assiste sem som.",
    )
    destaque = models.BooleanField(default=False, help_text="O vídeo grande da aba Vídeos. Um por sala.")
    duracao_segundos = models.PositiveIntegerField(null=True, blank=True, editable=False)
    codec = models.CharField(max_length=30, blank=True, editable=False)

    class Meta:
        ordering = ["sala", "-destaque", "ordem", "id"]
        verbose_name = "vídeo"
        constraints = [
            models.UniqueConstraint(fields=["sala"], condition=Q(destaque=True), name="um_video_destaque_por_sala"),
        ]

    def __str__(self):
        return self.titulo

    def save(self, *args, **kwargs):
        if self.destaque:
            Video.objects.filter(sala_id=self.sala_id, destaque=True).exclude(pk=self.pk).update(destaque=False)
        super().save(*args, **kwargs)


# ---------------------------------------------------------------- Sala 06: ex-alunos

class Aluno(Timestamped):
    """Ex-aluno(a) que fez check-in. O e-mail é privado: nunca sai do servidor pela API."""

    class Origem(models.TextChoices):
        CHECKIN = "checkin", "Check-in pelo celular"
        IMPORTADO = "importado", "Importado pela equipe"

    class Papel(models.TextChoices):
        PROFESSOR = "professor", "Professor"
        DIRETOR = "diretor", "Diretor"
        COORDENADOR = "coordenador", "Coordenador"
        SECRETARIA = "secretaria", "Secretaria"
        FUNCIONARIO = "funcionario", "Trabalhou no Dom Bosco"
        OUTRO = "outro", "Outros"

    class Status(models.TextChoices):
        PENDENTE = "pendente", "Pendente"
        APROVADO = "aprovado", "Aprovado (aparece na Sala 06)"
        OCULTO = "oculto", "Oculto"

    nome = models.CharField(max_length=120)
    nome_busca = models.CharField(max_length=120, editable=False, db_index=True)
    # Ex-aluno: ano em que estudou (opcional) e turma. Visitante: ano de ingresso no Grupo Dom Bosco, sem turma.
    # Só aparece na Sala 06 quem tem ano (views.alunos_visiveis); alunos e visitantes ficam misturados, com tag.
    ano = models.PositiveSmallIntegerField(
        "ano", null=True, blank=True, validators=[MinValueValidator(ANO_MINIMO)],
        help_text="Ex-aluno: ano em que estudou. Visitante: ano de ingresso no Grupo Dom Bosco.",
    )
    turma = models.CharField(max_length=30, blank=True)
    visitante = models.BooleanField(
        default=False,
        help_text="Marcou no check-in que é visitante (não foi aluno). Aparece na Sala 06 com a tag Visitante e o papel.",
    )
    papel = models.CharField(
        "papel do visitante", max_length=12, choices=Papel.choices, blank=True,
        help_text="Só para visitantes: o que a pessoa foi no Dom Bosco. Aparece no perfil da Sala 06.",
    )
    papel_outro = models.CharField(
        "papel (outros)", max_length=60, blank=True, help_text='Texto livre quando o papel é "Outros".',
    )
    turma_chave = models.CharField(max_length=30, editable=False, db_index=True)
    email = models.EmailField("e-mail", blank=True, help_text="Privado. Só aparece aqui no admin.")
    # Campos antigos, mantidos para o frontend antigo: são reescritos a partir de RedeSocial (redes.py).
    instagram = models.CharField(max_length=60, blank=True, editable=False)
    facebook = models.CharField(
        "outra rede (formato antigo)", max_length=100, blank=True, editable=False,
        help_text='Facebook sem prefixo, ou "<rede>/<usuario>" e "outra/<site>/<caminho>".',
    )
    foto = models.ImageField(
        "foto de perfil", upload_to=_caminho("alunos/perfil"), blank=True,
        help_text="Opcional, cadastrada pela equipe. Vira um avatar de 480 px, sem metadados.",
    )
    consentimento = models.BooleanField(default=False)
    consentimento_em = models.DateTimeField("consentimento em", null=True, blank=True)
    consentimento_versao = models.CharField("versão do termo aceito", max_length=20, blank=True)
    checkin_em = models.DateTimeField("check-in em", default=timezone.now)
    origem = models.CharField(max_length=10, choices=Origem.choices, default=Origem.CHECKIN)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.APROVADO)
    demonstrativo = models.BooleanField(default=False, help_text="Ex-aluno de exemplo (carregar_exemplo).")
    # Cadastros vindos das ATAs da escola (comando importar_ata). Não passaram pelo termo do check-in, mas
    # são registro da própria escola: aparecem na Sala 06 se aprovados. Quando a pessoa faz o check-in, o
    # cadastro da ata é completado (registrar_checkin) em vez de criar outro.
    da_ata = models.BooleanField("veio da ata", default=False, editable=False, db_index=True)
    historico_ata = models.JSONField(
        "anos na ata", default=list, blank=True, editable=False,
        help_text='Um item por ano letivo em que o nome aparece na ata: {"ano", "turma", "curso", "unidade", "aba"}.',
    )

    class Meta:
        ordering = ["nome_busca", "id"]
        verbose_name = "ex-aluno"
        constraints = [
            # Um check-in por e-mail e ano; até CHECKIN_MAX_POR_EMAIL por e-mail (confirmacao.py).
            # Cadastros feitos pela equipe podem ficar sem e-mail.
            models.UniqueConstraint(fields=["email", "ano"], condition=~Q(email=""), name="aluno_email_ano_unico"),
        ]

    def __str__(self):
        if self.visitante:
            return f"{self.nome} ({self.papel_texto or 'visitante'})"
        return f"{self.nome} ({self.ano or 'sem ano'}, {self.turma or 'sem turma'})"

    def save(self, *args, **kwargs):
        self.nome = re.sub(r"\s+", " ", self.nome or "").strip()
        self.nome_busca = normalizar(self.nome)
        self.turma = re.sub(r"\s+", " ", self.turma or "").strip()
        self.turma_chave = chave_turma(self.turma)
        self.email = (self.email or "").strip().lower()
        if not self.visitante:
            self.papel = ""
        self.papel_outro = re.sub(r"\s+", " ", self.papel_outro or "").strip() if self.papel == self.Papel.OUTRO else ""
        if _arquivo_mudou(self, "foto") and self.foto:
            self.foto, _, _ = gerar_versao_imagem(self.foto, 480)
        super().save(*args, **kwargs)

    @property
    def papel_texto(self):
        """ "Professor", "Trabalhou no Dom Bosco", o texto livre de "Outros", ou "" (aluno, ou visitante sem papel)."""
        if not self.visitante or not self.papel:
            return ""
        if self.papel == self.Papel.OUTRO:
            return self.papel_outro or "Outros"
        return self.Papel(self.papel).label

    @property
    def ano_e_turma(self):
        """Para o painel: "1990 · Turma 301", "Visitante · Professor · ingresso 1995" ou o que houver."""
        if self.visitante:
            partes = ["Visitante", self.papel_texto, f"ingresso {self.ano}" if self.ano else ""]
            return " · ".join(p for p in partes if p)
        partes = [str(self.ano) if self.ano else "", f"Turma {self.turma}" if self.turma else ""]
        return " · ".join(p for p in partes if p) or "Sem ano e turma"

    @property
    def anos_ata(self):
        return sorted({h["ano"] for h in self.historico_ata if h.get("ano")})

    @property
    def fez_checkin(self):
        """Cadastro da ata que a pessoa ainda não completou não tem check-in de verdade."""
        return not (self.da_ata and not self.consentimento)

    @property
    def novo(self):
        return self.fez_checkin and self.checkin_em >= timezone.now() - timedelta(hours=Aluno.HORAS_NOVO)

    @property
    def recente(self):
        return self.fez_checkin and self.checkin_em >= timezone.now() - timedelta(hours=Aluno.HORAS_RECENTE)

    # Selo NOVO e topo da lista; "Check-in feito agora" no perfil.
    HORAS_NOVO = 24
    HORAS_RECENTE = 2


class ConfirmacaoEmail(models.Model):
    """Código de 6 dígitos enviado ao e-mail de quem faz check-in (confirmacao.py).

    Guarda só o hash do código. Vale por alguns minutos, para poucas tentativas e uma vez só.
    """

    email = models.EmailField(db_index=True)
    codigo_hash = models.CharField(max_length=64)
    criado_em = models.DateTimeField(default=timezone.now, db_index=True)
    expira_em = models.DateTimeField()
    tentativas = models.PositiveSmallIntegerField(default=0)
    usado_em = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-criado_em", "-id"]
        verbose_name = "confirmação de e-mail"
        verbose_name_plural = "confirmações de e-mail"

    def __str__(self):
        return f"confirmação nº {self.pk}"


class RedeSocial(Timestamped):
    """Uma rede social do ex-aluno (até 3). Aparece no perfil como texto: o totem não abre links."""

    aluno = models.ForeignKey(Aluno, on_delete=models.CASCADE, related_name="redes")
    rede = models.CharField(max_length=12, choices=redes.ESCOLHAS)
    usuario = models.CharField(
        "usuário", max_length=100,
        help_text='Só o usuário, sem @ (ou o endereço do perfil, que é limpo ao salvar). Em "Outra rede": site.com/caminho.',
    )
    ordem = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["aluno", "ordem", "id"]
        verbose_name = "rede social"
        verbose_name_plural = "redes sociais"
        constraints = [models.UniqueConstraint(fields=["aluno", "rede", "usuario"], name="rede_social_unica_por_aluno")]

    def __str__(self):
        return f"{self.get_rede_display()}: {self.exibir}"

    @property
    def rotulo(self):
        return self.get_rede_display()

    @property
    def exibir(self):
        rede = redes.POR_ID.get(self.rede)
        return rede.exibir(self.usuario) if rede else self.usuario

    def clean(self):
        try:
            self.rede, self.usuario = redes.validar(self.rede, self.usuario)
        except redes.RedeInvalida as exc:
            raise ValidationError({"usuario": str(exc)}) from exc


class FotoAluno(Timestamped):
    """Foto enviada no check-in. Só aparece no totem depois de aprovada."""

    class Status(models.TextChoices):
        PENDENTE = "pendente", "Pendente"
        APROVADA = "aprovada", "Aprovada"
        RECUSADA = "recusada", "Recusada"

    aluno = models.ForeignKey(Aluno, on_delete=models.CASCADE, related_name="fotos")
    imagem = models.ImageField(upload_to=_caminho("alunos/fotos"), editable=False)
    miniatura = models.ImageField(upload_to=_caminho("alunos/miniaturas"), blank=True, editable=False)
    largura = models.PositiveIntegerField(null=True, blank=True, editable=False)
    altura = models.PositiveIntegerField(null=True, blank=True, editable=False)
    legenda = models.CharField(max_length=140, blank=True)
    ano = models.PositiveSmallIntegerField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDENTE)

    class Meta:
        ordering = ["aluno", "ano", "id"]
        verbose_name = "foto de ex-aluno"
        verbose_name_plural = "fotos de ex-alunos"

    def __str__(self):
        return f"Foto de {self.aluno.nome}" + (f": {self.legenda}" if self.legenda else "")

    def save(self, *args, **kwargs):
        # O original enviado pelo celular nunca é guardado: só a versão reencodada, sem EXIF.
        if _arquivo_mudou(self, "imagem") and self.imagem:
            original = self.imagem
            self.imagem, self.largura, self.altura = gerar_versao_imagem(original, 2560)
            self.miniatura, _, _ = gerar_versao_imagem(original, 480)
        super().save(*args, **kwargs)


# ---------------------------------------------------------------- configuração

class ConfiguracaoMemorial(Timestamped):
    """Registro único com o comportamento dos totens e do check-in."""

    nome = models.CharField(max_length=120, default="Memorial Dom Bosco Maria Izabel Rodrigues")
    ano_inicial = models.PositiveSmallIntegerField(
        default=1958, help_text="Início dos blocos de 10 anos das fotos e do seletor de ano do check-in.",
    )
    segundos_inatividade = models.PositiveIntegerField(
        "aviso de inatividade após (s)", default=90, help_text='Sem toque por esse tempo, aparece "Ainda está aí?".',
    )
    segundos_contagem = models.PositiveIntegerField(
        "contagem do aviso (s)", default=15, help_text="Depois dela, o totem volta ao início da sala.",
    )
    segundos_lightbox = models.PositiveIntegerField(
        "foto ampliada fecha após (s)", default=45, help_text="Sem toque dentro da foto ampliada.",
    )
    segundos_atualizacao = models.PositiveIntegerField("checa conteúdo novo a cada (s)", default=300)
    videos_com_som = models.BooleanField(
        "vídeos começam com som", default=True,
        help_text="Desligado: os vídeos começam mudos (o visitante liga o som no player).",
    )
    class ModoCheckin(models.TextChoices):
        DIRETO = "direto", "Via check-in direto, com aprovação"
        EMAIL = "email", "Via e-mail, com código de segurança"

    modo_checkin = models.CharField(
        "aceite de check-ins", max_length=10, choices=ModoCheckin.choices, default=ModoCheckin.DIRETO,
        help_text=(
            "<b>Direto</b>: o check-in é gravado assim que o visitante envia o formulário (as fotos, e os perfis se "
            "“aprovar perfis” estiver ligado, passam pela aprovação). <b>Por e-mail</b>: o visitante recebe um código "
            "de 6 números no e-mail e só depois de digitá-lo o check-in é gravado. Exige o envio de e-mail funcionando "
            "no servidor: teste antes com <code>manage.py testar_email</code>."
        ),
    )
    aprovar_perfis = models.BooleanField(
        "aprovar perfis antes de aparecer", default=False,
        help_text="Desligado: o perfil aparece na Sala 06 logo após o check-in. As fotos sempre passam por aprovação.",
    )
    url_checkin = models.URLField(
        "endereço do check-in", blank=True,
        help_text="O que o QR Code abre. Vazio = <endereço deste servidor>/check-in/.",
    )
    termo_texto = models.TextField("texto do termo de consentimento", default=TERMO_PADRAO)
    termo_versao = models.CharField(
        "versão do termo", max_length=20, default=TERMO_VERSAO_PADRAO,
        help_text="Mude a versão sempre que mudar o texto: cada cadastro guarda a versão aceita.",
    )
    email_contato = models.EmailField(
        "e-mail para pedidos de remoção", blank=True,
        help_text="Aparece na página de check-in para quem quiser pedir a remoção dos dados.",
    )

    class Meta:
        verbose_name = "configuração do memorial"
        verbose_name_plural = "configuração do memorial"

    def __str__(self):
        return "Configuração do memorial"

    def save(self, *args, **kwargs):
        self.pk = 1
        super().save(*args, **kwargs)

    @classmethod
    def atual(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    @property
    def checkin_por_email(self):
        return self.modo_checkin == self.ModoCheckin.EMAIL


# ---------------------------------------------------------------- entradas e saídas

class Registro(models.Model):
    """Uma entrada ou saída do sistema. Só o sistema escreve aqui (memorial/registro.py).

    Nunca guarda e-mail nem IP. Quando um ex-aluno é removido (pedido de remoção / LGPD), o nome dele
    some dos registros antigos; ver signals.py.
    """

    class Direcao(models.TextChoices):
        ENTRADA = "entrada", "Entrada"
        SAIDA = "saida", "Saída"

    class Tipo(models.TextChoices):
        CHECKIN_NOVO = "checkin_novo", "Check-in novo"
        CHECKIN_ATUALIZADO = "checkin_atualizado", "Check-in atualizado"
        FOTO_ENVIADA = "foto_enviada", "Foto enviada no check-in"
        CADASTRO_CRIADO = "cadastro_criado", "Cadastro criado"
        CADASTRO_ALTERADO = "cadastro_alterado", "Cadastro alterado"
        LOGIN = "login", "Login da equipe"
        LOGIN_RECUSADO = "login_recusado", "Login recusado"
        CADASTRO_REMOVIDO = "cadastro_removido", "Cadastro removido"
        ALUNO_REMOVIDO = "aluno_removido", "Ex-aluno removido"
        EXPORTACAO = "exportacao", "Exportação de dados"
        AVISO_EMAIL = "aviso_email", "Aviso por e-mail"
        LOGOUT = "logout", "Logout da equipe"

    em = models.DateTimeField("data e hora", default=timezone.now, db_index=True)
    direcao = models.CharField("direção", max_length=7, choices=Direcao.choices, db_index=True)
    tipo = models.CharField(max_length=20, choices=Tipo.choices, db_index=True)
    descricao = models.CharField("descrição", max_length=255)
    autor = models.CharField("quem", max_length=150)
    busca = models.CharField(max_length=420, editable=False)
    aluno_ref = models.PositiveBigIntegerField("ex-aluno nº", null=True, blank=True, db_index=True, editable=False)

    class Meta:
        ordering = ["-em", "-id"]
        verbose_name = "entrada ou saída"
        verbose_name_plural = "entradas e saídas"
        default_permissions = ("view",)  # ninguém cria, altera ou apaga pelo admin

    def __str__(self):
        return f"{self.get_direcao_display()} · {self.descricao}"


def _arquivo_mudou(obj, campo):
    novo = getattr(obj, campo).name or ""
    if not obj.pk:
        return bool(novo)
    anterior = type(obj).objects.filter(pk=obj.pk).values_list(campo, flat=True).first()
    return (anterior or "") != novo
