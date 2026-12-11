"""Formatos da API pública, iguais a frontend/src/dados/tipos.ts.

Regra de privacidade: nada aqui lê `email`, IP ou dados de consentimento de um Aluno. Os testes
(tests.py) conferem que nenhuma resposta da API contém e-mail.
"""

import json
import re

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers

from . import redes as redes_sociais
from .models import Aluno, ConfiguracaoMemorial, FotoAluno, Registro, ano_atual, normalizar
from .notificacoes import avisar_equipe
from .registro import VISITANTE, registrar, sem_registro


class JaCadastrado(Exception):
    """O e-mail do check-in já tem cadastro neste ano."""


def _url(campo):
    # URL relativa (/media/...): o navegador resolve contra a origem do app, que pode ser o nginx
    # do compose ou o Vercel (que repassa /media ao servidor). Absoluta quebraria atrás de túnel/proxy.
    return campo.url if campo else None


# ---------------------------------------------------------------- totem

def montar_config(c: ConfiguracaoMemorial):
    return {
        "nome": c.nome,
        "anoInicial": c.ano_inicial,
        "segundosInatividade": c.segundos_inatividade,
        "segundosContagem": c.segundos_contagem,
        "segundosLightbox": c.segundos_lightbox,
        "segundosAtualizacao": c.segundos_atualizacao,
        "videosComSom": c.videos_com_som,
        "urlCheckin": c.url_checkin,
        "checkinPorEmail": c.checkin_por_email,
    }


def montar_sala(s):
    return {
        "numero": s.numero, "slug": s.slug, "nome": s.nome, "titulo": s.titulo,
        "subtitulo": s.subtitulo, "cor": s.cor.upper(), "tipo": s.tipo,
        # abas próprias de fotos: Informativos (Sala 01, antes de Fotos) e Ópera (Sala de Artes, depois de Fotos)
        "abaInformativos": s.aba_informativos,
        "abaOpera": s.aba_opera,
    }


def montar_apresentacao(a):
    return {"titulo": a.titulo, "texto": a.paragrafos, "foto": _url(a.foto), "legenda": a.legenda, "icone": a.icone}


def montar_decada(d):
    return {
        "id": d.pk, "rotulo": d.rotulo, "periodo": d.periodo, "titulo": d.titulo, "resumo": d.resumo,
        "icone": d.icone, "foto": _url(d.foto),
        "acontecimentos": [{"ano": e.ano, "texto": e.texto} for e in d.acontecimentos.all()],
    }


def montar_foto(f):
    return {
        "id": f.pk, "ano": f.ano, "legenda": f.legenda, "credito": f.credito, "alt": f.alt or f.legenda,
        "src": _url(f.exibicao), "miniatura": _url(f.miniatura), "largura": f.largura, "altura": f.altura,
    }


def montar_publicacao(p):
    """Jornal ou revista da aba Informativos: a capa e as páginas já em imagem (o totem não abre PDF)."""
    return {
        "id": p.pk, "ano": p.ano, "titulo": p.titulo, "descricao": p.descricao, "capa": _url(p.capa),
        "paginas": [
            {"numero": g.numero, "src": _url(g.imagem), "miniatura": _url(g.miniatura), "largura": g.largura, "altura": g.altura}
            for g in p.paginas.all()
        ],
    }


def montar_foto_de_aluno(f):
    """Foto aprovada de ex-aluno na aba Fotos da Sala 06, no mesmo formato das fotos da sala.

    O id fica negativo para nunca coincidir com o de uma Foto da sala; sem ano na foto, vale o ano de formatura.
    """
    a = f.aluno
    quem = (a.papel_texto or "Visitante") if a.visitante else (f"Turma {a.turma}" if a.turma else "")
    turma = f" · {quem}" if quem else ""
    return {
        "id": -f.pk, "ano": f.ano or a.ano, "legenda": f.legenda or f"Lembrança de {a.nome}",
        "credito": f"Enviada por {a.nome} ({a.ano}{turma})", "alt": f.legenda or f"Foto enviada por {a.nome}",
        "src": _url(f.imagem), "miniatura": _url(f.miniatura), "largura": f.largura, "altura": f.altura,
    }


def montar_video(v):
    return {
        "id": v.pk, "titulo": v.titulo, "descricao": v.descricao, "tipo": v.tipo,
        "src": _url(v.arquivo), "capa": _url(v.capa), "duracao": v.duracao_segundos,
        "destaque": v.destaque, "legenda": _url(v.legenda),
    }


# ---------------------------------------------------------------- Sala 06

def montar_aluno_resumo(a: Aluno):
    return {
        "id": a.pk, "nome": a.nome, "ano": a.ano, "turma": a.turma, "foto": _url(a.foto),
        # visitante: não foi aluno; "ano" é o de ingresso no Grupo Dom Bosco e "papel" diz o que foi (ou "")
        "visitante": a.visitante, "papel": a.papel_texto,
        "checkinEm": timezone.localtime(a.checkin_em).isoformat(), "novo": a.novo,
    }


def montar_rede(rede, usuario):
    """`link` só em "outra": o endereço vem da pessoa, e o totem o mostra como texto, nunca clicável."""
    item = {"rede": rede, "rotulo": redes_sociais.POR_ID[rede].rotulo if rede in redes_sociais.POR_ID else rede, "usuario": usuario}
    if rede == "outra":
        item["link"] = f"https://{usuario}"
    return item


def montar_aluno_perfil(a: Aluno, fotos, colegas, total_colegas=None):
    return {
        **montar_aluno_resumo(a),
        "recente": a.recente,
        # cadastro vindo da ata da escola: anos em que o nome aparece; fezCheckin=false se a pessoa ainda não veio
        "anosAta": a.anos_ata,
        "fezCheckin": a.fez_checkin,
        # Campos antigos: o frontend até a versão de novembro de 2026 lê só estes dois.
        "instagram": a.instagram,
        "facebook": a.facebook,
        "redes": [montar_rede(r, u) for r, u in redes_sociais.do_aluno(a)],
        "fotos": [
            {"id": f.pk, "src": _url(f.imagem), "miniatura": _url(f.miniatura), "legenda": f.legenda, "ano": f.ano}
            for f in fotos
        ],
        "colegas": [montar_aluno_resumo(c) for c in colegas],
        "totalColegas": len(colegas) if total_colegas is None else total_colegas,
    }


def montar_config_checkin(c: ConfiguracaoMemorial):
    return {
        "anoInicial": c.ano_inicial,
        "anoAtual": ano_atual(),
        "termoTexto": c.termo_texto,
        "termoVersao": c.termo_versao,
        "emailContato": c.email_contato,
        # true: duas etapas (código no e-mail); false: o check-in é gravado no primeiro envio
        "confirmacaoEmail": c.checkin_por_email,
        # true: o perfil só aparece na Sala 06 depois da aprovação (a tela final avisa)
        "aprovarPerfis": c.aprovar_perfis,
        # validade do código: o celular reaproveita o código já enviado se o visitante só corrigir os dados
        "codigoMinutos": settings.CHECKIN_CODIGO_MINUTOS,
    }


# ---------------------------------------------------------------- check-in (entrada)

MSG = {
    "nome": "Escreva nome e sobrenome.",
    "ano": "Escolha o ano em que estudou.",
    "turma": "Informe a turma, por exemplo 3º A.",
    "ano_ingresso": "Escolha o ano em que entrou no Grupo Dom Bosco.",
    "papel": "Escolha o que você foi no Dom Bosco.",
    "papel_outro": "Conte em poucas palavras o que você foi no Dom Bosco.",
    "email": "Informe um e-mail válido, por exemplo nome@email.com.",
    "instagram": "Confira o Instagram: só o nome de usuário, sem espaços.",
    "facebook": "Confira o Facebook: só o nome de usuário ou o endereço do perfil.",
    "consentimento": "Marque a autorização para aparecer nos totens.",
    "redes": "Confira as redes sociais.",
    "redes_max": f"Informe no máximo {redes_sociais.MAX_REDES} redes sociais.",
}


def _so_usuario(valor, dominio):
    """'@fulano', 'instagram.com/fulano/' e 'https://www.instagram.com/fulano' viram 'fulano'."""
    v = (valor or "").strip()
    v = re.sub(rf"^(https?://)?(www\.|m\.)?{dominio}\.com/", "", v, flags=re.I)
    return v.strip("/").lstrip("@").strip()


class CheckinSerializer(serializers.Serializer):
    nome = serializers.CharField(max_length=120, allow_blank=True, error_messages={"max_length": MSG["nome"]})
    # Ex-aluno: ano e turma opcionais. Visitante (não foi aluno): ano de ingresso no Grupo Dom Bosco e papel
    # obrigatórios, sem turma; papel "outro" pede o texto em papel_outro.
    ano = serializers.CharField(max_length=4, required=False, allow_blank=True, default="")
    turma = serializers.CharField(
        max_length=30, required=False, allow_blank=True, default="", error_messages={"max_length": MSG["turma"]},
    )
    visitante = serializers.BooleanField(required=False, default=False)
    papel = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    papel_outro = serializers.CharField(
        max_length=60, required=False, allow_blank=True, default="", error_messages={"max_length": MSG["papel_outro"]},
    )
    email = serializers.CharField(max_length=254, allow_blank=True)
    instagram = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    facebook = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    # Novo: lista de até 3 redes em JSON, [{"rede": "tiktok", "usuario": "maria"}]. Quando vem, vale mais que
    # instagram e facebook (que o frontend antigo continua enviando).
    redes = serializers.CharField(required=False, allow_blank=True, default="")
    consentimento = serializers.BooleanField(required=False, default=False)
    site = serializers.CharField(required=False, allow_blank=True, default="")  # isca anti-robô
    # Vazio: etapa 1 (manda o código ao e-mail). Preenchido: etapa 2 (grava o check-in). Ver confirmacao.py.
    codigo = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")

    def __init__(self, *args, config: ConfiguracaoMemorial, **kwargs):
        super().__init__(*args, **kwargs)
        self.config = config

    def validate_nome(self, v):
        partes = [p for p in re.sub(r"\s+", " ", v).strip().split(" ") if re.search(r"[^\W\d_]", p)]
        if len(partes) < 2 or len(" ".join(partes)) < 4:
            raise serializers.ValidationError(MSG["nome"])
        return " ".join(partes)

    def validate_ano(self, v):
        if not str(v or "").strip():
            return None
        try:
            ano = int(v)
        except (TypeError, ValueError):
            raise serializers.ValidationError(MSG["ano"]) from None
        if not self.config.ano_inicial <= ano <= ano_atual():
            raise serializers.ValidationError(MSG["ano"])
        return ano

    def validate_turma(self, v):
        return re.sub(r"\s+", " ", v or "").strip()

    def validate_email(self, v):
        v = v.strip().lower()
        try:
            serializers.EmailField().run_validation(v)
        except serializers.ValidationError:
            raise serializers.ValidationError(MSG["email"]) from None
        return v

    def validate_instagram(self, v):
        v = _so_usuario(v, "instagram")
        if v and not re.fullmatch(r"[A-Za-z0-9._]{1,30}", v):
            raise serializers.ValidationError(MSG["instagram"])
        return v

    def validate_facebook(self, v):
        """Formato do frontend antigo: Facebook sem prefixo, "<rede>/<usuario>" ou "outra/<site>/<caminho>"."""
        v = _so_usuario(v, "facebook")
        if not v:
            return v
        if not re.fullmatch(r"[A-Za-z0-9.\-_/?=]{1,100}", v):
            raise serializers.ValidationError(MSG["facebook"])
        for rede, usuario in redes_sociais.de_campos_antigos("", v):
            try:
                redes_sociais.validar(rede, usuario)
            except redes_sociais.RedeInvalida as exc:
                raise serializers.ValidationError(str(exc)) from exc
        return v

    def validate_redes(self, v):
        if not v.strip():
            return None
        try:
            lista = json.loads(v)
        except ValueError:
            raise serializers.ValidationError(MSG["redes"]) from None
        if not isinstance(lista, list) or not all(isinstance(i, dict) for i in lista):
            raise serializers.ValidationError(MSG["redes"])
        lista = [i for i in lista if str(i.get("usuario") or "").strip()]
        if len(lista) > redes_sociais.MAX_REDES:
            raise serializers.ValidationError(MSG["redes_max"])
        limpas = []
        for item in lista:
            try:
                par = redes_sociais.validar(str(item.get("rede") or ""), str(item.get("usuario") or ""))
            except redes_sociais.RedeInvalida as exc:
                raise serializers.ValidationError(str(exc)) from exc
            if par not in limpas:
                limpas.append(par)
        return limpas

    def validate(self, dados):
        if dados.get("visitante"):
            erros = {}
            if dados.get("ano") is None:
                erros["ano"] = MSG["ano_ingresso"]
            papel = (dados.get("papel") or "").strip()
            outro = re.sub(r"\s+", " ", dados.get("papel_outro") or "").strip()
            if papel not in Aluno.Papel.values:
                erros["papel"] = MSG["papel"]
            elif papel == Aluno.Papel.OUTRO and len(outro) < 3:
                erros["papel_outro"] = MSG["papel_outro"]
            if erros:
                raise serializers.ValidationError(erros)
            dados["turma"], dados["papel"] = "", papel
            dados["papel_outro"] = outro if papel == Aluno.Papel.OUTRO else ""
        else:
            dados["papel"], dados["papel_outro"] = "", ""
        if dados.get("redes") is None:
            # Já validados em validate_instagram e validate_facebook. O Facebook fica como veio (pode ter caminho e ?id=).
            dados["redes"] = [
                (r, u) if r == "facebook" else redes_sociais.validar(r, u)
                for r, u in redes_sociais.de_campos_antigos(dados.get("instagram"), dados.get("facebook"))
            ]
        dados["instagram"], dados["facebook"] = redes_sociais.campos_antigos(dados["redes"])
        return dados

    def validate_consentimento(self, v):
        if not v:
            raise serializers.ValidationError(MSG["consentimento"])
        return v


def cadastro_da_ata(nome, ano):
    """Cadastro vindo da ata, ainda sem check-in, com o mesmo nome e o ano escolhido entre os anos da ata.

    Bloqueia a linha (select_for_update): dois check-ins ao mesmo tempo não completam o mesmo cadastro.
    """
    candidatos = Aluno.objects.select_for_update().filter(
        da_ata=True, consentimento=False, email="", nome_busca=normalizar(nome),
    ).order_by("id")
    if ano is None:
        return None
    for a in candidatos:
        if ano == a.ano or ano in a.anos_ata:
            return a
    return None


def registrar_checkin(dados, imagens, config: ConfiguracaoMemorial, url_painel):
    """Cria o cadastro e guarda as fotos. Só é chamado depois do código confirmado (confirmacao.py).

    Um check-in por e-mail e ano: se já existe, levanta JaCadastrado e nada muda (o limite por e-mail é
    conferido antes, em confirmacao.py). Alterar um cadastro existente é com a equipe, pelo painel.
    """
    agora = timezone.now()
    campos = {
        "nome": dados["nome"],
        "turma": dados["turma"],
        "visitante": bool(dados.get("visitante")),
        "papel": dados.get("papel", ""),
        "papel_outro": dados.get("papel_outro", ""),
        "instagram": dados["instagram"],
        "facebook": dados["facebook"],
        "consentimento": True,
        "consentimento_em": agora,
        "consentimento_versao": config.termo_versao,
        "checkin_em": agora,
        "origem": Aluno.Origem.CHECKIN,
    }
    status = Aluno.Status.PENDENTE if config.aprovar_perfis else Aluno.Status.APROVADO
    # Registrado aqui, como check-in do visitante, e não como cadastro genérico pelos signals.
    # Tudo ou nada: uma foto que falhe no meio não deixa um cadastro pela metade.
    try:
        with sem_registro(), transaction.atomic():
            # Quem está na ata da escola já tem cadastro: o check-in completa esse, não cria outro.
            # Visitante não foi aluno: nunca completa um cadastro da ata.
            aluno = None if campos["visitante"] else cadastro_da_ata(dados["nome"], dados["ano"])
            da_ata = aluno is not None
            if da_ata:
                for campo, valor in campos.items():
                    setattr(aluno, campo, valor)
                aluno.email, aluno.ano, aluno.status = dados["email"], dados["ano"], status
            else:
                aluno = Aluno(email=dados["email"], ano=dados["ano"], status=status, **campos)
            aluno.save()
            redes_sociais.gravar(aluno, dados["redes"])
            fotos = [FotoAluno.objects.create(aluno=aluno, imagem=imagem, ano=dados["ano"]) for imagem in imagens]
    except IntegrityError:  # o mesmo e-mail e ano gravados por outro pedido ao mesmo tempo
        raise JaCadastrado from None
    if da_ata:
        registrar(Registro.Tipo.CHECKIN_ATUALIZADO, f"Check-in (cadastro da ata): {aluno}", autor=VISITANTE, aluno_ref=aluno.pk)
    else:
        registrar(Registro.Tipo.CHECKIN_NOVO, f"Check-in: {aluno}", autor=VISITANTE, aluno_ref=aluno.pk)
    for _ in imagens:
        registrar(Registro.Tipo.FOTO_ENVIADA, f"Foto enviada por {aluno.nome}", autor=VISITANTE, aluno_ref=aluno.pk)
    avisar_equipe(aluno, fotos, True, url_painel)
    return aluno
