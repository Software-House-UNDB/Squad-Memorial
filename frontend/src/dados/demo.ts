/**
 * Modo demonstração (VITE_MODO_DEMO=1, usado no Vercel): o conteúdo de exemplo do protótipo,
 * montado no mesmo formato da API. O check-in grava no próprio navegador (localStorage) e aparece
 * na Sala 06 (Alunos) do mesmo navegador. Nada é enviado.
 *
 * Fonte: exemplo.json, extraído do protótipo "Tour do Memorial · 6 espaços" (fotos, vídeos, períodos,
 * legendas, ex-alunos e, em `R`, a apresentação e as 7 décadas de cada espaço).
 * Atenção: backend/memorial/exemplo/tour.json tem o mesmo conteúdo; mude os dois juntos.
 */
import { ErroHttp } from './erro';
import exemplo from './exemplo.json';
import { type PapelId, textoPapel } from './papeis';
import { chaveTurma, correspondeNomeOuTurma, normalizar } from './regras';
import { SALAS_PADRAO } from './salas';
import type {
  AlunoPerfil, AlunoResumo, ConfigCheckin, ConfigMemorial, DadosCheckin, Decada, FiltroAlunos,
  Fonte, Foto, PaginaAlunos, PaginaColegas, Publicacao, RespostaSala, ResultadoCheckin, Video,
} from './tipos';
import { empacotar, normalizarRede } from './redes';
import { TERMO_PADRAO } from './termo';
import { validarCheckin } from './validacao';

interface Pessoa {
  name: string;
  /** Ex-aluno: ano em que estudou. Visitante: ano de ingresso. */
  year: number;
  turma: string;
  visitante?: boolean;
  papel?: PapelId;
  papelOutro?: string;
  ck: string;
  pic?: boolean;
  social: [string, string][];
  fotos: [string, number, string][];
}

interface ExemploSala {
  aptitle: string;
  apicon: string;
  apcap: string;
  intro: string[];
  /** 7 décadas: título, resumo, três acontecimentos ("1958 · Convite às famílias") e ícone. */
  /** r = ano na linha (ex.: "1958"), p = etiqueta curta (ex.: "Pequeno Polegar"); sem eles valem decn/decr. */
  dec: { t: string; d: string; ev: string[]; icn: string; r?: string; p?: string }[];
}

interface Exemplo {
  R: Record<string, ExemploSala>;
  /** Aba exclusiva Ópera, por sala: [ano, legenda]. */
  opera?: Record<string, [number, string][]>;
  /** Aba Informativos, por sala: [ano, legenda]. */
  informativos?: Record<string, [number, string][]>;
  /** Jornais em PDF da aba Informativos, por sala: [ano, título, páginas, ...páginas deitadas]. */
  publicacoes?: Record<string, [number, string, number, ...number[]][]>;
  /** "Anos 60", "Anos 70"… e "1958 a 1969", "1970 a 1979"… */
  decn: string[];
  decr: string[];
  fotos: Record<string, { act: number; items: [string, number, string][] }>;
  vids: Record<string, [[string, string, string, string], [string, string, string, string][]]>;
  periods: [string, number][];
  captions: Record<string, string[]>;
  people: Pessoa[];
}

const DADOS = exemplo as unknown as Exemplo;
const ANO_INICIAL = 1958;
const POR_PAGINA = 12;
const HORAS_NOVO = 24;
const CHAVE_CHECKINS = 'memorial:demo:checkins';
/** O código de confirmação do modo demonstração (não há e-mail de verdade). */
export const CODIGO_DEMO = '123456';
const REFERENCIA = Date.UTC(2026, 9, 27); // data do protótipo: os check-ins de exemplo mantêm a distância de "hoje"
const VIDEO_EXEMPLO = `${import.meta.env.BASE_URL}demo/exemplo.webm`;

const TERMO_DEMO = TERMO_PADRAO;

const anoAtual = () => new Date().getFullYear();

const CONFIG: ConfigMemorial = {
  nome: 'Memorial Dom Bosco Maria Izabel Rodrigues',
  anoInicial: ANO_INICIAL,
  segundosInatividade: 90,
  segundosContagem: 15,
  segundosLightbox: 45,
  segundosAtualizacao: 300,
  videosComSom: true,
  urlCheckin: '',
  checkinPorEmail: false,
};

/** Mesma regra do protótipo (photosFor) e do backend (carregar_exemplo.fotos_do_periodo). */
function fotosDoPeriodo(sala: string, indice: number, inicio: number, fim: number): [number, string][] {
  const [, quantidade] = DADOS.periods[indice] ?? ['', 0];
  const legendas = DADOS.captions[sala];
  const geradas: [number, string][] = Array.from({ length: quantidade }, (_, j) => [
    Math.min(inicio + (j % 5), fim),
    legendas[(j + indice * 3) % legendas.length],
  ]);
  geradas.sort((a, b) => a[0] - b[0]);
  const especial = DADOS.fotos[sala];
  if (indice === especial.act) {
    const proprias = especial.items.map(([, ano, legenda]) => [ano, legenda] as [number, string]);
    return [...proprias, ...geradas.slice(proprias.length).map(([, legenda]) => [fim, legenda] as [number, string])];
  }
  return geradas;
}

function montarSala(numero: number): RespostaSala {
  const sala = SALAS_PADRAO.find((s) => s.numero === numero) ?? SALAS_PADRAO[0];
  const chave = String(numero);
  const r = DADOS.R[chave];
  const decadas: Decada[] = r
    ? r.dec.map((d, i) => ({
        id: numero * 100 + i,
        rotulo: d.r ?? DADOS.decn[i],
        periodo: d.p ?? DADOS.decr[i],
        titulo: d.t,
        resumo: d.d,
        icone: d.icn,
        foto: null,
        acontecimentos: d.ev.map((e) => {
          const [ano, ...texto] = e.split(' · ');
          return { ano: Number(ano), texto: texto.join(' · ') };
        }),
      }))
    : [];
  const fotos: Foto[] = [];
  if (DADOS.captions[chave]) {
    const fim = anoAtual();
    for (let i = 0, inicio = ANO_INICIAL; inicio <= fim; i++, inicio += 5) {
      for (const [ano, legenda] of fotosDoPeriodo(chave, i, inicio, Math.min(inicio + 4, fim))) {
        fotos.push({
          id: numero * 10_000 + fotos.length, ano, legenda, alt: legenda, credito: '',
          src: null, miniatura: null, largura: null, altura: null,
        });
      }
    }
  }
  // Sala 06: as fotos que ex-alunos e visitantes enviaram no check-in entram junto (como em views.sala).
  if (sala.tipo === 'fechamento') {
    for (const a of pessoasExemplo()) {
      for (const f of a.fotos) {
        const quem = a.visitante ? a.papel || 'Visitante' : a.turma ? `Turma ${a.turma}` : '';
        fotos.push({
          id: -(fotos.length + 1), ano: f.ano ?? a.ano, legenda: f.legenda || `Lembrança de ${a.nome}`,
          alt: f.legenda || `Foto enviada por ${a.nome}`, credito: `Enviada por ${a.nome} (${[a.ano, quem].filter(Boolean).join(' · ')})`,
          src: null, miniatura: null, largura: null, altura: null,
        });
      }
    }
  }
  const vids = DADOS.vids[chave];
  const videos: Video[] = vids
    ? [vids[0], ...vids[1]].map(([tipo, , titulo, descricao], i) => ({
        id: numero * 100 + i, titulo, descricao, tipo, src: VIDEO_EXEMPLO, capa: null,
        duracao: 12, destaque: i === 0, legenda: null,
      }))
    : [];
  const apresentacao = r
    ? { titulo: r.aptitle, texto: r.intro, foto: null, legenda: r.apcap, icone: r.apicon }
    : null;
  // abas próprias (Informativos na Sala 01, Ópera na de Artes), como em carregar_exemplo
  const album = (lista: [number, string][] | undefined, ligada: boolean | undefined, base: number): Foto[] =>
    (ligada ? (lista ?? []) : []).map(([ano, legenda], i) => ({
      id: numero * 10_000 + base + i, ano, legenda, alt: legenda, credito: '',
      src: null, miniatura: null, largura: null, altura: null,
    }));
  const informativos = album(DADOS.informativos?.[chave], sala.abaInformativos, 8_000);
  const opera = album(DADOS.opera?.[chave], sala.abaOpera, 9_000);
  // sem servidor não há imagem das páginas: o leitor mostra a moldura provisória de cada uma
  const publicacoes: Publicacao[] = sala.abaInformativos
    ? (DADOS.publicacoes?.[chave] ?? []).map(([ano, titulo, total, ...deitadas], i) => ({
        id: 7_000 + i, ano, titulo, descricao: 'Conteúdo de exemplo', capa: null,
        paginas: Array.from({ length: total }, (_, k) => ({
          numero: k + 1, src: null, miniatura: null,
          ...(deitadas.includes(k + 1) ? { largura: 1414, altura: 1000 } : { largura: 1000, altura: 1414 }),
        })),
      }))
    : [];
  return {
    versao: 'demo', config: CONFIG, sala, demonstrativo: true, fotos, informativos, publicacoes, opera, videos, apresentacao, decadas,
  };
}

// ---------------------------------------------------------------- ex-alunos

interface AlunoDemo extends AlunoResumo {
  instagram: string;
  facebook: string;
  fotos: AlunoPerfil['fotos'];
  email?: string;
}

const turmaChave = chaveTurma;

function pessoasExemplo(): AlunoDemo[] {
  const agora = Date.now();
  return DADOS.people.map((p, i) => {
    const [d, m, a] = p.ck.split('/').map(Number);
    const dias = Math.max(1, Math.round((REFERENCIA - Date.UTC(a, m - 1, d)) / 86_400_000));
    const redes = Object.fromEntries(p.social.map(([rede, url]) => [rede, url.split('/').slice(1).join('/')]));
    return {
      id: `p${i}`, nome: p.name, ano: p.year, turma: p.turma, foto: null,
      visitante: !!p.visitante, papel: p.visitante ? textoPapel(p.papel ?? '', p.papelOutro ?? '') : '',
      checkinEm: new Date(agora - dias * 86_400_000 - i * 3_600_000).toISOString(), novo: false,
      instagram: redes.insta ?? '', facebook: redes.fb ?? '',
      fotos: p.fotos.map(([, ano, legenda], j) => ({ id: `p${i}f${j}`, src: null, miniatura: null, legenda, ano })),
    };
  });
}

function checkinsLocais(): AlunoDemo[] {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_CHECKINS) || '[]') as AlunoDemo[];
  } catch {
    return [];
  }
}

function diretorio(): AlunoDemo[] {
  const limite = Date.now() - HORAS_NOVO * 3_600_000;
  return [...checkinsLocais(), ...pessoasExemplo()].map((a) => ({ ...a, novo: Date.parse(a.checkinEm) >= limite }));
}

function ordenar(lista: AlunoDemo[]): AlunoDemo[] {
  return [...lista].sort((a, b) =>
    Number(b.novo) - Number(a.novo)
    || (a.novo && b.novo ? Date.parse(b.checkinEm) - Date.parse(a.checkinEm) : 0)
    || normalizar(a.nome).localeCompare(normalizar(b.nome)));
}

const COLEGAS_POR_PAGINA = 24;
/** Como no servidor: sem turma (visitante, ou ex-aluno que não informou) não há "colegas de turma". */
const colegasDe = (todos: AlunoDemo[], a: AlunoDemo) =>
  a.turma
    ? ordenar(todos.filter((x) => x.id !== a.id && x.ano === a.ano && turmaChave(x.turma) === turmaChave(a.turma)))
    : [];

const resumo = ({ id, nome, ano, turma, foto, checkinEm, novo, visitante, papel }: AlunoDemo): AlunoResumo =>
  ({ id, nome, ano, turma, foto, checkinEm, novo, visitante: !!visitante, papel: papel ?? '' });

export const fonteDemo: Fonte = {
  sala: async (n) => montarSala(n),
  versao: async () => 'demo',

  async alunos(f: FiltroAlunos): Promise<PaginaAlunos> {
    const todos = diretorio();
    const filtrados = ordenar(todos.filter((a) =>
      correspondeNomeOuTurma(a.nome, a.turma, f.q)
      && (!f.ano || a.ano === f.ano)
      && (!f.decada || (a.ano >= f.decada[0] && a.ano <= f.decada[1]))));
    const paginas = Math.max(1, Math.ceil(filtrados.length / POR_PAGINA));
    const pagina = Math.min(Math.max(1, f.pagina), paginas);
    return {
      total: filtrados.length, pagina, paginas, porPagina: POR_PAGINA,
      anos: [...new Set(todos.map((a) => a.ano))].sort((a, b) => a - b),
      resultados: filtrados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map(resumo),
    };
  },

  async aluno(id): Promise<AlunoPerfil> {
    const todos = diretorio();
    const a = todos.find((x) => String(x.id) === String(id));
    if (!a) throw new ErroHttp(404);
    const colegas = colegasDe(todos, a);
    return {
      ...resumo(a),
      recente: Date.parse(a.checkinEm) >= Date.now() - 2 * 3_600_000,
      instagram: a.instagram, facebook: a.facebook, fotos: a.fotos,
      colegas: colegas.slice(0, 4).map(resumo),
      totalColegas: colegas.length,
    };
  },

  async colegas(id, pagina): Promise<PaginaColegas> {
    const todos = diretorio();
    const a = todos.find((x) => String(x.id) === String(id));
    if (!a) throw new ErroHttp(404);
    const colegas = colegasDe(todos, a);
    const paginas = Math.max(1, Math.ceil(colegas.length / COLEGAS_POR_PAGINA));
    const p = Math.min(Math.max(1, pagina), paginas);
    return {
      total: colegas.length, pagina: p, paginas, porPagina: COLEGAS_POR_PAGINA,
      resultados: colegas.slice((p - 1) * COLEGAS_POR_PAGINA, p * COLEGAS_POR_PAGINA).map(resumo),
    };
  },

  configCheckin: async (): Promise<ConfigCheckin> => ({
    anoInicial: ANO_INICIAL, anoAtual: anoAtual(), termoTexto: TERMO_DEMO, termoVersao: '1.0', emailContato: '',
    confirmacaoEmail: false, // como o padrão do servidor (check-in direto)
  }),

  checkinDireto: async (d: DadosCheckin) => gravarLocal(d),

  // Sem servidor, não há e-mail: o código é sempre CODIGO_DEMO, e a tela de confirmação o mostra.
  async pedirCodigo(d: DadosCheckin) {
    const erros = validarCheckin(d, ANO_INICIAL, anoAtual());
    if (Object.keys(erros).length) return { ok: false as const, erros };
    return { ok: true as const };
  },

  async checkin(d: DadosCheckin, codigo: string) {
    const erros = validarCheckin(d, ANO_INICIAL, anoAtual());
    if (Object.keys(erros).length) return { ok: false as const, erros };
    if (d.site.trim()) return { ok: true as const };
    if (codigo.replace(/\D/g, '') !== CODIGO_DEMO) {
      return { ok: false as const, erros: { codigo: 'Código incorreto. Confira o e-mail e tente de novo.' } };
    }
    return gravarLocal(d);
  },
};

/** Grava o check-in neste navegador, com as mesmas regras do servidor. */
function gravarLocal(d: DadosCheckin): ResultadoCheckin {
  const erros = validarCheckin(d, ANO_INICIAL, anoAtual());
  if (Object.keys(erros).length) return { ok: false, erros };
  if (d.site.trim()) return { ok: true };
  const email = d.email.trim().toLowerCase();
  // sem ano: como no servidor, fica fora da Sala 06 (aqui, simplesmente não entra no diretório)
  if (!d.ano) return { ok: true };
  const ano = Number(d.ano);
  // Mesma regra do servidor: um check-in por e-mail e ano, até 3 por e-mail.
  const doEmail = checkinsLocais().filter((a) => a.email === email);
  if (doEmail.some((a) => a.ano === ano)) {
    return { ok: false, erros: { geral: 'Este e-mail já tem check-in para este ano no Memorial. Para alterar seus dados, fale com a equipe na recepção.' } };
  }
  if (doEmail.length >= 3) {
    return { ok: false, erros: { geral: 'Este e-mail já chegou ao limite de check-ins no Memorial. Para alterar seus dados, fale com a equipe na recepção.' } };
  }
  const lista = checkinsLocais();
  // Mesmo empacotamento do envio ao servidor: a rede vai nos campos de sempre.
  const { rede, usuario } = normalizarRede(d.rede, d.usuario);
  lista.unshift({
    id: `n${Date.now()}`, nome: d.nome.trim().replace(/\s+/g, ' '), ano, foto: null,
    turma: d.visitante ? '' : d.turma.replace(/\s+/g, ' ').trim(),
    visitante: d.visitante, papel: d.visitante ? textoPapel(d.papel, d.papelOutro) : '',
    checkinEm: new Date().toISOString(), novo: true, email,
    ...empacotar(rede, usuario),
    fotos: [], // fotos só aparecem depois da aprovação da equipe
  });
  localStorage.setItem(CHAVE_CHECKINS, JSON.stringify(lista.slice(0, 50)));
  return { ok: true };
}
