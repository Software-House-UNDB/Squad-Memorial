/**
 * Sala 06 · aba Colegas · Busca: nome ou turma (teclado virtual), ano (só anos que existem no diretório)
 * e década. Ano e década se combinam: escolher um ano zera a década, e vice-versa. A lista rola e
 * carrega mais sozinha, em blocos de 240 pessoas; no fim de cada bloco, a tela oferece o próximo.
 */
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { Avatar } from '../componentes/Avatar';
import { Icone } from '../componentes/Icone';
import { TagPessoa } from '../componentes/TagPessoa';
import { TecladoVirtual } from '../componentes/TecladoVirtual';
import { quiosque } from '../config/quiosque';
import { type EstadoBusca, POR_BLOCO } from '../dados/alunos';
import { buscaDeTurma, chaveTurma, decadas, rotuloDecada, trechos } from '../dados/regras';
import type { Sala } from '../dados/tipos';
import type { EstadoTotem } from './estado';
import { Titulo } from './Moldura';

interface Props {
  sala: Sala;
  estado: EstadoTotem;
  mudar: (p: Partial<EstadoTotem>) => void;
  busca: EstadoBusca;
  anoInicial: number;
  aoCheckin: () => void;
}

export function Busca({ sala, estado: st, mudar, busca, anoInicial, aoCheckin }: Props) {
  const campo = useRef<HTMLInputElement>(null);
  const p = busca.pagina;
  const chips = decadas(anoInicial, new Date().getFullYear());
  const anos = p?.anos ?? [];
  const total = p?.total ?? 0;
  const termo = st.q.trim();
  const lista = useRef<HTMLDivElement>(null);
  const fim = useRef<HTMLDivElement>(null);
  const [longe, setLonge] = useState(false);

  const [anosAberto, setAnosAberto] = useState(false);
  const filtrar = (f: Partial<EstadoTotem>) => mudar({ ...f, blocoBusca: 1 });
  const irParaBloco = (b: number) => mudar({ blocoBusca: b });

  // Abrir o teclado esconde o título e sobe a barra de busca. Se isso acontecesse no toque (pointerdown),
  // o "click" do mesmo toque caía no que ficou embaixo do dedo — o chip 2010–2019. Por isso o teclado só
  // abre no click/foco, e por garantia um chip ignora o click de um toque que começou no campo.
  const toqueComecouNoCampo = useRef(false);
  const abrirTeclado = () => !st.teclado && mudar({ teclado: true });
  const chipTocado = () => {
    toqueComecouNoCampo.current = false;
  };
  const filtrarDecada = (e: MouseEvent, decada: EstadoTotem['decada']) => {
    // e.detail 0: ativado pelo teclado físico (Enter/espaço), nunca é fantasma
    if (toqueComecouNoCampo.current && e.detail !== 0) {
      toqueComecouNoCampo.current = false;
      return;
    }
    filtrar(decada ? { decada, ano: null } : { decada: null });
  };

  // filtro ou bloco novo: a lista começa do topo
  // biome-ignore lint/correctness/useExhaustiveDependencies: os filtros são o gatilho
  useEffect(() => {
    lista.current?.scrollTo({ top: 0, behavior: 'instant' });
    setLonge(false);
  }, [st.q, st.ano, st.decada, st.blocoBusca]);

  // chegou perto do fim da lista: traz mais 12 (o observador olha o marcador no fim da rolagem)
  const { carregarMais, temMaisNoBloco } = busca;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a cada página nova o observador é refeito, senão o marcador que continua à vista não dispara de novo
  useEffect(() => {
    const raiz = lista.current;
    const alvo = fim.current;
    if (!raiz || !alvo || !temMaisNoBloco) return;
    const obs = new IntersectionObserver((e) => e[0]?.isIntersecting && carregarMais(), { root: raiz, rootMargin: '0px 0px 600px 0px' });
    obs.observe(alvo);
    return () => obs.disconnect();
  }, [carregarMais, temMaisNoBloco, busca.itens.length]);

  const mostrados = busca.itens.length;
  const de = busca.inicio + 1;
  const ate = busca.inicio + mostrados;
  const fimDoBloco = !busca.defasada && !temMaisNoBloco && mostrados > 0;
  const turmaBuscada = buscaDeTurma(termo);
  const digitar = (q: string) => filtrar({ q: q.replace(/^\s+/, '').replace(/\s{2,}/g, ' ').slice(0, 60) });

  let resumo = `${total.toLocaleString('pt-BR')} ${total === 1 ? 'pessoa' : 'pessoas'}`;
  resumo += !termo ? ' no Memorial'
    : turmaBuscada?.so ? ` na turma “${termo.replace(/^turma\s*/i, '')}”`
    : turmaBuscada ? ` com “${termo}” no nome ou na turma`
    : ` com “${termo}” no nome`;
  if (st.ano) resumo += ` · ${st.ano}`;
  else if (st.decada) resumo += ` · ${rotuloDecada(st.decada)}`;

  return (
    <div className={['tt-busca', st.teclado && 'tt-busca--teclado'].filter(Boolean).join(' ')}>
      <Titulo
        sala={sala}
        titulo="Encontre seus colegas"
        subtitulo="Ex-alunos das atas da escola e quem fez check-in no Memorial. Pesquise por nome, turma ou ano."
      />

      <div className={['tt-sbar', anosAberto && 'tt-sbar--anos'].filter(Boolean).join(' ')}>
        <label className={['tt-sin tt-cartao', st.teclado && 'is-ativo'].filter(Boolean).join(' ')}>
          <Icone nome="search" tamanho={26} cor="var(--dourado-texto)" />
          <input
            ref={campo}
            type="search"
            value={st.q}
            placeholder="Digite um nome ou a turma"
            aria-label="Buscar colega por nome ou turma"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            inputMode={quiosque.tecladoNativo ? 'search' : 'none'}
            onPointerDown={() => {
              toqueComecouNoCampo.current = true;
            }}
            onFocus={abrirTeclado}
            onClick={() => {
              toqueComecouNoCampo.current = false;
              abrirTeclado();
            }}
            onChange={(e) => digitar(e.target.value)}
          />
          {st.q && (
            <button type="button" className="tt-sin__limpar" onClick={() => digitar('')} aria-label="Limpar busca">
              <Icone nome="x" tamanho={20} />
            </button>
          )}
        </label>
        <button
          type="button"
          className={['tt-sel tt-cartao', st.ano && 'is-escolhido', anosAberto && 'is-aberto'].filter(Boolean).join(' ')}
          aria-haspopup="dialog"
          aria-expanded={anosAberto}
          onClick={() => {
            setAnosAberto((a) => !a);
            if (st.teclado) mudar({ teclado: false });
          }}
        >
          <small>ANO</small>
          <span className="tt-sel__valor num">{st.ano ?? 'Qualquer ano'}</span>
          <Icone nome="chev" tamanho={22} className="tt-sel__seta" />
        </button>
        <button type="button" className="tt-ck-btn" onClick={aoCheckin}>
          <Icone nome="qr" tamanho={22} cor="var(--dourado-texto)" /> Ainda não fez check-in?
        </button>
        {anosAberto && (
          <SeletorAnos
            anos={anos}
            atual={st.ano}
            aoEscolher={(ano) => {
                filtrar({ ano, decada: null });
                setAnosAberto(false);
            }}
            aoFechar={() => setAnosAberto(false)}
          />
        )}
      </div>

      <div className="tt-chips" role="group" aria-label="Por década">
        <span>Por década</span>
        <button type="button" className={['tt-chip', !st.decada && 'is-ativo'].filter(Boolean).join(' ')} aria-pressed={!st.decada} onPointerDown={chipTocado} onClick={(e) => filtrarDecada(e, null)}>
          Todos
        </button>
        {chips.map((d) => {
          const on = st.decada?.[0] === d[0] && st.decada?.[1] === d[1];
          return (
            <button key={d[0]} type="button" className={['tt-chip num', on && 'is-ativo'].filter(Boolean).join(' ')} aria-pressed={on} onPointerDown={chipTocado} onClick={(e) => filtrarDecada(e, d)}>
              {rotuloDecada(d)}
            </button>
          );
        })}
      </div>

      <div className="tt-rs" aria-live="polite">
        <span><b>{resumo}</b></span>
        {total > 0 && (
          <span className="tt-rs__dica num">
            {total > mostrados || st.blocoBusca > 1
              ? `Mostrando ${de === 1 ? '' : `${de.toLocaleString('pt-BR')} a `}${ate.toLocaleString('pt-BR')} de ${total.toLocaleString('pt-BR')}`
              : 'Toque em uma pessoa para ver o perfil'}
          </span>
        )}
      </div>

      <div
        ref={lista}
        className={['tt-pessoas rola', busca.defasada && 'is-defasada'].filter(Boolean).join(' ')}
        onScroll={(e) => {
          const longeAgora = e.currentTarget.scrollTop > 700;
          if (longeAgora !== longe) setLonge(longeAgora);
        }}
      >
        {st.blocoBusca > 1 && !busca.defasada && (
          <div className="tt-bloco tt-bloco--topo">
            <span className="num">Pessoas {de.toLocaleString('pt-BR')} a {(busca.inicio + POR_BLOCO).toLocaleString('pt-BR')}</span>
            <button type="button" className="tt-bloco__btn tt-bloco__btn--claro" onClick={() => irParaBloco(st.blocoBusca - 1)}>
              <Icone nome="up" tamanho={18} traco={2} /> {POR_BLOCO} anteriores
            </button>
          </div>
        )}
        {busca.itens.map((a) => (
          <button key={a.id} type="button" className="tt-pc tt-cartao" onClick={() => mudar({ visao: 'perfil', perfilId: a.id, teclado: false })}>
            <Avatar nome={a.nome} foto={a.foto} tamanho={54} />
            <span className="tt-pc__txt">
              <span className="tt-pc__nome serif">
                {trechos(a.nome, termo).map((t, i) => (t.marcado ? <mark key={i}>{t.texto}</mark> : <span key={i}>{t.texto}</span>))}
                <TagPessoa visitante={!!a.visitante} />
                {a.novo && <span className="tt-novo">NOVO</span>}
              </span>
              <span className="tt-pc__meta num">
                {a.visitante ? `Ingresso em ${a.ano}` : a.ano}
                {!a.visitante && a.turma && ' · Turma '}
                {a.visitante || !a.turma ? null : turmaBuscada && chaveTurma(a.turma).startsWith(turmaBuscada.chave) ? (
                  // "301 · Centro": realça a turma, não a unidade
                  <>
                    <mark>{a.turma.split(' · ')[0]}</mark>
                    {a.turma.includes(' · ') && ` · ${a.turma.split(' · ').slice(1).join(' · ')}`}
                  </>
                ) : (
                  a.turma
                )}
              </span>
            </span>
          </button>
        ))}
        {p && !busca.itens.length && !busca.defasada && (
          <p className="tt-vazio-busca">Ninguém encontrado com esses filtros. Tente parte do nome, a turma ou outro ano.</p>
        )}
        {!p && (
          <p className="tt-vazio-busca">{busca.offline ? 'Sem conexão com o servidor do memorial. Tentando de novo…' : 'Carregando o diretório…'}</p>
        )}
        <div ref={fim} className="tt-pessoas__fim" aria-hidden="true" />
        {temMaisNoBloco && busca.carregando && <p className="tt-carregando">Carregando mais pessoas…</p>}
        {fimDoBloco && busca.temProximoBloco && (
          <div className="tt-bloco">
            <p className="tt-bloco__msg">
              <b>Muita gente por aqui.</b> Busque pelo nome ou pela turma, ou escolha o ano.
            </p>
            <div className="tt-bloco__acoes">
              {st.blocoBusca > 1 && (
                <button type="button" className="tt-bloco__btn tt-bloco__btn--claro" onClick={() => irParaBloco(st.blocoBusca - 1)}>
                  <Icone nome="left" tamanho={18} traco={2} /> {POR_BLOCO} anteriores
                </button>
              )}
              <button type="button" className="tt-bloco__btn" onClick={() => irParaBloco(st.blocoBusca + 1)}>
                Próximas {Math.min(POR_BLOCO, total - busca.inicio - POR_BLOCO).toLocaleString('pt-BR')} pessoas
                <span className="tt-bloco__seta" aria-hidden="true"><Icone nome="right" tamanho={18} traco={2} /></span>
              </button>
            </div>
          </div>
        )}
        {fimDoBloco && !busca.temProximoBloco && st.blocoBusca > 1 && (
          <div className="tt-bloco">
            <p className="tt-bloco__msg"><b>Fim da lista.</b> Busque pelo nome ou pela turma, ou escolha o ano.</p>
            <div className="tt-bloco__acoes">
              <button type="button" className="tt-bloco__btn tt-bloco__btn--claro" onClick={() => irParaBloco(1)}>
                Voltar ao começo
              </button>
            </div>
          </div>
        )}
      </div>
      {longe && (
        <button
          type="button"
          className="tt-topo"
          onClick={() => lista.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Voltar ao topo da lista"
        >
          <Icone nome="up" tamanho={24} traco={2} />
        </button>
      )}

      {st.teclado && (
        <TecladoVirtual
          aoDigitar={(l) => digitar(st.q + l)}
          aoApagar={() => digitar(st.q.slice(0, -1))}
          aoLimpar={() => digitar('')}
          aoFechar={() => {
            campo.current?.blur();
            mudar({ teclado: false });
          }}
        />
      )}
    </div>
  );
}

/**
 * Painel do filtro de ano: em vez da lista do sistema (67 linhas pequenas para rolar), os anos aparecem
 * numa grade por década, cada ano na sua coluna (…0 a …9), como um calendário. Só anos com gente
 * no diretório podem ser tocados; os outros ficam apagados para a década não ficar com buracos.
 */
function SeletorAnos({ anos, atual, aoEscolher, aoFechar }: {
  anos: number[];
  atual: number | null;
  aoEscolher: (ano: number | null) => void;
  aoFechar: () => void;
}) {
  const existentes = new Set(anos);
  const inicios = [...new Set(anos.map((a) => Math.floor(a / 10) * 10))].sort((a, b) => a - b);
  return (
    <>
      <button type="button" className="tt-anos__fundo" aria-label="Fechar a escolha de ano" onClick={aoFechar} />
      <div className="tt-anos tt-cartao" role="dialog" aria-label="Escolha o ano">
        <div className="tt-anos__cab">
          <div>
            <small>FILTRAR POR ANO</small>
            <h3 className="serif">Em que ano você estudou?</h3>
          </div>
          <button
            type="button"
            className={['tt-chip', atual === null && 'is-ativo'].filter(Boolean).join(' ')}
            aria-pressed={atual === null}
            onClick={() => aoEscolher(null)}
          >
            Qualquer ano
          </button>
          <button type="button" className="tt-anos__fechar" aria-label="Fechar" onClick={aoFechar}>
            <Icone nome="x" tamanho={22} />
          </button>
        </div>
        <div className="tt-anos__decadas rola">
          {inicios.map((d) => (
            <div key={d} className="tt-anos__decada">
              <span className="tt-anos__rot serif num">{d}</span>
              <div className="tt-anos__grade">
                {Array.from({ length: 10 }, (_, i) => d + i).map((ano) => existentes.has(ano) ? (
                  <button
                    key={ano}
                    type="button"
                    className={['tt-anos__ano num', ano === atual && 'is-ativo'].filter(Boolean).join(' ')}
                    aria-pressed={ano === atual}
                    onClick={() => aoEscolher(ano)}
                  >
                    {ano}
                  </button>
                ) : (
                  <span key={ano} className="tt-anos__ano tt-anos__ano--vazio num" aria-hidden="true">{ano}</span>
                ))}
              </div>
            </div>
          ))}
          {!inicios.length && <p className="tt-anos__vazio">Carregando os anos…</p>}
        </div>
      </div>
    </>
  );
}
