import { describe, expect, it } from 'vitest';
import { calcularFaltantes } from './completitudAssessment.js';

const completa = (orden: number) => ({ orden, casosVisibles: 1, casosOcultos: 1 });

describe('HU-R1-007 · Assessment incompleto (reglas de completitud)', () => {
  it('no reporta faltantes cuando están todas las preguntas y cada una tiene casos visibles y ocultos', () => {
    expect(calcularFaltantes(2, [completa(1), completa(2)])).toEqual([]);
  });

  it('informa cuántas preguntas faltan por registrar', () => {
    expect(calcularFaltantes(5, [completa(1), completa(2), completa(3)])).toEqual([
      'Faltan 2 preguntas por registrar (hay 3 de 5).',
    ]);
  });

  it('usa singular cuando falta una sola pregunta', () => {
    expect(calcularFaltantes(2, [completa(1)])).toEqual(['Falta 1 pregunta por registrar (hay 1 de 2).']);
  });

  it('informa la pregunta sin casos de prueba visibles (RN-002)', () => {
    expect(calcularFaltantes(2, [completa(1), { orden: 2, casosVisibles: 0, casosOcultos: 3 }])).toEqual([
      'La pregunta 2 no tiene casos de prueba visibles.',
    ]);
  });

  it('informa la pregunta sin casos de prueba ocultos (RN-002)', () => {
    expect(calcularFaltantes(1, [{ orden: 1, casosVisibles: 2, casosOcultos: 0 }])).toEqual([
      'La pregunta 1 no tiene casos de prueba ocultos.',
    ]);
  });

  it('acumula todos los faltantes, preguntas incompletas primero por orden', () => {
    expect(calcularFaltantes(3, [{ orden: 1, casosVisibles: 0, casosOcultos: 0 }])).toEqual([
      'Faltan 2 preguntas por registrar (hay 1 de 3).',
      'La pregunta 1 no tiene casos de prueba visibles.',
      'La pregunta 1 no tiene casos de prueba ocultos.',
    ]);
  });
});
