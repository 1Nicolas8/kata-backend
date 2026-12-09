import { describe, expect, it } from 'vitest';
import { apagarOrdenadamente } from './apagado.js';

function dobles(opciones: { errorServidor?: Error } = {}) {
  const eventos: string[] = [];
  const servidor = {
    close(callback: (error?: Error) => void) {
      eventos.push('servidor.close');
      callback(opciones.errorServidor);
    },
  };
  const pool = {
    async end() {
      eventos.push('pool.end');
    },
  };
  return { eventos, servidor, pool };
}

describe('Apagado ordenado del servidor', () => {
  it('deja de aceptar conexiones y luego cierra el pool', async () => {
    const { eventos, servidor, pool } = dobles();
    await apagarOrdenadamente({ servidor, pool });
    expect(eventos).toEqual(['servidor.close', 'pool.end']);
  });

  it('cierra el pool aunque el servidor falle al cerrar, y propaga el error', async () => {
    const { eventos, servidor, pool } = dobles({ errorServidor: new Error('fallo') });
    await expect(apagarOrdenadamente({ servidor, pool })).rejects.toThrow('fallo');
    expect(eventos).toEqual(['servidor.close', 'pool.end']);
  });

  it('detiene el cierre automático antes de cerrar el servidor y el pool', async () => {
    const { eventos, servidor, pool } = dobles();
    await apagarOrdenadamente({ servidor, pool, detenerCierreAutomatico: () => eventos.push('cierre.detener') });
    expect(eventos).toEqual(['cierre.detener', 'servidor.close', 'pool.end']);
  });
});
