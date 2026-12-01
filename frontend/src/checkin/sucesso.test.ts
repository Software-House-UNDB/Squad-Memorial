import { describe, expect, it } from 'vitest';
import { textoSucesso } from './Checkin';

describe('tela final do check-in', () => {
  it('com aprovação de perfis, não promete que o perfil já aparece', () => {
    expect(textoSucesso(true, 0)).toMatch(/assim que a equipe do Memorial aprovar/);
    expect(textoSucesso(true, 2)).toMatch(/perfil e suas fotos aparecem .* assim que a equipe/);
    expect(textoSucesso(true, 0)).not.toMatch(/já encontram/);
  });
  it('sem aprovação de perfis, o perfil já aparece; as fotos esperam a equipe', () => {
    expect(textoSucesso(false, 0)).toMatch(/já encontram você pelo nome\.$/);
    expect(textoSucesso(false, 1)).toMatch(/fotos aparecem depois da aprovação/);
  });

  it('visitante também aparece na Sala 06', () => {
    expect(textoSucesso(false, 0, true, true)).toMatch(/Sala 06 .* encontram você pelo nome\.$/);
    expect(textoSucesso(true, 1, true, true)).toMatch(/assim que a equipe do Memorial aprovar/);
  });

  it('sem ano: agradece, sem prometer a Sala 06', () => {
    expect(textoSucesso(false, 0, false)).toBe('Obrigado pela visita ao Memorial Dom Bosco!');
    expect(textoSucesso(true, 2, false)).not.toMatch(/Sala 06/);
  });
});
