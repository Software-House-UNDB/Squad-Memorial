import { describe, expect, it } from 'vitest';
import type { Foto, Publicacao } from '../dados/tipos';
import { contagem, contagemCurta, type ItemGaleria } from './Fotos';

const foto = (id: number): ItemGaleria => ({ id, ano: 1995, legenda: '', credito: '', alt: '', src: null, miniatura: null, largura: null, altura: null }) as Foto;
const jornal = (id: number): ItemGaleria => ({
  ...foto(-id),
  publicacao: { id, ano: 1995, titulo: 'Dom Bosco In', descricao: '', capa: null, paginas: [] } as Publicacao,
});

describe('contagem da aba Informativos (fotos e jornais na mesma grade)', () => {
  it('só fotos, como em Fotos', () => {
    expect(contagem([foto(1)])).toBe('1 foto');
    expect(contagem([foto(1), foto(2)])).toBe('2 fotos');
    expect(contagem([])).toBe('0 fotos');
  });

  it('jornais e fotos no cabeçalho do período', () => {
    expect(contagem([jornal(1)])).toBe('1 publicação');
    expect(contagem([jornal(1), jornal(2), foto(3)])).toBe('2 publicações · 1 foto');
  });

  it('na lista de décadas, misturado vira "itens" (cabe ao lado do período)', () => {
    expect(contagemCurta([jornal(1), foto(2), foto(3)])).toBe('3 itens');
    expect(contagemCurta([jornal(1), jornal(2)])).toBe('2 publicações');
    expect(contagemCurta([foto(1)])).toBe('1 foto');
  });
});
