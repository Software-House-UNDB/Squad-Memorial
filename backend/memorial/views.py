"""API pública do Memorial (/api/memorial/).

Leitura sem autenticação para os totens; o único POST é o check-in, com limite de frequência por IP,
campo isca e verificação das imagens. Nenhuma resposta inclui e-mail, IP ou consentimento.
"""

import hashlib
import math
import re
from datetime import timedelta

from django.db.models import Case, Count, DateTimeField, F, Max, Q, When
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, parser_classes, throttle_classes
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.settings import api_settings
from rest_framework.throttling import SimpleRateThrottle

from . import confirmacao
from .media import ImagemInvalida, validar_imagem_enviada
from .models import (
    Acontecimento,
    Aluno,
    Apresentacao,
    ConfiguracaoMemorial,
    Decada,
    Foto,
    FotoAluno,
    Publicacao,
    Sala,
    Video,
    chave_turma,
    normalizar,
)
from .serializers import (
    CheckinSerializer,
    JaCadastrado,
    montar_aluno_perfil,
    montar_aluno_resumo,
    montar_apresentacao,
    montar_config,
    montar_config_checkin,
    montar_decada,
    montar_foto,
    montar_foto_de_aluno,
    montar_publicacao,
    montar_sala,
    montar_video,
    registrar_checkin,
)

POR_PAGINA = 12
COLEGAS_NO_PERFIL = 4  # o perfil mostra até 4; o total vai em totalColegas
COLEGAS_POR_PAGINA = 24  # "ver mais colegas" no perfil
MAX_FOTOS_CHECKIN = 3
SEM_CACHE = {"Cache-Control": "no-store"}


# ---------------------------------------------------------------- totem das salas

def _sala_ativa(numero):
    return get_object_or_404(Sala, numero=numero, ativa=True)


def alunos_visiveis():
    """Na Sala 06 só aparece quem está aprovado e deu consentimento no check-in, ou veio da ata da escola."""
    return Aluno.objects.filter(
        Q(consentimento=True) | Q(da_ata=True), status=Aluno.Status.APROVADO, ano__isnull=False,
    )


def fotos_de_alunos():
    """Fotos aprovadas de ex-alunos e visitantes que aparecem na Sala 06 (os perfis ocultos ficam de fora)."""
    return FotoAluno.objects.filter(status=FotoAluno.Status.APROVADA, aluno__in=alunos_visiveis())


def calcular_versao(sala):
    """Hash que só muda quando algo desta sala (ou a configuração) muda, inclusive exclusões.

    O totem consulta /versao/?sala=N periodicamente e só baixa a sala de novo quando o valor muda.
    """
    config = ConfiguracaoMemorial.atual()
    partes = [f"sala:{sala.pk}:{sala.atualizado_em.isoformat()}", f"config:{config.atualizado_em.isoformat()}"]
    for modelo, filtro in (
        (Apresentacao, {"sala": sala}), (Decada, {"sala": sala}), (Acontecimento, {"decada__sala": sala}),
        (Foto, {"sala": sala}), (Publicacao, {"sala": sala}), (Video, {"sala": sala}),
    ):
        agg = modelo.objects.filter(**filtro).aggregate(n=Count("id"), m=Max("atualizado_em"))
        partes.append(f"{modelo.__name__}:{agg['n']}:{agg['m']}")
    if sala.tipo == Sala.Tipo.FECHAMENTO:
        partes.append(f"demo:{Aluno.objects.filter(demonstrativo=True).count()}")
        # aprovar/recusar/apagar uma foto, ou ocultar o perfil do dono, muda a aba Fotos da Sala 06
        agg = fotos_de_alunos().aggregate(n=Count("id"), m=Max("atualizado_em"), a=Max("aluno__atualizado_em"))
        partes.append(f"FotoAluno:{agg['n']}:{agg['m']}:{agg['a']}")
    return hashlib.sha1("|".join(partes).encode(), usedforsecurity=False).hexdigest()[:16]


@api_view(["GET"])
def sala(request, numero):
    """Tudo que o totem da sala precisa, em uma chamada (guardada em cache para funcionar offline)."""
    s = _sala_ativa(numero)
    # cada coleção na sua aba: Fotos, e Informativos e Ópera só se a sala tiver a aba ligada
    por_colecao = {c: [] for c in Foto.Colecao.values}
    for f in Foto.objects.filter(sala=s, publicado=True):
        if s.tem_aba(f.colecao):
            por_colecao[f.colecao].append(f)
    fotos, informativos, opera = (por_colecao[c] for c in (Foto.Colecao.FOTOS, Foto.Colecao.INFORMATIVOS, Foto.Colecao.OPERA))
    publicacoes = (
        list(Publicacao.objects.filter(sala=s, publicado=True).exclude(total_paginas=0).prefetch_related("paginas"))
        if s.aba_informativos else []
    )
    videos = list(Video.objects.filter(sala=s, publicado=True))
    apresentacao = Apresentacao.objects.filter(sala=s, publicado=True).first()
    decadas = list(Decada.objects.filter(sala=s, publicado=True).prefetch_related("acontecimentos"))
    demonstrativo = any(x.demonstrativo for x in (*fotos, *informativos, *publicacoes, *opera, *videos, *decadas)) or bool(
        apresentacao and apresentacao.demonstrativo
    )
    if s.tipo == Sala.Tipo.FECHAMENTO:
        demonstrativo = demonstrativo or alunos_visiveis().filter(demonstrativo=True).exists()
        # as fotos enviadas no check-in (já aprovadas) entram junto com as da sala, separadas por década no totem
        fotos_alunos = [montar_foto_de_aluno(f) for f in fotos_de_alunos().select_related("aluno").order_by("id")]
    else:
        fotos_alunos = []
    return Response({
        "versao": calcular_versao(s),
        "config": montar_config(ConfiguracaoMemorial.atual()),
        "sala": montar_sala(s),
        "demonstrativo": demonstrativo,
        "apresentacao": montar_apresentacao(apresentacao) if apresentacao else None,
        "decadas": [montar_decada(d) for d in decadas],
        "fotos": [montar_foto(f) for f in fotos] + fotos_alunos,
        "informativos": [montar_foto(f) for f in informativos],
        "publicacoes": [montar_publicacao(p) for p in publicacoes],
        "opera": [montar_foto(f) for f in opera],
        "videos": [montar_video(v) for v in videos],
    }, headers={"Cache-Control": "no-cache"})


@api_view(["GET"])
def versao(request):
    try:
        numero = int(request.query_params.get("sala", ""))
    except ValueError:
        return Response({"erro": "Informe ?sala=N."}, status=status.HTTP_400_BAD_REQUEST)
    return Response({"versao": calcular_versao(_sala_ativa(numero))}, headers=SEM_CACHE)


# ---------------------------------------------------------------- Sala 06

def _inteiro(valor, padrao=None):
    try:
        return int(valor)
    except (TypeError, ValueError):
        return padrao


def _ordenar(qs):
    """Check-ins recentes primeiro (o mais novo no topo), depois os demais por nome."""
    limite = timezone.now() - timedelta(hours=Aluno.HORAS_NOVO)
    return qs.annotate(
        recente_em=Case(When(checkin_em__gte=limite, then=F("checkin_em")), default=None, output_field=DateTimeField()),
    ).order_by(F("recente_em").desc(nulls_last=True), "nome_busca", "id")


@api_view(["GET"])
def alunos(request):
    """Busca do diretório: ?q=joao sil&ano=1998&decada=1990-1999&pagina=1.

    Cada palavra de `q` precisa estar no nome (sem acento e sem diferença de maiúsculas). Com número ("301",
    "8 serie") ou começando por "turma" ("turma mmav"), `q` também encontra a turma.
    """
    p = request.query_params
    base = alunos_visiveis()
    qs = base.filter(_busca_nome_ou_turma(p.get("q", "")))
    ano = _inteiro(p.get("ano"))
    if ano:
        qs = qs.filter(ano=ano)
    decada = (p.get("decada") or "").replace("–", "-").split("-")
    if len(decada) == 2 and all(_inteiro(x) for x in decada):
        qs = qs.filter(ano__gte=int(decada[0]), ano__lte=int(decada[1]))

    total = qs.count()
    paginas = max(1, math.ceil(total / POR_PAGINA))
    pagina = min(max(1, _inteiro(p.get("pagina"), 1)), paginas)
    inicio = (pagina - 1) * POR_PAGINA
    resultados = _ordenar(qs)[inicio:inicio + POR_PAGINA]
    return Response({
        "total": total,
        "pagina": pagina,
        "paginas": paginas,
        "porPagina": POR_PAGINA,
        "anos": list(base.order_by("ano").values_list("ano", flat=True).distinct()),
        "resultados": [montar_aluno_resumo(a) for a in resultados],
    }, headers=SEM_CACHE)


def _busca_nome_ou_turma(q):
    """Filtro da busca: o nome tem todas as palavras, ou (se parece turma) a turma começa pelo que foi digitado."""
    texto = normalizar(q)
    filtro = Q()
    for palavra in texto.split():
        filtro &= Q(nome_busca__contains=palavra)
    pede_turma = re.match(r"turma\b", texto)
    chave = chave_turma(re.sub(r"^turma\b", "", texto))
    if chave and (pede_turma or re.search(r"\d", chave)):
        filtro = Q(turma_chave__startswith=chave) if pede_turma else filtro | Q(turma_chave__startswith=chave)
    return filtro


@api_view(["GET"])
def colegas(request, pk):
    """Todos os colegas de turma (mesmo ano e mesma turma) de um ex-aluno, em páginas: ?pagina=2."""
    a = get_object_or_404(alunos_visiveis(), pk=pk)
    qs = alunos_visiveis().filter(ano=a.ano, turma_chave=a.turma_chave).exclude(pk=a.pk)
    if not a.turma_chave:  # sem turma não há "colegas de turma"
        qs = qs.none()
    total = qs.count()
    paginas = max(1, math.ceil(total / COLEGAS_POR_PAGINA))
    pagina = min(max(1, _inteiro(request.query_params.get("pagina"), 1)), paginas)
    inicio = (pagina - 1) * COLEGAS_POR_PAGINA
    return Response({
        "total": total,
        "pagina": pagina,
        "paginas": paginas,
        "porPagina": COLEGAS_POR_PAGINA,
        "resultados": [montar_aluno_resumo(c) for c in _ordenar(qs)[inicio:inicio + COLEGAS_POR_PAGINA]],
    }, headers=SEM_CACHE)


@api_view(["GET"])
def aluno(request, pk):
    a = get_object_or_404(alunos_visiveis().prefetch_related("redes"), pk=pk)
    fotos = a.fotos.filter(status=FotoAluno.Status.APROVADA)
    turma = alunos_visiveis().filter(ano=a.ano, turma_chave=a.turma_chave).exclude(pk=a.pk)
    if not a.turma_chave:  # sem turma não há "colegas de turma"
        turma = turma.none()
    colegas = list(_ordenar(turma)[:COLEGAS_NO_PERFIL])
    total = len(colegas) if len(colegas) < COLEGAS_NO_PERFIL else turma.count()
    return Response(montar_aluno_perfil(a, fotos, colegas, total), headers=SEM_CACHE)


# ---------------------------------------------------------------- check-in

class _LimiteCheckin(SimpleRateThrottle):
    """Limite por IP só para o envio (POST). A leitura da configuração não conta."""

    def get_rate(self):
        # lido a cada pedido (e não na definição da classe), para valer o que estiver no settings
        return api_settings.DEFAULT_THROTTLE_RATES[self.scope]

    def get_cache_key(self, request, view):
        if request.method != "POST":
            return None
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class LimiteCheckinMinuto(_LimiteCheckin):
    scope = "checkin_minuto"


class LimiteCheckinHora(_LimiteCheckin):
    scope = "checkin_hora"


@api_view(["GET", "POST"])
@parser_classes([MultiPartParser, FormParser, JSONParser])
@throttle_classes([LimiteCheckinMinuto, LimiteCheckinHora])
def checkin(request):
    """GET: textos do formulário. POST (multipart): o check-in do visitante.

    O modo vem do painel (Configuração, "Aceite de check-ins"):
    - direto: o primeiro envio, com as fotos, grava o check-in (201);
    - por e-mail, em duas etapas (confirmacao.py): sem `codigo`, confere os dados e manda o código ao e-mail
      (202); com `codigo`, grava o check-in (201).
    As respostas são mínimas e não ecoam nenhum dado enviado.
    """
    config = ConfiguracaoMemorial.atual()
    if request.method == "GET":
        return Response(montar_config_checkin(config))

    entrada = CheckinSerializer(data=request.data, config=config)
    if not entrada.is_valid():
        erros = {campo: str(msgs[0]) for campo, msgs in entrada.errors.items()}
        return Response({"erros": erros}, status=status.HTTP_400_BAD_REQUEST)
    dados = entrada.validated_data
    etapa_codigo = config.checkin_por_email and not dados["codigo"].strip()

    # Robôs preenchem o campo isca, que é invisível para pessoas: finge que deu certo e não manda nada.
    if dados["site"].strip():
        return Response({"ok": True}, status=status.HTTP_202_ACCEPTED if etapa_codigo else status.HTTP_201_CREATED)

    # As fotos são conferidas antes do código, para um erro nelas não gastar o código.
    imagens = request.FILES.getlist("fotos")
    if len(imagens) > MAX_FOTOS_CHECKIN:
        return Response({"erros": {"fotos": "Envie no máximo 3 fotos."}}, status=status.HTTP_400_BAD_REQUEST)
    try:
        for imagem in imagens:
            validar_imagem_enviada(imagem)
    except ImagemInvalida as exc:
        return Response({"erros": {"fotos": str(exc)}}, status=status.HTTP_400_BAD_REQUEST)

    try:
        if etapa_codigo:
            confirmacao.pedir_codigo(dados["email"], dados["nome"], dados["ano"], config)
            return Response({"ok": True, "codigo": "enviado"}, status=status.HTTP_202_ACCEPTED)
        if config.checkin_por_email:
            confirmacao.confirmar_codigo(dados["email"], dados["codigo"], dados["ano"])
        else:
            confirmacao.conferir_regras(dados["email"], dados["ano"])
        registrar_checkin(dados, imagens, config, request.build_absolute_uri(reverse("administracao_aprovacoes")))
    except confirmacao.Recusado as r:
        return Response({"erros": {r.campo: r.mensagem}}, status=r.status)
    except JaCadastrado:
        return Response({"erros": {"geral": confirmacao.MSG_JA_CADASTRADO}}, status=status.HTTP_409_CONFLICT)
    return Response({"ok": True}, status=status.HTTP_201_CREATED)
