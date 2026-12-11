/**
 * Jornal ou revista na grade da aba Informativos: a mesma moldura branca da polaroide, com a capa inteira
 * (sem corte) sobre papel, folhas empilhadas atrás e o selo com o número de páginas. Tocar abre o leitor.
 */
import type { Publicacao } from '../dados/tipos';
import { Icone } from './Icone';
import { Imagem } from './Imagem';

const ROTACOES = [-0.6, 0.4, -0.3, 0.5, 0.3, -0.5, 0.6, -0.4];

interface Props {
  publicacao: Publicacao;
  /** Posição na grade: define a rotação leve, como nas polaroides. */
  posicao: number;
  aoTocar: () => void;
}

export function CartaoPublicacao({ publicacao: p, posicao, aoTocar }: Props) {
  const n = p.paginas.length;
  const paginas = `${n} ${n === 1 ? 'página' : 'páginas'}`;
  return (
    <button
      type="button"
      className="m-pol m-pub"
      style={{ transform: `rotate(${ROTACOES[posicao % ROTACOES.length]}deg)` }}
      onClick={aoTocar}
      aria-label={`Ler ${p.titulo}, de ${p.ano} (${paginas})`}
    >
      <span className="m-pub__mesa">
        <span className="m-pub__capa">
          <Imagem src={p.capa} alt={`Capa: ${p.titulo}`} semente={p.id} icone="book" />
        </span>
        <span className="m-pub__selo num">
          <Icone nome="book" tamanho={16} traco={1.8} /> {paginas}
        </span>
      </span>
      <span className="m-pol__leg">
        <b className="num">{p.ano}</b> <i>{p.titulo}</i>
      </span>
    </button>
  );
}
