/**
 * Sala 06 · aba Colegas · Busca: nome ou turma (teclado virtual), ano (só anos que existem no diretório)
 * e década. Ano e década se combinam: escolher um ano zera a década, e vice-versa. Mais de 12 resultados
 * ganham páginas com setas (nada é cortado em silêncio).
 */
import { useRef, useState } from 'react';
import { Avatar } from '../componentes/Avatar';
import { Icone } from '../componentes/Icone';
import { TecladoVirtual } from '../componentes/TecladoVirtual';
import { quiosque } from '../config/quiosque';
import type { EstadoBusca } from '../dados/alunos';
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
  const pagina = p?.pagina ?? 1;
  const paginas = p?.paginas ?? 1;
  const termo = st.q.trim();

  const [anosAberto, setAnosAberto] = useState(false);
  const filtrar = (f: Partial<EstadoTotem>) => mudar({ ...f, paginaBusca: 1 });
  const turmaBuscada = buscaDeTurma(termo);
  const digitar = (q: string) => filtrar({ q: q.replace(/^\s+/, '').replace(/\s{2,}/g, ' ').slice(0, 60) });

  let resumo = `${total} ${total === 1 ? 'pessoa' : 'pessoas'}`;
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
            onFocus={() => !st.teclado && mudar({ teclado: true })}
            onPointerDown={() => !st.teclado && mudar({ teclado: true })}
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
        <button type="button" className={['tt-chip', !st.decada && 'is-ativo'].filter(Boolean).join(' ')} aria-pressed={!st.decada} onClick={() => filtrar({ decada: null })}>
          Todos
        </button>
        {chips.map((d) => {
          const on = st.decada?.[0] === d[0] && st.decada?.[1] === d[1];
          return (
            <button key={d[0]} type="button" className={['tt-chip num', on && 'is-ativo'].filter(Boolean).join(' ')} aria-pressed={on} onClick={() => filtrar({ decada: d, ano: null })}>
              {rotuloDecada(d)}
            </button>
          );
        })}
      </div>

      <div className="tt-rs" aria-live="polite">
        <span><b>{resumo}</b></span>
        {paginas > 1 ? (
          <span className="tt-rs__pag">
            <span className="num">Página {pagina} de {paginas}</span>
            <button type="button" className="m-seta" disabled={pagina <= 1} onClick={() => mudar({ paginaBusca: pagina - 1 })} aria-label="Resultados anteriores">
              <Icone nome="left" tamanho={22} />
            </button>
            <button type="button" className="m-seta" disabled={pagina >= paginas} onClick={() => mudar({ paginaBusca: pagina + 1 })} aria-label="Mais resultados">
              <Icone nome="right" tamanho={22} />
            </button>
          </span>
        ) : (
          total > 0 && <span className="tt-rs__dica">Toque em uma pessoa para ver o perfil</span>
        )}
      </div>

      <div className={['tt-pessoas', busca.defasada && 'is-defasada'].filter(Boolean).join(' ')}>
        {p?.resultados.map((a) => (
          <button key={a.id} type="button" className="tt-pc tt-cartao" onClick={() => mudar({ visao: 'perfil', perfilId: a.id, teclado: false })}>
            <Avatar nome={a.nome} foto={a.foto} tamanho={54} />
            <span className="tt-pc__txt">
              <span className="tt-pc__nome serif">
                {trechos(a.nome, termo).map((t, i) => (t.marcado ? <mark key={i}>{t.texto}</mark> : <span key={i}>{t.texto}</span>))}
                {a.novo && <span className="tt-novo">NOVO</span>}
              </span>
              <span className="tt-pc__meta num">
                {a.ano} · Turma{' '}
                {turmaBuscada && chaveTurma(a.turma).startsWith(turmaBuscada.chave) ? (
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
        {p && !p.resultados.length && !busca.defasada && (
          <p className="tt-vazio-busca">Ninguém encontrado com esses filtros. Tente parte do nome, a turma ou outro ano.</p>
        )}
        {!p && (
          <p className="tt-vazio-busca">{busca.offline ? 'Sem conexão com o servidor do memorial. Tentando de novo…' : 'Carregando o diretório…'}</p>
        )}
      </div>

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
