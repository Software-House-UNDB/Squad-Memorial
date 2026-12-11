/**
 * Leitor de jornal ou revista (aba Informativos): as páginas do PDF, já em imagem, em tela cheia.
 *
 * Deitado, as páginas em pé aparecem aos pares como uma revista aberta (a capa sozinha); em pé, uma por vez.
 * Arrastar para o lado vira a página; dois toques (ou o +) ampliam até 4×, e com a página ampliada o dedo
 * passeia por ela; pinça também amplia. As miniaturas embaixo levam direto a uma página.
 * O leitor não fecha sozinho: a inatividade geral do totem (aviso "Ainda está aí?") cuida disso.
 */
import { type PointerEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PaginaPublicacao, Publicacao } from '../dados/tipos';
import { useOrientacao } from '../quiosque/Palco';
import { direcaoDoArraste } from '../quiosque/arrastar';
import { Icone } from './Icone';
import { Imagem } from './Imagem';

const ESCALA_MAX = 4;
const ESCALA_TOQUE_DUPLO = 2.5;
/** Proporção de uma folha A4 em pé, para páginas sem medida (conteúdo de exemplo). */
const PROPORCAO_PADRAO = 1 / Math.SQRT2;

const proporcao = (p: PaginaPublicacao) => (p.largura && p.altura ? p.largura / p.altura : PROPORCAO_PADRAO);

/**
 * As "vistas" do leitor: o que aparece de cada vez. Com `duplas`, a capa fica sozinha e as páginas em pé
 * seguintes vão aos pares (2–3, 4–5…); uma página deitada (página dupla escaneada) fica sozinha.
 */
export function vistasDoLeitor(paginas: PaginaPublicacao[], duplas: boolean): number[][] {
  if (!duplas) return paginas.map((_, i) => [i]);
  const emPe = (i: number) => proporcao(paginas[i]) <= 1;
  const vistas: number[][] = paginas.length ? [[0]] : [];
  let i = 1;
  while (i < paginas.length) {
    if (emPe(i) && i + 1 < paginas.length && emPe(i + 1)) {
      vistas.push([i, i + 1]);
      i += 2;
    } else {
      vistas.push([i]);
      i += 1;
    }
  }
  return vistas;
}

interface Zoom {
  e: number;
  x: number;
  y: number;
}
const SEM_ZOOM: Zoom = { e: 1, x: 0, y: 0 };

type Gesto =
  | { tipo: 'um'; id: number; x0: number; y0: number; z0: Zoom; t: number }
  | { tipo: 'pinca'; d0: number; m0: { x: number; y: number }; z0: Zoom };

interface Props {
  publicacao: Publicacao;
  /** Página aberta (posição, a partir de 0); a vista é a que a contém. */
  pagina: number;
  aoMudar: (pagina: number) => void;
  aoFechar: () => void;
}

export function OverlayLeitor({ publicacao: pub, pagina, aoMudar, aoFechar }: Props) {
  const duplas = useOrientacao() === 'paisagem';
  const vistas = useMemo(() => vistasDoLeitor(pub.paginas, duplas), [pub.paginas, duplas]);
  const iv = Math.max(0, vistas.findIndex((v) => v.includes(pagina)));
  const vista = vistas[iv] ?? [];
  const n = pub.paginas.length;

  const area = useRef<HTMLDivElement>(null);
  const tiras = useRef<HTMLDivElement>(null);
  const [tamanho, setTamanho] = useState({ w: 0, h: 0 });
  // o zoom vale só para a vista em que foi feito: virar a página já mostra a seguinte inteira, sem piscar
  const [zoomDaVista, setZoomDaVista] = useState<{ chave: string; z: Zoom }>({ chave: '', z: SEM_ZOOM });
  const chave = `${duplas}-${iv}`;
  const zoom = zoomDaVista.chave === chave ? zoomDaVista.z : SEM_ZOOM;
  const setZoom = useCallback((z: Zoom) => setZoomDaVista({ chave, z }), [chave]);
  const [arrastando, setArrastando] = useState(false);
  const ponteiros = useRef(new Map<number, { x: number; y: number }>());
  const gesto = useRef<Gesto | null>(null);
  const ultimoToque = useRef<{ t: number; x: number; y: number } | null>(null);

  // o tamanho da área (px do palco) define o tamanho das páginas: a vista inteira cabe sem cortar
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const medir = () => setTamanho({ w: el.clientWidth, h: el.clientHeight });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const proporcoes = vista.map((i) => proporcao(pub.paginas[i]));
  const soma = proporcoes.reduce((a, b) => a + b, 0) || PROPORCAO_PADRAO;
  const altura = Math.max(0, Math.min(tamanho.h, tamanho.w / soma));
  const larguraVista = altura * soma;

  /** Mantém a página ampliada cobrindo a área: não deixa arrastar para além da borda. */
  const limitar = useCallback(
    (z: Zoom): Zoom => {
      const e = Math.min(ESCALA_MAX, Math.max(1, z.e));
      if (e === 1) return SEM_ZOOM;
      const mx = Math.max(0, (larguraVista * e - tamanho.w) / 2);
      const my = Math.max(0, (altura * e - tamanho.h) / 2);
      return { e, x: Math.min(mx, Math.max(-mx, z.x)), y: Math.min(my, Math.max(-my, z.y)) };
    },
    [larguraVista, altura, tamanho],
  );

  // a miniatura da vista aberta fica à vista na tira
  // biome-ignore lint/correctness/useExhaustiveDependencies: a vista é o gatilho
  useEffect(() => {
    tiras.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [iv, duplas]);

  // as páginas vizinhas já vão sendo baixadas: virar a página não espera a rede
  useEffect(() => {
    for (const v of [vistas[iv - 1], vistas[iv + 1]]) {
      for (const i of v ?? []) {
        const src = pub.paginas[i]?.src;
        if (src) new Image().src = src;
      }
    }
  }, [vistas, iv, pub.paginas]);

  const ir = (passo: 1 | -1) => {
    const alvo = vistas[iv + passo];
    if (alvo) aoMudar(alvo[0]);
  };

  /** Amplia (ou volta) mantendo o ponto `p` (px do palco, a partir do centro da área) no lugar. */
  const zoomEm = (e: number, p = { x: 0, y: 0 }, z = zoom) => {
    const f = e / z.e;
    setZoom(limitar({ e, x: p.x - (p.x - z.x) * f, y: p.y - (p.y - z.y) * f }));
  };

  // coordenadas do ponteiro em px do palco, a partir do centro da área (o palco é escalado: Palco.tsx)
  const local = (x: number, y: number) => {
    const el = area.current;
    if (!el) return { x: 0, y: 0 };
    const r = el.getBoundingClientRect();
    const k = r.width / el.offsetWidth || 1;
    return { x: (x - r.left) / k - el.offsetWidth / 2, y: (y - r.top) / k - el.offsetHeight / 2 };
  };

  const pinca = () => {
    const [a, b] = [...ponteiros.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), m: local((a.x + b.x) / 2, (a.y + b.y) / 2) };
  };

  const aoDescer = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // o dedo já fica preso ao elemento em que tocou; o mouse (moldura de toque USB) precisa da captura
    if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId);
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setArrastando(true);
    if (ponteiros.current.size === 2) {
      const { d, m } = pinca();
      gesto.current = { tipo: 'pinca', d0: d || 1, m0: m, z0: zoom };
    } else if (ponteiros.current.size === 1) {
      gesto.current = { tipo: 'um', id: e.pointerId, x0: e.clientX, y0: e.clientY, z0: zoom, t: performance.now() };
    }
  };

  const aoMover = (e: PointerEvent) => {
    if (!ponteiros.current.has(e.pointerId)) return;
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesto.current;
    if (g?.tipo === 'pinca' && ponteiros.current.size >= 2) {
      const { d, m } = pinca();
      const ne = Math.min(ESCALA_MAX, Math.max(1, (g.z0.e * d) / g.d0));
      const f = ne / g.z0.e;
      setZoom(limitar({ e: ne, x: g.m0.x - (g.m0.x - g.z0.x) * f + (m.x - g.m0.x), y: g.m0.y - (g.m0.y - g.z0.y) * f + (m.y - g.m0.y) }));
    } else if (g?.tipo === 'um' && g.id === e.pointerId && g.z0.e > 1) {
      const a = local(g.x0, g.y0);
      const b = local(e.clientX, e.clientY);
      setZoom(limitar({ e: g.z0.e, x: g.z0.x + b.x - a.x, y: g.z0.y + b.y - a.y }));
    }
  };

  const aoSubir = (e: PointerEvent) => {
    if (!ponteiros.current.delete(e.pointerId)) return;
    const g = gesto.current;
    if (ponteiros.current.size === 0) {
      gesto.current = null;
      setArrastando(false);
    } else if (g?.tipo === 'pinca') {
      // tirou um dos dedos da pinça: o que ficou continua passeando pela página
      const [id, p] = [...ponteiros.current.entries()][0];
      gesto.current = { tipo: 'um', id, x0: p.x, y0: p.y, z0: zoom, t: 0 };
      return;
    }
    if (g?.tipo !== 'um' || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    const dy = e.clientY - g.y0;
    if (g.z0.e === 1) {
      const d = direcaoDoArraste(dx, dy);
      if (d) {
        ir(d);
        return;
      }
    }
    // toque curto e parado: dois seguidos ampliam (ou voltam) naquele ponto
    if (Math.hypot(dx, dy) < 12 && performance.now() - g.t < 350) {
      const agora = { t: performance.now(), x: e.clientX, y: e.clientY };
      const ant = ultimoToque.current;
      if (ant && agora.t - ant.t < 400 && Math.hypot(agora.x - ant.x, agora.y - ant.y) < 40) {
        ultimoToque.current = null;
        if (zoom.e > 1) setZoom(SEM_ZOOM);
        else zoomEm(ESCALA_TOQUE_DUPLO, local(e.clientX, e.clientY), SEM_ZOOM);
      } else {
        ultimoToque.current = agora;
      }
    }
  };

  const aoCancelar = (e: PointerEvent) => {
    ponteiros.current.delete(e.pointerId);
    if (ponteiros.current.size === 0) {
      gesto.current = null;
      setArrastando(false);
    }
  };

  const numeros = vista.map((i) => pub.paginas[i]?.numero ?? i + 1);
  const rotuloPaginas =
    numeros.length > 1 ? `PÁGINAS ${numeros[0]}–${numeros[numeros.length - 1]} DE ${n}` : `PÁGINA ${numeros[0] ?? 1} DE ${n}`;

  return (
    <div className="m-ov m-leitor" role="dialog" aria-modal="true" aria-label={`${pub.titulo}, ${rotuloPaginas.toLowerCase()}`}>
      <header className="m-leitor__cab">
        <small className="num">{pub.ano} · INFORMATIVO</small>
        <h2 className="serif">{pub.titulo}</h2>
      </header>
      <button type="button" className="m-ov__fechar" onClick={aoFechar}>
        <Icone nome="x" tamanho={20} /> Fechar
      </button>

      <div className="m-leitor__palco">
        <div
          className="m-leitor__gestos"
          ref={area}
          onPointerDown={aoDescer}
          onPointerMove={aoMover}
          onPointerUp={aoSubir}
          onPointerCancel={aoCancelar}
          onLostPointerCapture={aoCancelar}
          data-zoom={zoom.e > 1 ? 'sim' : undefined}
        >
          <div
            className={['m-leitor__folhas', arrastando && 'is-arrastando', vista.length > 1 && 'is-dupla'].filter(Boolean).join(' ')}
            style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.e})` }}
          >
            {vista.map((i, k) => {
              const p = pub.paginas[i];
              return (
                <div
                  key={`${iv}-${i}`}
                  className="m-leitor__folha"
                  style={{ width: altura * proporcoes[k], height: altura }}
                  data-pagina={p?.numero ?? i + 1}
                >
                  <Imagem src={p?.src ?? null} alt={`Página ${p?.numero ?? i + 1}`} semente={pub.id + i} icone="book" tamanhoIcone={72} prioridade />
                </div>
              );
            })}
          </div>
        </div>
        <button type="button" className="m-ov__nav m-ov__nav--ant" onClick={() => ir(-1)} disabled={iv <= 0} aria-label="Página anterior">
          <Icone nome="left" tamanho={26} />
        </button>
        <button
          type="button"
          className="m-ov__nav m-ov__nav--prox"
          onClick={() => ir(1)}
          disabled={iv >= vistas.length - 1}
          aria-label="Próxima página"
        >
          <Icone nome="right" tamanho={26} />
        </button>
      </div>

      <footer className="m-leitor__rodape">
        <div className="m-leitor__zoom">
          <button type="button" className="m-ov__btn" onClick={() => zoomEm(Math.max(1, zoom.e - 1))} disabled={zoom.e <= 1} aria-label="Reduzir">
            <Icone nome="zoomout" tamanho={22} />
          </button>
          <span className="num" aria-live="polite">{Math.round(zoom.e * 100)}%</span>
          <button
            type="button"
            className="m-ov__btn"
            onClick={() => zoomEm(Math.min(ESCALA_MAX, Math.floor(zoom.e) + 1))}
            disabled={zoom.e >= ESCALA_MAX}
            aria-label="Ampliar"
          >
            <Icone nome="zoomin" tamanho={22} />
          </button>
        </div>
        <div className="m-leitor__tira rola" ref={tiras} aria-label="Páginas">
          {pub.paginas.map((p, i) => (
            <button
              type="button"
              key={p.numero}
              className="m-leitor__mini"
              aria-current={vista.includes(i)}
              aria-label={`Página ${p.numero}`}
              onClick={() => aoMudar(i)}
              style={{ width: 72 * proporcao(p) }}
            >
              <Imagem src={p.miniatura} alt="" semente={pub.id + i} icone="book" tamanhoIcone={20} />
              <span className="num">{p.numero}</span>
            </button>
          ))}
        </div>
        <div className="m-leitor__info">
          <small className="num">{rotuloPaginas}</small>
          <span>{zoom.e > 1 ? 'Arraste para percorrer a página' : 'Toque duas vezes para ampliar'}</span>
        </div>
      </footer>
    </div>
  );
}
