/** Tag ao lado do nome, na Sala 06: quem foi aluno e quem é visitante (professor, secretaria…) ficam misturados. */
export function TagPessoa({ visitante }: { visitante: boolean }) {
  return <span className={`tt-tag tt-tag--${visitante ? 'visitante' : 'aluno'}`}>{visitante ? 'Visitante' : 'Aluno'}</span>;
}
