import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { enTransaccion } from './transaccion.js';

function crearPool(consultas: (texto: string) => Promise<unknown>) {
  const release = vi.fn();
  const cliente = { query: vi.fn(consultas), release };
  const pool = { connect: async () => cliente } as unknown as pg.Pool;
  return { pool, cliente, release };
}

describe('Transacciones · Reversión', () => {
  it('relanza el error original cuando el ROLLBACK también falla', async () => {
    const original = new Error('fallo del trabajo');
    const { pool, release } = crearPool(async (texto) => {
      if (texto === 'ROLLBACK') throw new Error('fallo del rollback');
      return {};
    });
    await expect(
      enTransaccion(pool, async () => {
        throw original;
      }),
    ).rejects.toBe(original);
    expect(release).toHaveBeenCalledOnce();
  });

  it('revierte y relanza el error original cuando el ROLLBACK funciona', async () => {
    const original = new Error('fallo del trabajo');
    const { pool, cliente } = crearPool(async () => ({}));
    await expect(
      enTransaccion(pool, async () => {
        throw original;
      }),
    ).rejects.toBe(original);
    expect(cliente.query).toHaveBeenCalledWith('ROLLBACK');
  });
});
