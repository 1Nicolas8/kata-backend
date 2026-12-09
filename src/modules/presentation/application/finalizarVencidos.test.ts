import { describe, expect, it } from 'vitest';
import { finalizarVencidos } from './finalizarVencidos.js';
import type { CierreAutomaticoRepository } from './ports.js';

describe('HU-R1-014 · Cierre automático por tiempo (caso de uso)', () => {
  it('cierra los vencidos a la hora del reloj y devuelve cuántos cerró', async () => {
    const ahora = new Date('2030-01-01T12:00:00.000Z');
    const recibidas: Date[] = [];
    const cierreAutomaticoRepository: CierreAutomaticoRepository = {
      finalizarVencidos: async (fecha) => {
        recibidas.push(fecha);
        return 3;
      },
    };
    expect(await finalizarVencidos({ cierreAutomaticoRepository, clock: () => ahora })).toBe(3);
    expect(recibidas).toEqual([ahora]);
  });

  it('propaga el error del repositorio', async () => {
    const cierreAutomaticoRepository: CierreAutomaticoRepository = {
      finalizarVencidos: async () => {
        throw new Error('fallo');
      },
    };
    await expect(finalizarVencidos({ cierreAutomaticoRepository, clock: () => new Date() })).rejects.toThrow('fallo');
  });
});
