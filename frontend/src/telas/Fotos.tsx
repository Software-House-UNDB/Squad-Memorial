/**
 * Aba Fotos: à esquerda (em cima, no retrato) os períodos de 5 anos, só os que têm foto, calculados pelo ano
 * de cada foto; à direita o período inteiro numa grade de polaroides que rola na vertical (dedo, mouse ou
 * roda). Cabem 4 × 2 na tela deitada e 2 × 4 em pé; as setas avançam uma tela de cada vez.
 *
 * Na aba Informativos (Sala 01) os jornais e revistas em PDF entram na mesma grade, pelo ano, com a capa
 * (CartaoPublicacao); tocar abre o leitor de páginas em vez da foto ampliada.
 *
 * Variante "opera" (aba exclusiva da Sala de Artes): mesma navegação, por década, num cartão claro de galeria
 * com moldura dupla vinho e dourada.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CartaoPublicacao } from '../componentes/CartaoPublicacao';
import { Icone } from '../componentes/Icone';
import { Polaroide } from '../componentes/Polaroide';
import type { Periodo } from '../dados/regras';
import type { Foto, Publicacao } from '../dados/tipos';

/** Item da grade: uma foto ou, na aba Informativos, um jornal (com a capa no lugar da foto). */
export type ItemGaleria = Foto & { publicacao?: Publicacao };

/** Na lista de décadas, curto: "3 fotos", "2 publicações" ou, misturado, "5 itens". */
export function contagemCurta(itens: ItemGaleria[]) {
  const pubs = itens.filter((i) => i.publicacao).length;
  if (pubs && pubs < itens.length) return `${itens.length} itens`;
  return contagem(itens);
}

/** "3 fotos", "2 publicações" ou "2 publicações · 3 fotos". */
export function contagem(itens: ItemGaleria[]) {
  const pubs = itens.filter((i) => i.publicacao).length;
  const fotos = itens.length - pubs;
  const partes = [
    pubs ? `${pubs} ${pubs === 1 ? 'publicação' : 'publicações'}` : '',
    fotos || !pubs ? `${fotos} ${fotos === 1 ? 'foto' : 'fotos'}` : '',
  ];
  return partes.filter(Boolean).join(' · ');
}

interface Props {
  /** Sala 06: os blocos são décadas (o rótulo da lista muda). */
  porDecada?: boolean;
  /** Aba exclusiva Ópera: por década, com o acabamento de galeria. */
  variante?: 'opera';
  /** Nome da aba (rótulo de acessibilidade da grade). Padrão: Fotos. */
  nome?: string;
  /** Texto quando não há nenhuma foto. */
  vazio?: string;
  periodos: Periodo<ItemGaleria>[];
  periodo: Periodo<ItemGaleria> | undefined;
  /** Foto (posição no período) que deve estar à vista: a última ampliada, ao voltar do overlay. */
  fotoAVista: number;
  icone: (f: Foto) => string;
  aoPeriodo: (inicio: number) => void;
  aoAbrir: (indice: number) => void;
}

interface Medidas {
  colunas: number;
  linhas: number;
  /** Altura de uma linha + o espaço entre linhas (px do palco). */
  passo: number;
}

/**
 * Colunas e linhas por tela vêm do CSS (--fotos-colunas / --fotos-linhas), que muda no retrato. Se a grade
 * for baixa demais para elas (palco 3:4), a polaroide não achata: cabem menos linhas e o resto rola.
 */
function medir(grade: HTMLElement): Medidas & { altura: number } {
  const s = getComputedStyle(grade);
  const colunas = Number(s.getPropertyValue('--fotos-colunas')) || 4;
  const desejadas = Number(s.getPropertyValue('--fotos-linhas')) || 2;
  const gap = Number.parseFloat(s.rowGap) || 0;
  const util = grade.clientHeight - (Number.parseFloat(s.paddingTop) || 0) - (Number.parseFloat(s.paddingBottom) || 0);
  const largura = grade.clientWidth - (Number.parseFloat(s.paddingLeft) || 0) - (Number.parseFloat(s.paddingRight) || 0);
  const minima = Math.max(150, ((largura - gap * (colunas - 1)) / colunas) * 0.42);
  let linhas = desejadas;
  while (linhas > 1 && (util - gap * (linhas - 1)) / linhas < minima) linhas--;
  const altura = Math.max(minima, (util - gap * (linhas - 1)) / linhas);
  return { colunas, linhas, passo: altura + gap, altura };
}

export function Fotos({
  periodos, periodo, fotoAVista, icone, aoPeriodo, aoAbrir, porDecada = false, variante, nome = 'Fotos',
  vazio = 'Esta sala ainda não tem fotos.',
}: Props) {
  const opera = variante === 'opera';
  const nomePeriodos = porDecada || opera ? 'Décadas' : 'Períodos de 5 anos';
  const lista = useRef<HTMLDivElement>(null);
  const grade = useRef<HTMLDivElement>(null);
  const [medidas, setMedidas] = useState<Medidas>({ colunas: 4, linhas: 2, passo: 0 });
  const [linhaTopo, setLinhaTopo] = useState(0);

  const total = periodo?.fotos.length ?? 0;

  const temGrade = periodo !== undefined;

  // a altura das linhas acompanha a altura da grade: sempre cabem exatamente `linhas` linhas na tela
  // biome-ignore lint/correctness/useExhaustiveDependencies: a grade só existe quando há período
  useLayoutEffect(() => {
    const g = grade.current;
    if (!g) return;
    const ajustar = () => {
      const m = medir(g);
      g.style.gridAutoRows = `${m.altura}px`;
      setMedidas((a) => (a.colunas === m.colunas && a.linhas === m.linhas && a.passo === m.passo ? a : m));
    };
    ajustar();
    const ro = new ResizeObserver(ajustar);
    ro.observe(g);
    return () => ro.disconnect();
  }, [temGrade]);

  const aoRolar = useCallback(() => {
    const g = grade.current;
    if (!g || !medidas.passo) return;
    setLinhaTopo(Math.max(0, Math.round(g.scrollTop / medidas.passo)));
  }, [medidas.passo]);

  // período novo começa do topo
  // biome-ignore lint/correctness/useExhaustiveDependencies: o período é o gatilho
  useEffect(() => {
    grade.current?.scrollTo({ top: 0, behavior: 'instant' });
    setLinhaTopo(0);
    lista.current?.querySelector<HTMLElement>('.is-ativo')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [periodo?.inicio]);

  // ao voltar da foto ampliada, a última foto vista fica à vista na grade
  useEffect(() => {
    const g = grade.current;
    if (!g || !medidas.passo || fotoAVista <= 0) return;
    const linha = Math.floor(fotoAVista / medidas.colunas);
    const primeira = Math.round(g.scrollTop / medidas.passo);
    if (linha < primeira || linha >= primeira + medidas.linhas) {
      g.scrollTo({ top: Math.max(0, linha - medidas.linhas + 1) * medidas.passo, behavior: 'instant' });
    }
    aoRolar();
  }, [fotoAVista, medidas, aoRolar]);

  if (!periodo) {
    return opera ? (
      <div className="tt-fotos tt-fotos--opera tt-opera-vazia entra">
        <span className="tt-opera__selo">Ópera · Coleção exclusiva</span>
        <p className="serif">As fotos da Ópera estão sendo preparadas.</p>
      </div>
    ) : (
      <p className="tt-vazio entra">{vazio}</p>
    );
  }

  const porTela = medidas.colunas * medidas.linhas;
  const linhasTotal = Math.ceil(total / medidas.colunas);
  const ultimaLinhaTopo = Math.max(0, linhasTotal - medidas.linhas);
  const topo = Math.min(linhaTopo, ultimaLinhaTopo);
  const de = Math.min(total, topo * medidas.colunas + 1);
  const ate = Math.min(total, de - 1 + porTela);

  const passarTela = (d: 1 | -1) => {
    const g = grade.current;
    if (!g || !medidas.passo) return;
    const alvo = Math.min(ultimaLinhaTopo, Math.max(0, topo + d * medidas.linhas));
    g.scrollTo({ top: alvo * medidas.passo, behavior: 'smooth' });
  };

  return (
    <div className={['tt-fotos', opera && 'tt-fotos--opera', 'entra'].filter(Boolean).join(' ')}>
      <nav className="tt-per tt-cartao" aria-label={nomePeriodos}>
        <div className="tt-per__rot">{nomePeriodos.toUpperCase()}</div>
        <div className="tt-per__lista rola" ref={lista}>
          {periodos.map((p) => (
            <button
              key={p.inicio}
              type="button"
              className={p.inicio === periodo.inicio ? 'is-ativo' : undefined}
              aria-current={p.inicio === periodo.inicio}
              onClick={() => aoPeriodo(p.inicio)}
            >
              <span className="num">{p.rotulo}</span>
              <small className="num">{contagemCurta(p.fotos)}</small>
            </button>
          ))}
        </div>
      </nav>

      <section className="tt-galeria" aria-label={`${opera ? 'Ópera' : nome} de ${periodo.rotulo}`}>
        <header className="tt-galeria__cab">
          {opera && <span className="tt-opera__selo">Ópera · Coleção exclusiva</span>}
          <h2 className="serif num">{periodo.rotulo}</h2>
          <span className="tt-galeria__cont num">
            {contagem(periodo.fotos)} · mostrando {de} a {ate}
          </span>
          <span className="tt-galeria__setas">
            <button type="button" className="m-seta" onClick={() => passarTela(-1)} disabled={topo <= 0} aria-label="Fotos anteriores">
              <Icone nome="up" tamanho={22} />
            </button>
            <button
              type="button"
              className="m-seta"
              onClick={() => passarTela(1)}
              disabled={topo >= ultimaLinhaTopo}
              aria-label="Mais fotos"
            >
              <Icone nome="down" tamanho={22} />
            </button>
          </span>
        </header>
        <div className="tt-galeria__grade rola" ref={grade} onScroll={aoRolar}>
          {periodo.fotos.map((f, i) =>
            f.publicacao ? (
              <CartaoPublicacao key={`p${f.publicacao.id}`} publicacao={f.publicacao} posicao={i} aoTocar={() => aoAbrir(i)} />
            ) : (
            <Polaroide
              key={f.id}
              src={f.miniatura}
              alt={f.alt || f.legenda}
              ano={f.ano}
              legenda={f.legenda}
              semente={f.id}
              icone={icone(f)}
              posicao={i}
              aoTocar={() => aoAbrir(i)}
            />
            ),
          )}
        </div>
      </section>
    </div>
  );
}
