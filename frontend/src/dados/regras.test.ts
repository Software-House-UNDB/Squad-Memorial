import { describe, expect, it } from 'vitest';
import {
  apresentacaoDaSala, buscaDeTurma, chaveTurma, corresponde, correspondeNomeOuTurma, decadas, iniciais, nomeCurto,
  periodosDasFotos, rotuloDecada, separarDestaques, trechos,
} from './regras';
import type { Foto, Sala } from './tipos';

const foto = (id: number, ano: number): Foto => ({ id, ano, legenda: '', credito: '', alt: '', src: null, miniatura: null, largura: null, altura: null });

describe('busca', () => {
  it('ignora acento e maiúsculas; cada palavra precisa estar no nome', () => {
    expect(corresponde('João Pedro da Silva Sales', 'joao sil')).toBe(true);
    expect(corresponde('João Pedro da Silva Sales', 'JOÃO  SALES')).toBe(true);
    expect(corresponde('Antônio Silva Façanha', 'facanha')).toBe(true);
    expect(corresponde('João Pedro da Silva Sales', 'joao moura')).toBe(false);
    expect(corresponde('Qualquer Nome', '')).toBe(true);
  });

  it('realça o trecho encontrado no nome original, com acento', () => {
    expect(trechos('João Pedro da Silva', 'joao sil')).toEqual([
      { texto: 'João', marcado: true },
      { texto: ' Pedro da ', marcado: false },
      { texto: 'Sil', marcado: true },
      { texto: 'va', marcado: false },
    ]);
    expect(trechos('Ana', '')).toEqual([{ texto: 'Ana', marcado: false }]);
  });

  it('iniciais e nome curto', () => {
    expect(iniciais('João Pedro da Silva Sales')).toBe('JS');
    expect(iniciais('Ana Beatriz Silva Moura')).toBe('AM');
    expect(nomeCurto('Maria Clara Silva Fontenele')).toBe('Maria Fontenele');
  });
});

describe('blocos de 10 anos (os mesmos das pastas do acervo)', () => {
  it('agrupa a partir do ano inicial e só mostra blocos com foto', () => {
    const p = periodosDasFotos([foto(1, 1985), foto(2, 1979), foto(3, 1958), foto(4, 2025), foto(5, 1967)], 1958, 2026);
    expect(p.map((x) => x.rotulo)).toEqual(['1958 – 1967', '1978 – 1987', '2018 – 2026']);
    expect(p[0].fotos.map((f) => f.ano)).toEqual([1958, 1967]);
    expect(p[1].fotos.map((f) => f.ano)).toEqual([1979, 1985]);
  });

  it('foto anterior à fundação ganha o bloco de antes (1946 → 1938 – 1947)', () => {
    expect(periodosDasFotos([foto(1, 1946)], 1958, 2026).map((x) => x.rotulo)).toEqual(['1938 – 1947']);
  });

  it('na Sala 06 agrupa por década, igual aos chips da busca', () => {
    const p = periodosDasFotos([foto(1, 1985), foto(2, 1959), foto(3, 1962), foto(4, 2025), foto(5, 1980)], 1958, 2026, true);
    expect(p.map((x) => x.rotulo)).toEqual(['1958 – 1969', '1980 – 1989', '2020 – 2026']);
    expect(p[0].fotos.map((f) => f.ano)).toEqual([1959, 1962]);
    expect(p[1].fotos.map((f) => f.ano)).toEqual([1980, 1985]);
  });
});

describe('décadas', () => {
  it('junta 1958–1959 com os anos 60 e termina no ano atual', () => {
    expect(decadas(1958, 2026).map(rotuloDecada)).toEqual([
      '1958–1969', '1970–1979', '1980–1989', '1990–1999', '2000–2009', '2010–2019', '2020–2026',
    ]);
    expect(decadas(1955, 1972).map(rotuloDecada)).toEqual(['1955–1959', '1960–1969', '1970–1972']);
  });
});

describe('tour de 6 espaços', () => {
  it('sem apresentação na API, usa o título e o subtítulo da sala', () => {
    const sala = { titulo: 'Diretores', subtitulo: 'Quem conduziu a escola' } as Sala;
    expect(apresentacaoDaSala({ sala })).toMatchObject({ titulo: 'Diretores', texto: ['Quem conduziu a escola'] });
  });
});

describe('separarDestaques', () => {
  it('texto sem marcação volta inteiro', () => {
    expect(separarDestaques('Sem destaque.')).toEqual([{ texto: 'Sem destaque.', destaque: false }]);
  });

  it('separa o trecho marcado, no meio, no começo e no fim', () => {
    expect(separarDestaques('Aqui **um** e **dois**, fim **três**')).toEqual([
      { texto: 'Aqui ', destaque: false },
      { texto: 'um', destaque: true },
      { texto: ' e ', destaque: false },
      { texto: 'dois', destaque: true },
      { texto: ', fim ', destaque: false },
      { texto: 'três', destaque: true },
    ]);
  });

  it('marcação sem par ou vazia fica como texto comum', () => {
    expect(separarDestaques('abre ** e não fecha')).toEqual([{ texto: 'abre ** e não fecha', destaque: false }]);
    expect(separarDestaques('vazio **** aqui')).toEqual([{ texto: 'vazio **** aqui', destaque: false }]);
  });

  it('texto vazio não quebra', () => {
    expect(separarDestaques('')).toEqual([{ texto: '', destaque: false }]);
  });
});

describe('busca pela turma', () => {
  it('chave da turma igual à do servidor', () => {
    expect(chaveTurma('3º A')).toBe('3a');
    expect(chaveTurma('3o a')).toBe('3a');
    expect(chaveTurma('8ª série')).toBe('8serie');
  });
  it('número ou "turma" no começo procuram a turma', () => {
    expect(buscaDeTurma('301')).toEqual({ chave: '301', so: false });
    expect(buscaDeTurma('turma mmav')).toEqual({ chave: 'mmav', so: true });
    expect(buscaDeTurma('silva')).toBeNull();
    expect(buscaDeTurma('')).toBeNull();
  });
  it('nome ou começo da turma', () => {
    expect(correspondeNomeOuTurma('Ana Lima', '301', '30')).toBe(true);
    expect(correspondeNomeOuTurma('Ana Lima', '301', 'ana')).toBe(true);
    expect(correspondeNomeOuTurma('Ana Lima', '302', '301')).toBe(false);
    expect(correspondeNomeOuTurma('Ana Lima', 'MMAV', 'mmav')).toBe(false);
    expect(correspondeNomeOuTurma('Ana Lima', 'MMAV', 'turma mm')).toBe(true);
  });
});
