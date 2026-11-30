"""Números da tela inicial do painel (/administracao/): check-ins, fotos e ex-alunos num período.

Check-in é cadastro feito pelo visitante no celular (origem "checkin"). Uma pessoa (um e-mail) pode fazer até
três check-ins, um por ano em que estudou; por isso "pessoas" e "check-ins" são números diferentes.
Os cadastros vindos da ata só contam quando a pessoa os completa com o check-in.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from django.db.models import Count, Q
from django.db.models.functions import ExtractHour, TruncDate, TruncMonth, TruncWeek
from django.utils import timezone

from .models import Aluno, FotoAluno

PERIODOS = [
    ("hoje", "Hoje"),
    ("7d", "7 dias"),
    ("30d", "30 dias"),
    ("90d", "90 dias"),
    ("12m", "12 meses"),
    ("tudo", "Desde o início"),
]
PERIODO_PADRAO = "30d"
_DIAS = {"hoje": 1, "7d": 7, "30d": 30, "90d": 90, "12m": 365}
_MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


@dataclass
class Periodo:
    chave: str  # um de PERIODOS, ou "intervalo" (de/até escolhidos)
    inicio: date
    fim: date  # inclusivo
    rotulo: str

    @property
    def dias(self):
        return (self.fim - self.inicio).days + 1

    def anterior(self):
        """O período de mesmo tamanho logo antes deste, para comparar."""
        fim = self.inicio - timedelta(days=1)
        return Periodo("anterior", fim - timedelta(days=self.dias - 1), fim, "")

    def filtro(self, campo):
        tz = timezone.get_current_timezone()
        de = datetime.combine(self.inicio, time.min, tzinfo=tz)
        ate = datetime.combine(self.fim + timedelta(days=1), time.min, tzinfo=tz)
        return Q(**{f"{campo}__gte": de, f"{campo}__lt": ate})


def _data(valor):
    try:
        return date.fromisoformat(valor or "")
    except ValueError:
        return None


def _formatar(d):
    return d.strftime("%d/%m/%Y")


def ler_periodo(parametros, primeiro_checkin=None):
    """Período pedido na URL (?periodo=7d ou ?de=...&ate=...). Valor inválido vira o padrão, sem erro."""
    hoje = timezone.localdate()
    de, ate = _data(parametros.get("de")), _data(parametros.get("ate"))
    if de or ate:
        de = de or primeiro_checkin or hoje
        ate = min(ate or hoje, hoje)
        if de > ate:
            de, ate = ate, de
        return Periodo("intervalo", de, ate, f"{_formatar(de)} a {_formatar(ate)}")
    chave = parametros.get("periodo", PERIODO_PADRAO)
    rotulos = dict(PERIODOS)
    if chave not in rotulos:
        chave = PERIODO_PADRAO
    inicio = min(primeiro_checkin or hoje, hoje) if chave == "tudo" else hoje - timedelta(days=_DIAS[chave] - 1)
    return Periodo(chave, inicio, hoje, rotulos[chave])


def checkins():
    return Aluno.objects.filter(origem=Aluno.Origem.CHECKIN, demonstrativo=False)


def primeiro_checkin():
    primeiro = checkins().order_by("checkin_em").values_list("checkin_em", flat=True).first()
    return timezone.localdate(primeiro) if primeiro else None


def _variacao(atual, antes):
    """Diferença em relação ao período anterior: (texto, sentido) ou None quando não dá para comparar."""
    if not antes:
        return None
    if antes < 5 or abs(atual - antes) > antes * 3:
        # base pequena: "+6250%" não diz nada; o número de antes diz
        return (f"eram {antes} no período anterior", "sobe" if atual > antes else "desce" if atual < antes else "igual")
    pct = round((atual - antes) * 100 / antes)
    if pct == 0:
        return ("igual ao período anterior", "igual")
    return (f"{'+' if pct > 0 else ''}{pct}% sobre o período anterior", "sobe" if pct > 0 else "desce")


def _serie(qs, periodo):
    """Check-ins por dia (até 62 dias), por semana (até ~8 meses) ou por mês, com os intervalos vazios em zero."""
    if periodo.dias <= 62:
        passo, trunc = "dia", TruncDate("checkin_em")
    elif periodo.dias <= 240:
        passo, trunc = "semana", TruncWeek("checkin_em")
    else:
        passo, trunc = "mes", TruncMonth("checkin_em")
    contagem = {}
    for linha in qs.annotate(t=trunc).values("t").annotate(n=Count("id")):
        chave = linha["t"].date() if isinstance(linha["t"], datetime) else linha["t"]
        contagem[chave] = linha["n"]

    pontos = []
    if passo == "dia":
        d = periodo.inicio
        while d <= periodo.fim:
            pontos.append((d, f"{d.day:02d}/{d.month:02d}", _formatar(d)))
            d += timedelta(days=1)
    elif passo == "semana":
        d = periodo.inicio - timedelta(days=periodo.inicio.weekday())
        while d <= periodo.fim:
            pontos.append((d, f"{d.day:02d}/{d.month:02d}", f"semana de {_formatar(d)}"))
            d += timedelta(days=7)
    else:
        d = periodo.inicio.replace(day=1)
        while d <= periodo.fim:
            pontos.append((d, f"{_MESES[d.month - 1]}/{d.year % 100:02d}", f"{_MESES[d.month - 1]} de {d.year}"))
            d = (d + timedelta(days=32)).replace(day=1)
    maximo = max([contagem.get(p[0], 0) for p in pontos] + [1])
    # rótulo no eixo só a cada N barras, para não embolar
    a_cada = max(1, len(pontos) // 10)
    return {
        "passo": {"dia": "por dia", "semana": "por semana", "mes": "por mês"}[passo],
        "maximo": maximo,
        "barras": [
            {
                "rotulo": curto if i % a_cada == 0 or i == len(pontos) - 1 else "",
                "titulo": longo, "n": contagem.get(d, 0),
                "altura": round(contagem.get(d, 0) * 100 / maximo, 1),
            }
            for i, (d, curto, longo) in enumerate(pontos)
        ],
    }


def _por_decada(qs):
    linhas = qs.filter(ano__isnull=False).values("ano").annotate(n=Count("id")).values_list("ano", "n")
    decadas = {}
    for ano, n in linhas:
        decadas[ano // 10 * 10] = decadas.get(ano // 10 * 10, 0) + n
    maximo = max(decadas.values(), default=1)
    return [
        {"rotulo": f"Anos {d % 100:02d}" if d < 2000 else f"Anos {d}", "n": n, "largura": round(n * 100 / maximo, 1)}
        for d, n in sorted(decadas.items())
    ]


def _por_hora(qs):
    horas = dict(qs.annotate(h=ExtractHour("checkin_em")).values("h").annotate(n=Count("id")).values_list("h", "n"))
    if not horas:
        return None
    pico = max(horas, key=horas.get)
    return {"hora": pico, "n": horas[pico]}


def montar(periodo):
    """Tudo que a tela inicial mostra, para o período escolhido."""
    no_periodo = checkins().filter(periodo.filtro("checkin_em"))
    antes = checkins().filter(periodo.anterior().filtro("checkin_em"))
    total_checkins = no_periodo.count()
    pessoas = no_periodo.exclude(email="").values("email").distinct().count()
    pessoas_antes = antes.exclude(email="").values("email").distinct().count()
    total_antes = antes.count()

    fotos = FotoAluno.objects.filter(periodo.filtro("criado_em"), aluno__demonstrativo=False).aggregate(
        total=Count("id"),
        aprovadas=Count("id", filter=Q(status=FotoAluno.Status.APROVADA)),
        pendentes=Count("id", filter=Q(status=FotoAluno.Status.PENDENTE)),
        recusadas=Count("id", filter=Q(status=FotoAluno.Status.RECUSADA)),
    )
    reais = Aluno.objects.filter(demonstrativo=False)
    sala = reais.filter(Q(consentimento=True) | Q(da_ata=True), status=Aluno.Status.APROVADO)
    geral = reais.aggregate(
        na_sala=Count("id", filter=Q(pk__in=sala.values("pk"))),
        vindos_da_ata=Count("id", filter=Q(da_ata=True)),
        ata_ocultos=Count("id", filter=Q(da_ata=True, status=Aluno.Status.OCULTO)),
        ata_com_checkin=Count("id", filter=Q(da_ata=True, consentimento=True)),
        total_checkins=Count("id", filter=Q(origem=Aluno.Origem.CHECKIN)),
    )
    geral["pessoas"] = checkins().exclude(email="").values("email").distinct().count()

    return {
        "periodo": periodo,
        "checkins": total_checkins,
        "checkins_variacao": _variacao(total_checkins, total_antes),
        "pessoas": pessoas,
        "pessoas_variacao": _variacao(pessoas, pessoas_antes),
        "encontraram_na_ata": no_periodo.filter(da_ata=True).count(),
        "com_redes": no_periodo.filter(redes__isnull=False).distinct().count(),
        "fotos": fotos,
        "serie": _serie(no_periodo, periodo),
        "decadas": _por_decada(no_periodo),
        "pico": _por_hora(no_periodo),
        "ultimos": list(
            no_periodo.annotate(qtd_fotos=Count("fotos")).order_by("-checkin_em", "-id")[:8]
        ),
        "geral": geral,
    }
