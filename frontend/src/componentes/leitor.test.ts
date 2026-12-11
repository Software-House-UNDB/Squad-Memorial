import { describe, expect, it } from 'vitest';
import type { PaginaPublicacao } from '../dados/tipos';
import { vistasDoLeitor } from './OverlayLeitor';

const pagina = (numero: number, deitada = false): PaginaPublicacao => ({
  numero, src: null, miniatura: null, largura: deitada ? 2400 : 1697, altura: deitada ? 1697 : 2400,
});

describe('leitor de informativos: o que aparece de cada vez', () => {
  it('em pé (retrato), uma página por vez', () => {
    expect(vistasDoLeitor([1, 2, 3].map((n) => pagina(n)), false)).toEqual([[0], [1], [2]]);
  });

  it('deitado, a capa sozinha e as páginas seguintes aos pares, como uma revista aberta', () => {
    expect(vistasDoLeitor([1, 2, 3, 4, 5, 6].map((n) => pagina(n)), true)).toEqual([[0], [1, 2], [3, 4], [5]]);
  });

  it('uma página escaneada deitada (página dupla) fica sozinha e não desencontra os pares', () => {
    const paginas = [pagina(1), pagina(2), pagina(3, true), pagina(4), pagina(5)];
    expect(vistasDoLeitor(paginas, true)).toEqual([[0], [1], [2], [3, 4]]);
  });

  it('página sem medida conta como folha em pé; jornal de uma página só', () => {
    const semMedida = { ...pagina(2), largura: null, altura: null };
    expect(vistasDoLeitor([pagina(1), semMedida, pagina(3)], true)).toEqual([[0], [1, 2]]);
    expect(vistasDoLeitor([pagina(1)], true)).toEqual([[0]]);
    expect(vistasDoLeitor([], true)).toEqual([]);
  });
});
