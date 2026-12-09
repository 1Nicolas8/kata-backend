import { describe, expect, it } from 'vitest';
import { Lenguaje, nombreLenguaje } from './catalogos.js';

describe('HU-R1-009 · Nombres de los lenguajes del catálogo', () => {
  it('traduce cada identificador al nombre que ve el candidato', () => {
    expect(nombreLenguaje(Lenguaje.Java)).toBe('Java');
    expect(nombreLenguaje(Lenguaje.JavaScript)).toBe('JavaScript');
    expect(nombreLenguaje(Lenguaje.Python)).toBe('Python');
  });
});
