/**
 * Regras puras, usadas pelas telas e pelo conjunto de demonstração (o backend aplica as mesmas):
 * busca sem acento, realce do trecho encontrado, blocos de 10 anos das fotos e chips de década.
 */
import type { Apresentacao, Foto, RespostaSala } from './tipos';

const MARCAS = /\p{Mn}/gu; // acentos soltos depois do normalize('NFD'), como o backend (categoria Mn)

/** Minúsculo, sem acento e com espaços simples. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(MARCAS, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

const palavras = (q: string) => normalizar(q).split(' ').filter(Boolean);

/** "3º A", "3o a" e "3ª A" viram "3a": compara turmas escritas de jeitos diferentes (igual ao servidor). */
export function chaveTurma(turma: string): string {
  return normalizar(turma).replace(/[º°ª]/g, ' ').replace(/(\d)[oa]\s+(?=\S)/g, '$1 ').replace(/[^0-9a-z]/g, '');
}

/**
 * A busca também acha a turma quando o texto tem número ("301", "8 série") ou começa por "turma"
 * ("turma mmav"; aí só a turma conta). Devolve a chave a comparar com o começo da turma, ou null.
 */
export function buscaDeTurma(q: string): { chave: string; so: boolean } | null {
  const texto = normalizar(q);
  const so = /^turma\b/.test(texto);
  const chave = chaveTurma(texto.replace(/^turma\b/, ''));
  return chave && (so || /\d/.test(chave)) ? { chave, so } : null;
}

/** Nome com todas as palavras, ou turma que começa pelo que foi digitado (regra do servidor). */
export function correspondeNomeOuTurma(nome: string, turma: string, q: string): boolean {
  const t = buscaDeTurma(q);
  const naTurma = !!t && chaveTurma(turma).startsWith(t.chave);
  return t?.so ? naTurma : naTurma || corresponde(nome, q);
}

/** Cada palavra digitada precisa estar contida no nome ("joao sil" → João Pedro da Silva Sales). */
export function corresponde(nome: string, q: string): boolean {
  const n = normalizar(nome);
  return palavras(q).every((p) => n.includes(p));
}

/**
 * Divide um parágrafo em trechos, separando o que vem entre **asteriscos duplos** (destaque do
 * texto de apresentação). Marcação sem par ou vazia vira texto comum, então um "**" solto nunca
 * some com o resto do parágrafo nem aparece quebrado na tela.
 */
export function separarDestaques(texto: string): { texto: string; destaque: boolean }[] {
  const saida: { texto: string; destaque: boolean }[] = [];
  const re = /\*\*([^*]+?)\*\*/g;
  let fim = 0;
  for (let m = re.exec(texto); m; m = re.exec(texto)) {
    if (m.index > fim) saida.push({ texto: texto.slice(fim, m.index), destaque: false });
    saida.push({ texto: m[1], destaque: true });
    fim = m.index + m[0].length;
  }
  if (fim < texto.length || !saida.length) saida.push({ texto: texto.slice(fim), destaque: false });
  return saida;
}

/**
 * Divide o nome em trechos, marcando o que corresponde à busca. Compara caractere a caractere já
 * normalizado, então "João" com a busca "joao" realça o nome inteiro, acento incluído.
 */
export function trechos(nome: string, q: string): { texto: string; marcado: boolean }[] {
  const ps = palavras(q);
  if (!ps.length) return [{ texto: nome, marcado: false }];
  const chars = [...nome];
  const norm = chars.map((c) => c.normalize('NFD').replace(MARCAS, '').toLowerCase());
  // índice no texto normalizado → índice do caractere original
  let plano = '';
  const origem: number[] = [];
  norm.forEach((c, i) => {
    for (const _ of c) origem.push(i);
    plano += c;
  });
  const marcado = new Array<boolean>(chars.length).fill(false);
  for (const p of ps) {
    let i = plano.indexOf(p);
    while (i >= 0) {
      for (let k = i; k < i + p.length; k++) marcado[origem[k]] = true;
      i = plano.indexOf(p, i + 1);
    }
  }
  const saida: { texto: string; marcado: boolean }[] = [];
  chars.forEach((c, i) => {
    const ultimo = saida[saida.length - 1];
    if (ultimo && ultimo.marcado === marcado[i]) ultimo.texto += c;
    else saida.push({ texto: c, marcado: marcado[i] });
  });
  return saida;
}

export function iniciais(nome: string): string {
  const ps = nome.split(/\s+/).filter((p) => p.length > 2);
  const primeira = (ps[0] ?? nome)[0] ?? '';
  const ultima = ps.length > 1 ? ps[ps.length - 1][0] : '';
  return (primeira + ultima).toUpperCase();
}

/** "Maria Clara Souza" → "Maria Souza" (pílulas de colegas). */
export function nomeCurto(nome: string): string {
  const ps = nome.split(/\s+/).filter(Boolean);
  return ps.length > 1 ? `${ps[0]} ${ps[ps.length - 1]}` : nome;
}

// ---------------------------------------------------------------- períodos de fotos

export interface Periodo<T extends { id: number; ano: number } = Foto> {
  inicio: number;
  fim: number;
  rotulo: string;
  /** Os itens do período (fotos; na aba Informativos, também os jornais), por ano. */
  fotos: T[];
}

/** Tamanho dos blocos da aba Fotos: os mesmos do acervo da escola (Bloco 1 = 1958–1967, Bloco 2 = 1968–1977…). */
const ANOS_POR_BLOCO = 10;

/**
 * Agrupa as fotos em blocos de 10 anos a partir do ano inicial (1958 – 1967, 1968 – 1977, …),
 * com o último bloco terminando no ano atual. Só voltam os blocos que têm foto.
 * Com `porDecada` (Sala 06), os blocos são as mesmas décadas dos chips da busca (1958 – 1969, 1970 – 1979, …).
 */
export function periodosDasFotos<T extends { id: number; ano: number } = Foto>(
  fotos: T[],
  anoInicial: number,
  anoAtual: number,
  porDecada = false,
): Periodo<T>[] {
  const faixas = porDecada ? decadas(anoInicial, anoAtual) : null;
  const faixaDe = (ano: number): [number, number] => {
    if (faixas?.length) {
      return faixas.find(([, fim]) => ano <= fim) ?? faixas[faixas.length - 1];
    }
    const inicio = anoInicial + Math.floor((ano - anoInicial) / ANOS_POR_BLOCO) * ANOS_POR_BLOCO;
    const fim = inicio + ANOS_POR_BLOCO - 1;
    return [inicio, fim > anoAtual && inicio <= anoAtual ? anoAtual : fim];
  };
  const blocos = new Map<number, { fim: number; fotos: T[] }>();
  for (const f of fotos) {
    const [inicio, fim] = faixaDe(f.ano);
    const bloco = blocos.get(inicio);
    if (bloco) bloco.fotos.push(f);
    else blocos.set(inicio, { fim, fotos: [f] });
  }
  return [...blocos.entries()]
    .sort(([a], [b]) => a - b)
    .map(([inicio, { fim, fotos: lista }]) => ({
      inicio,
      fim,
      rotulo: fim === inicio ? String(inicio) : `${inicio} – ${fim}`,
      fotos: [...lista].sort((a, b) => a.ano - b.ano || a.id - b.id),
    }));
}

// ---------------------------------------------------------------- décadas (busca da Sala 06)

/**
 * Chips de década: 1958–1969, 1970–1979 … 2020–2026. Se a primeira década tiver menos de 5 anos
 * (1958 e 1959), ela se junta à seguinte.
 */
export function decadas(anoInicial: number, anoAtual: number): [number, number][] {
  const lista: [number, number][] = [];
  let inicio = anoInicial;
  let fim = inicio - (inicio % 10) + 9;
  if (fim - inicio + 1 < 5) fim += 10;
  while (inicio <= anoAtual) {
    lista.push([inicio, Math.min(fim, anoAtual)]);
    inicio = fim + 1;
    fim = inicio + 9;
  }
  return lista;
}

export const rotuloDecada = ([a, b]: [number, number]) => `${a}–${b}`;

// ---------------------------------------------------------------- conteúdo do tour (6 espaços)

/** Texto de abertura da sala; sem ele (API antiga), usa o título e o subtítulo da sala. */
export function apresentacaoDaSala(dados: Pick<RespostaSala, 'apresentacao' | 'sala'>): Apresentacao {
  if (dados.apresentacao) return dados.apresentacao;
  return {
    titulo: dados.sala.titulo,
    texto: dados.sala.subtitulo ? [dados.sala.subtitulo] : [],
    foto: null,
    legenda: '',
    icone: 'image',
  };
}

// ---------------------------------------------------------------- formatos

export function duracao(segundos: number | null | undefined): string {
  const s = Math.max(0, Math.floor(segundos || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function dataCurta(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
