import { describe, expect, it } from 'vitest';
import { validarClave } from './politicaClave.js';

describe('RN-001 · Política de contraseña', () => {
  it('RN-001 · rechaza una contraseña de menos de 8 caracteres', () => {
    expect(validarClave('Corta12')).toBe(false);
  });

  it('RN-001 · acepta una contraseña de exactamente 8 caracteres', () => {
    expect(validarClave('Clave123')).toBe(true);
  });
});
