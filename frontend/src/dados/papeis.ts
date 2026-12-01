/**
 * O que um visitante (quem não foi aluno) foi no Dom Bosco. Os ids são os mesmos do servidor
 * (Aluno.Papel em backend/memorial/models.py); o rótulo que o totem mostra vem pronto da API.
 */
export const PAPEIS = [
  { id: 'professor', rotulo: 'Professor' },
  { id: 'diretor', rotulo: 'Diretor' },
  { id: 'coordenador', rotulo: 'Coordenador' },
  { id: 'secretaria', rotulo: 'Secretaria' },
  { id: 'funcionario', rotulo: 'Trabalhou no Dom Bosco' },
  { id: 'outro', rotulo: 'Outros' },
] as const;

export type PapelId = (typeof PAPEIS)[number]['id'];

/** Texto do papel como o servidor devolve: o rótulo, ou o que a pessoa escreveu em "Outros". */
export function textoPapel(papel: PapelId | '', outro: string): string {
  if (!papel) return '';
  if (papel === 'outro') return outro.replace(/\s+/g, ' ').trim() || 'Outros';
  return PAPEIS.find((p) => p.id === papel)?.rotulo ?? '';
}
