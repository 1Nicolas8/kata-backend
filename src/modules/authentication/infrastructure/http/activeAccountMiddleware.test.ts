import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { Rol } from '../../domain/roles.js';
import { CuentaInactiva } from '../../domain/errors.js';
import type { CuentaRepository } from '../../application/ports.js';
import { createActiveAccountMiddleware } from './activeAccountMiddleware.js';

async function ejecutar(estaActiva: boolean | Error) {
  const cuentaRepository: CuentaRepository = {
    estaActiva: vi.fn(async () => {
      if (estaActiva instanceof Error) throw estaActiva;
      return estaActiva;
    }),
    cambiarEstadoCandidato: vi.fn(),
  };
  const next = vi.fn<(error?: unknown) => void>();
  const req = { sesion: { sub: 'u-1', rol: Rol.Candidato } } as Request;
  await (createActiveAccountMiddleware({ cuentaRepository })(req, {} as Response, next) as Promise<void>);
  return { next, cuentaRepository };
}

describe('HU-R2-005 · Token emitido para una cuenta desactivada', () => {
  it('una cuenta activa continúa', async () => {
    const { next, cuentaRepository } = await ejecutar(true);
    expect(cuentaRepository.estaActiva).toHaveBeenCalledWith('u-1');
    expect(next).toHaveBeenCalledWith();
  });

  it('una cuenta inactiva (o inexistente) falla con CuentaInactiva', async () => {
    const { next } = await ejecutar(false);
    expect(next.mock.calls[0]?.[0]).toBeInstanceOf(CuentaInactiva);
  });

  it('un fallo del repositorio se propaga', async () => {
    const falla = new Error('caída');
    const { next } = await ejecutar(falla);
    expect(next).toHaveBeenCalledWith(falla);
  });
});
