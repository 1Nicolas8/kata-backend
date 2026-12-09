import { describe, expect, it } from 'vitest';
import { nombreEstado } from './estadoAsignacion.js';
import { calcularTiempoRestanteSegundos } from './tiempo.js';

const inicio = new Date('2030-01-01T10:00:00.000Z');
const en = (segundos: number) => new Date(inicio.getTime() + segundos * 1000);

describe('HU-R1-010 · Cuenta regresiva (cálculo en el servidor, RN-006)', () => {
  it('recién iniciado devuelve el tiempo límite completo', () => {
    expect(calcularTiempoRestanteSegundos(inicio, 30, inicio)).toBe(1800);
  });
  it('a mitad del tiempo devuelve la mitad', () => {
    expect(calcularTiempoRestanteSegundos(inicio, 30, en(900))).toBe(900);
  });
  it('a un segundo del final devuelve 1', () => {
    expect(calcularTiempoRestanteSegundos(inicio, 30, en(1799))).toBe(1);
  });
  it('con fracciones de segundo redondea hacia arriba mientras quede tiempo', () => {
    expect(calcularTiempoRestanteSegundos(inicio, 30, new Date(inicio.getTime() + 1799_500))).toBe(1);
  });
});

describe('HU-R1-010 · Tiempo agotado (cálculo)', () => {
  it('exactamente al límite devuelve 0', () => {
    expect(calcularTiempoRestanteSegundos(inicio, 30, en(1800))).toBe(0);
  });
  it('vencido nunca devuelve un valor negativo', () => {
    expect(calcularTiempoRestanteSegundos(inicio, 30, en(5000))).toBe(0);
  });
});

describe('HU-R1-008 · Estado del assessment', () => {
  it('traduce los identificadores del catálogo', () => {
    expect([1, 2, 3].map(nombreEstado)).toEqual(['Pendiente', 'En curso', 'Finalizada']);
  });
  it('rechaza un identificador desconocido', () => {
    expect(() => nombreEstado(9)).toThrow();
  });
});
