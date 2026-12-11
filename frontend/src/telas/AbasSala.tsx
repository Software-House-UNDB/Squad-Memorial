/**
 * As abas em pílula de cada espaço. A Sala 06 (tipo "fechamento") tem uma a mais: Colegas. Salas com
 * `abaInformativos` (a Fundação) ganham a aba Informativos, logo antes de Fotos; salas com `abaOpera` (a de Artes),
 * a aba exclusiva Ópera, logo depois de Fotos, com acabamento de galeria.
 */
import { Icone } from '../componentes/Icone';
import type { Sala } from '../dados/tipos';
import type { Aba } from './estado';

interface DefAba {
  id: Aba;
  rotulo: string;
  icone: string;
  classe?: string;
}

const ABAS: DefAba[] = [
  { id: 'apresentacao', rotulo: 'Apresentação', icone: 'book' },
  { id: 'linha', rotulo: 'Linha do tempo', icone: 'clock' },
  { id: 'fotos', rotulo: 'Fotos', icone: 'image' },
  { id: 'videos', rotulo: 'Vídeos', icone: 'video' },
];
const ABA_INFORMATIVOS: DefAba = { id: 'informativos', rotulo: 'Informativos', icone: 'board' };
const ABA_OPERA: DefAba = { id: 'opera', rotulo: 'Ópera', icone: 'mask', classe: 'tt-aba--opera' };
const ABA_COLEGAS: DefAba = { id: 'colegas', rotulo: 'Colegas', icone: 'users' };

const temColegas = (sala: Sala) => sala.tipo === 'fechamento';
const temOpera = (sala: Sala) => !!sala.abaOpera;
const temInformativos = (sala: Sala) => !!sala.abaInformativos;

/** Uma aba que a sala não tem (por exemplo "colegas" numa sala de conteúdo) volta para a Apresentação. */
export const abaValida = (sala: Sala, aba: Aba): Aba =>
  (aba === 'colegas' && !temColegas(sala)) || (aba === 'opera' && !temOpera(sala)) ||
  (aba === 'informativos' && !temInformativos(sala))
    ? 'apresentacao'
    : aba;

function abasDa(sala: Sala): DefAba[] {
  const abas = [...ABAS];
  if (temInformativos(sala)) abas.splice(abas.findIndex((a) => a.id === 'fotos'), 0, ABA_INFORMATIVOS);
  if (temOpera(sala)) abas.splice(abas.findIndex((a) => a.id === 'fotos') + 1, 0, ABA_OPERA);
  if (temColegas(sala)) abas.push(ABA_COLEGAS);
  return abas;
}

interface Props {
  sala: Sala;
  aba: Aba;
  aoEscolher: (aba: Aba) => void;
}

export function AbasSala({ sala, aba, aoEscolher }: Props) {
  return (
    <div className="tt-abas" role="tablist" aria-label="Conteúdo do espaço">
      {abasDa(sala).map((a) => (
        <button
          key={a.id}
          type="button"
          role="tab"
          aria-selected={aba === a.id}
          className={['tt-aba', a.classe, aba === a.id && 'is-ativa'].filter(Boolean).join(' ')}
          onClick={() => aoEscolher(a.id)}
        >
          <Icone nome={a.icone} tamanho={20} /> {a.rotulo}
        </button>
      ))}
    </div>
  );
}
