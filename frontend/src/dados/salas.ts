/**
 * Os seis espaços do percurso. O app usa estes valores na escolha de sala e enquanto a primeira
 * resposta do servidor não chega; depois, nome, título e cor vêm da API (a do servidor vale).
 *
 * Fundação, Diretores, Educadores, Artes e Esporte são salas de conteúdo. A Sala 06 (Alunos) tem
 * as mesmas abas e mais a aba Colegas, que mostra a busca de ex-alunos (tipo 'fechamento'). Artes tem
 * a aba exclusiva Ópera, ao lado de Fotos (`abaOpera`); Fundação tem a aba Informativos, antes de Fotos,
 * com o álbum de fundadores e diretores (`abaInformativos`).
 */
import type { Sala } from './tipos';

export const SALAS_PADRAO: Sala[] = [
  { numero: 1, abaInformativos: true, slug: 'fundacao', nome: 'Fundação', titulo: 'Nossas Origens', subtitulo: '', cor: '#8E6918', tipo: 'conteudo' },
  { numero: 2, slug: 'diretores', nome: 'Diretores', titulo: 'Liderança e Legado', subtitulo: '', cor: '#2F62B0', tipo: 'conteudo' },
  { numero: 3, slug: 'educadores', nome: 'Educadores', titulo: 'Mestres de Gerações', subtitulo: '', cor: '#17805F', tipo: 'conteudo' },
  { numero: 4, slug: 'artes', nome: 'Artes', titulo: 'Palco e Ateliê', subtitulo: '', cor: '#C43F60', tipo: 'conteudo', abaOpera: true },
  { numero: 5, slug: 'esporte', nome: 'Esportes', titulo: 'Campeões', subtitulo: '', cor: '#B85A0C', tipo: 'conteudo' },
  { numero: 6, slug: 'alunos', nome: 'Alunos', titulo: 'Memórias vivas', subtitulo: '', cor: '#6E4BA8', tipo: 'fechamento' },
];

export const salaPadrao = (n: number): Sala => SALAS_PADRAO.find((s) => s.numero === n) ?? SALAS_PADRAO[0];

/** "1" → "01": o selo e os rótulos do totem usam dois dígitos. */
export const dois = (n: number) => String(n).padStart(2, '0');
