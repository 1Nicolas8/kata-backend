import { describe, expect, it } from 'vitest';
import { BcryptPasswordHasher } from './bcryptPasswordHasher.js';

describe('ADR-002 · Hash con sal', () => {
  const passwordHasher = new BcryptPasswordHasher({ costo: 4 });

  it('dos hashes de la misma contraseña son distintos y ambos verifican', async () => {
    const primero = await passwordHasher.hashear('ClavePrueba1');
    const segundo = await passwordHasher.hashear('ClavePrueba1');
    expect(primero).not.toBe(segundo);
    expect(await passwordHasher.verificar('ClavePrueba1', primero)).toBe(true);
    expect(await passwordHasher.verificar('ClavePrueba1', segundo)).toBe(true);
  });

  it('una contraseña incorrecta no verifica', async () => {
    const hash = await passwordHasher.hashear('ClavePrueba1');
    expect(await passwordHasher.verificar('OtraClave99', hash)).toBe(false);
  });

  it('el costo por defecto es 12 (prefijo $2b$12$)', async () => {
    const hash = await new BcryptPasswordHasher().hashear('ClavePrueba1');
    expect(hash.startsWith('$2b$12$')).toBe(true);
  });
});
