import { describe, expect, it } from 'vitest';
import { esCorreoValido } from './formatoCorreo.js';

describe('HU-R1-003 · Formato de correo', () => {
  it.each(['ana@ejemplo.com', 'a.b+c@sub.ejemplo.co', 'x@y.z'])('acepta "%s"', (correo) => {
    expect(esCorreoValido(correo)).toBe(true);
  });

  it.each([
    '',
    'sin-arroba',
    '@ejemplo.com',
    'ana@',
    'ana@ejemplo',
    'ana@@ejemplo.com',
    'a@b@ejemplo.com',
    'ana@.com',
    'ana@ejemplo.',
    'ana @ejemplo.com',
    'ana@ejem plo.com',
    'ana@ejemplo.com\n',
  ])('rechaza "%s"', (correo) => {
    expect(esCorreoValido(correo)).toBe(false);
  });

  it('rechaza correos de más de 254 caracteres', () => {
    const largo = `${'a'.repeat(250)}@b.co`;
    expect(largo.length).toBeGreaterThan(254);
    expect(esCorreoValido(largo)).toBe(false);
    expect(esCorreoValido(`${'a'.repeat(64)}@${'b'.repeat(180)}.co`)).toBe(true);
  });

  it.each([
    ['a@' + 'a.'.repeat(20000) + '@'],
    ['a'.repeat(50000) + '@'],
    ['a@' + 'a.'.repeat(20000)],
  ])('resuelve entradas hostiles en menos de 100 ms', (correo) => {
    const inicio = performance.now();
    expect(esCorreoValido(correo)).toBe(false);
    expect(performance.now() - inicio).toBeLessThan(100);
  });
});
