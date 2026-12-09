import { describe, expect, it } from 'vitest';
import { salidasCoinciden } from './validacionSalida.js';

describe('HU-R1-013 · Validación de la salida', () => {
  it('considera exitoso el caso cuando las salidas coinciden exactamente', () => {
    expect(salidasCoinciden('42', '42')).toBe(true);
  });

  it('ignora los espacios en blanco al inicio y al final de la salida obtenida', () => {
    expect(salidasCoinciden('  42 \n', '42')).toBe(true);
  });

  it('ignora los espacios en blanco al inicio y al final de la salida esperada', () => {
    expect(salidasCoinciden('42', '\n 42  ')).toBe(true);
  });

  it('no considera exitoso el caso cuando las salidas difieren', () => {
    expect(salidasCoinciden('41', '42')).toBe(false);
  });
});
