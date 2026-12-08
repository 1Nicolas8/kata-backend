import { describe, expect, it } from 'vitest';
import { calcularResultadoPregunta } from './puntaje.js';

describe('HU-R1-013 · Cálculo del puntaje', () => {
  it('con 5 casos y 4 aprobados asigna 80% de casos y puntaje proporcional', () => {
    const resultado = calcularResultadoPregunta(4, 5, 10);
    expect(resultado.porcentajeCasosExitosos).toBe(80);
    expect(resultado.puntaje).toBe(8);
  });

  it('la pregunta no es correcta si no aprueba todos los casos', () => {
    expect(calcularResultadoPregunta(4, 5, 10).preguntaCorrecta).toBe(false);
  });

  it('la pregunta es correcta solo si aprueba todos los casos', () => {
    const resultado = calcularResultadoPregunta(5, 5, 10);
    expect(resultado.porcentajeCasosExitosos).toBe(100);
    expect(resultado.puntaje).toBe(10);
    expect(resultado.preguntaCorrecta).toBe(true);
  });
});

describe('RN-002 · Pregunta sin casos de prueba', () => {
  it('lanza un error si la pregunta tiene 0 casos de prueba', () => {
    expect(() => calcularResultadoPregunta(0, 0, 10)).toThrow(
      'La pregunta debe tener al menos un caso de prueba',
    );
  });
});
