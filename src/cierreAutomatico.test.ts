import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { programarCierreAutomatico } from './cierreAutomatico.js';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('HU-R1-014 · Cierre automático por tiempo (programador)', () => {
  it('ejecuta el cierre en cada intervalo', async () => {
    const ejecutar = vi.fn(async () => 0);
    const detener = programarCierreAutomatico({ intervaloMs: 1000, ejecutar, alError: () => undefined });
    expect(ejecutar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(ejecutar).toHaveBeenCalledTimes(3);
    detener();
  });

  it('usa 60 000 ms de intervalo por defecto', async () => {
    const ejecutar = vi.fn(async () => 0);
    const detener = programarCierreAutomatico({ ejecutar, alError: () => undefined });
    await vi.advanceTimersByTimeAsync(59_999);
    expect(ejecutar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    detener();
  });

  it('no solapa ejecuciones: si una sigue en curso, la siguiente espera', async () => {
    let terminar: () => void = () => undefined;
    const ejecutar = vi.fn(() => new Promise<void>((resolver) => (terminar = resolver)));
    const detener = programarCierreAutomatico({ intervaloMs: 1000, ejecutar, alError: () => undefined });
    await vi.advanceTimersByTimeAsync(3500);
    expect(ejecutar).toHaveBeenCalledTimes(1);
    terminar();
    await vi.advanceTimersByTimeAsync(1000);
    expect(ejecutar).toHaveBeenCalledTimes(2);
    terminar();
    detener();
  });

  it('un error se reporta sin detener el programador', async () => {
    const falla = new Error('base caída');
    const ejecutar = vi.fn().mockRejectedValueOnce(falla).mockResolvedValue(0);
    const alError = vi.fn();
    const detener = programarCierreAutomatico({ intervaloMs: 1000, ejecutar, alError });
    await vi.advanceTimersByTimeAsync(1000);
    expect(alError).toHaveBeenCalledWith(falla);
    await vi.advanceTimersByTimeAsync(1000);
    expect(ejecutar).toHaveBeenCalledTimes(2);
    expect(alError).toHaveBeenCalledTimes(1);
    detener();
  });

  it('un error síncrono de ejecutar también se reporta sin detener el programador', async () => {
    const falla = new Error('sincrónico');
    const ejecutar = vi.fn(() => {
      throw falla;
    });
    const alError = vi.fn();
    const detener = programarCierreAutomatico({ intervaloMs: 1000, ejecutar, alError });
    await vi.advanceTimersByTimeAsync(2000);
    expect(alError).toHaveBeenCalledTimes(2);
    detener();
  });

  it('detener() cancela las ejecuciones futuras', async () => {
    const ejecutar = vi.fn(async () => 0);
    const detener = programarCierreAutomatico({ intervaloMs: 1000, ejecutar, alError: () => undefined });
    await vi.advanceTimersByTimeAsync(1000);
    detener();
    await vi.advanceTimersByTimeAsync(5000);
    expect(ejecutar).toHaveBeenCalledTimes(1);
  });
});
