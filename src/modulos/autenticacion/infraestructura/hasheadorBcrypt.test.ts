import { describe, expect, it } from 'vitest';
import { HasheadorBcrypt } from './hasheadorBcrypt.js';

describe('ADR-002 · Hash con sal', () => {
  const hasheador = new HasheadorBcrypt({ costo: 4 });

  it('dos hashes de la misma contraseña son distintos y ambos verifican', async () => {
    const primero = await hasheador.hashear('ClavePrueba1');
    const segundo = await hasheador.hashear('ClavePrueba1');
    expect(primero).not.toBe(segundo);
    expect(await hasheador.verificar('ClavePrueba1', primero)).toBe(true);
    expect(await hasheador.verificar('ClavePrueba1', segundo)).toBe(true);
  });

  it('una contraseña incorrecta no verifica', async () => {
    const hash = await hasheador.hashear('ClavePrueba1');
    expect(await hasheador.verificar('OtraClave99', hash)).toBe(false);
  });

  it('el costo por defecto es 12 (prefijo $2b$12$)', async () => {
    const hash = await new HasheadorBcrypt().hashear('ClavePrueba1');
    expect(hash.startsWith('$2b$12$')).toBe(true);
  });
});
