/**
 * Diretório de ex-alunos (Sala 06). A busca acontece no servidor, então a Sala 06 precisa de rede:
 * sem servidor, a tela mantém o último resultado (também guardado no aparelho) e avisa.
 *
 * A lista rola: chega perto do fim e vêm mais 12 (uma página do servidor). Para o totem não juntar
 * milhares de cartões, a rolagem vai em blocos de POR_BLOCO pessoas; no fim de um bloco a tela oferece
 * o próximo (e sugere buscar pelo nome, turma ou ano).
 * Enquanto a busca está na tela, o começo do bloco é consultado a cada ~10 s para novos check-ins
 * aparecerem, sem tirar da lista quem já está nela (a tela não pula).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { quiosque } from '../config/quiosque';
import { fonte, parametrosAlunos } from './fonte';
import type { AlunoPerfil, AlunoResumo, FiltroAlunos, PaginaAlunos } from './tipos';

const CHAVE = 'memorial:sala5:ultimo';
const ESPERA_DIGITACAO_MS = 250;
/** Pessoas por bloco de rolagem (múltiplo da página do servidor, 12). */
export const POR_BLOCO = 240;
const POR_PAGINA_PADRAO = 12;

function lerUltimo(): PaginaAlunos | null {
  try {
    return JSON.parse(localStorage.getItem(CHAVE) || 'null') as PaginaAlunos | null;
  } catch {
    return null;
  }
}

/** Filtro da busca: o de sempre, com o bloco de rolagem (1, 2, …) no lugar da página. */
type FiltroBusca = Omit<FiltroAlunos, 'pagina'> & { bloco: number };

export interface EstadoBusca {
  /** Última resposta do servidor (total, anos do diretório). */
  pagina: PaginaAlunos | null;
  /** Pessoas já carregadas neste bloco, na ordem da lista. */
  itens: AlunoResumo[];
  /** Posição (a partir de 0) da primeira pessoa do bloco no resultado inteiro. */
  inicio: number;
  offline: boolean;
  /** A resposta na tela é de outro filtro (ainda chegando, ou sem rede). */
  defasada: boolean;
  carregando: boolean;
  /** Ainda há páginas deste bloco para trazer. */
  temMaisNoBloco: boolean;
  /** Há gente depois deste bloco (oferece o próximo). */
  temProximoBloco: boolean;
  carregarMais: () => void;
}

interface Interno {
  de: string | null;
  pagina: PaginaAlunos | null;
  itens: AlunoResumo[];
  /** Próxima página do servidor a pedir. */
  proxima: number;
  carregando: boolean;
  offline: boolean;
}

/** Junta listas sem repetir ninguém (uma pessoa pode mudar de página entre um pedido e outro). */
function juntar(primeiro: AlunoResumo[], depois: AlunoResumo[]): AlunoResumo[] {
  const vistos = new Set(primeiro.map((a) => a.id));
  return [...primeiro, ...depois.filter((a) => !vistos.has(a.id))];
}

export function useAlunos(filtro: FiltroBusca, ativo: boolean): EstadoBusca {
  const base = { q: filtro.q, ano: filtro.ano, decada: filtro.decada };
  const chave = `${parametrosAlunos({ ...base, pagina: 1 })}#${filtro.bloco}`;
  const [estado, setEstado] = useState<Interno>(() => {
    const ultimo = lerUltimo();
    return { de: null, pagina: ultimo, itens: ultimo?.resultados ?? [], proxima: 2, carregando: false, offline: false };
  });
  const filtroRef = useRef(filtro);
  filtroRef.current = filtro;
  const estadoRef = useRef(estado);
  estadoRef.current = estado;

  const porPagina = estado.pagina?.porPagina || POR_PAGINA_PADRAO;
  const paginasPorBloco = Math.max(1, Math.round(POR_BLOCO / porPagina));
  const primeiraDoBloco = (filtro.bloco - 1) * paginasPorBloco + 1;
  const ultimaDoBloco = filtro.bloco * paginasPorBloco;

  // começo do bloco: na troca de filtro/bloco e, depois, a cada ~10 s (check-ins novos)
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    let t: number;
    const buscar = async () => {
      const f = filtroRef.current;
      try {
        const p = await fonte.alunos({ q: f.q, ano: f.ano, decada: f.decada, pagina: primeiraDoBloco });
        if (!vivo) return;
        setEstado((e) => {
          const mesma = e.de === chave;
          return {
            de: chave,
            pagina: p,
            // atualização: quem chegou entra no topo, e ninguém que já estava na lista some
            itens: mesma ? juntar(p.resultados, e.itens) : p.resultados,
            proxima: mesma ? e.proxima : primeiraDoBloco + 1,
            carregando: mesma ? e.carregando : false,
            offline: false,
          };
        });
        if (f.bloco === 1) {
          try { localStorage.setItem(CHAVE, JSON.stringify(p)); } catch { /* sem espaço */ }
        }
      } catch {
        if (vivo) setEstado((e) => ({ ...e, offline: true }));
      }
      if (vivo) t = window.setTimeout(buscar, quiosque.atualizarBuscaMs);
    };
    // espera a digitação parar antes de perguntar ao servidor
    t = window.setTimeout(buscar, ESPERA_DIGITACAO_MS);
    return () => {
      vivo = false;
      window.clearTimeout(t);
    };
  }, [chave, ativo, primeiraDoBloco]);

  const defasada = estado.de !== chave;
  const totalPaginas = estado.pagina?.paginas ?? 1;
  const temMaisNoBloco = !defasada && estado.proxima <= Math.min(ultimaDoBloco, totalPaginas);
  const temProximoBloco = !defasada && totalPaginas > ultimaDoBloco;

  const carregarMais = useCallback(() => {
    const e = estadoRef.current;
    if (e.carregando || e.de !== chave || e.proxima > Math.min(ultimaDoBloco, e.pagina?.paginas ?? 1)) return;
    const pedida = e.proxima;
    setEstado((x) => ({ ...x, carregando: true }));
    const f = filtroRef.current;
    fonte
      .alunos({ q: f.q, ano: f.ano, decada: f.decada, pagina: pedida })
      .then((p) => setEstado((x) => (x.de !== chave ? x : {
        ...x, pagina: p, itens: juntar(x.itens, p.resultados), proxima: pedida + 1, carregando: false, offline: false,
      })))
      .catch(() => setEstado((x) => ({ ...x, carregando: false, offline: true })));
  }, [chave, ultimaDoBloco]);

  return {
    pagina: estado.pagina,
    itens: estado.itens,
    inicio: (filtro.bloco - 1) * POR_BLOCO,
    offline: estado.offline,
    defasada,
    carregando: estado.carregando,
    temMaisNoBloco,
    temProximoBloco,
    carregarMais,
  };
}

/** Perfil aberto: o perfil, ou o motivo de não ter vindo. */
export interface EstadoAluno {
  perfil: AlunoPerfil | null;
  erro: 'offline' | 'sumiu' | null;
}

export function useAluno(id: number | string | null): EstadoAluno {
  const [estado, setEstado] = useState<EstadoAluno>({ perfil: null, erro: null });
  useEffect(() => {
    if (id === null) return;
    let vivo = true;
    setEstado({ perfil: null, erro: null });
    fonte
      .aluno(id)
      .then((perfil) => vivo && setEstado({ perfil, erro: null }))
      .catch((e: { status?: number }) => vivo && setEstado({ perfil: null, erro: e?.status === 404 ? 'sumiu' : 'offline' }));
    return () => {
      vivo = false;
    };
  }, [id]);
  return estado;
}
