/**
 * Jornal ou revista na grade da aba Informativos, como um objeto de acervo: moldura branca com filete dourado
 * (casca) e, dentro, uma folha de papel creme (núcleo) com a capa em pé, folhas empilhadas atrás, ao lado de uma
 * coluna editorial com o número de páginas, o ano em serifa, o título inteiro (a edição, ex. "Outubro", em itálico) e o botão Ler.
 * Tocar em qualquer parte abre o leitor.
 */
import type { CSSProperties } from 'react';
import type { Publicacao } from '../dados/tipos';
import { Icone } from './Icone';
import { Imagem } from './Imagem';

const ROTACOES = [-0.6, 0.4, -0.3, 0.5, 0.3, -0.5, 0.6, -0.4];

interface Props {
  publicacao: Publicacao;
  /** Posição na grade: rotação leve (como nas polaroides) e o atraso da entrada. */
  posicao: number;
  aoTocar: () => void;
}

export function CartaoPublicacao({ publicacao: p, posicao, aoTocar }: Props) {
  const n = p.paginas.length;
  const paginas = `${n} ${n === 1 ? 'página' : 'páginas'}`;
  // "Dom Bosco In · Outubro": o nome em destaque e a edição em itálico, na linha de baixo
  const [nome, ...edicao] = p.titulo.split(' · ');
  const estilo = {
    transform: `rotate(${ROTACOES[posicao % ROTACOES.length]}deg)`,
    '--atraso': `${Math.min(posicao, 7) * 70}ms`,
  } as CSSProperties;
  return (
    <button type="button" className="m-pol m-pub" style={estilo} onClick={aoTocar} aria-label={`Ler ${p.titulo}, de ${p.ano} (${paginas})`}>
      <span className="m-pub__nucleo">
        <span className="m-pub__capa">
          <Imagem src={p.capa} alt="" semente={p.id} icone="book" tamanhoIcone={32} />
        </span>
        <span className="m-pub__texto">
          <span className="m-pub__selo num">{paginas}</span>
          <b className="m-pub__ano serif num">{p.ano}</b>
          <span className="m-pub__titulo serif">
            {nome}
            {edicao.length > 0 && <i>{edicao.join(' · ')}</i>}
          </span>
          <span className="m-pub__pe">
            <span className="m-pub__ler" aria-hidden="true">
              Ler
              <span className="m-pub__ler-ic">
                <Icone nome="right" tamanho={14} traco={1.8} />
              </span>
            </span>
          </span>
        </span>
      </span>
    </button>
  );
}
