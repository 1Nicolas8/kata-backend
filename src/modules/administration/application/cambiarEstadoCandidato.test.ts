import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import type { CuentaRepository } from '../../authentication/application/ports.js';
import { CandidatoIndividualNoEncontrado, CandidatoNoEncontrado, IdentificadorInvalido } from '../domain/errors.js';
import { cambiarEstadoCandidato } from './cambiarEstadoCandidato.js';

const idCandidato = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';

function repositorio(existe: boolean): { cuentaRepository: CuentaRepository; cambiar: ReturnType<typeof vi.fn> } {
  const cambiar = vi.fn(async (id: string, activo: boolean) =>
    existe ? { id, nombre: 'Ana', correo: 'ana@ejemplo.com', activo } : null,
  );
  return { cuentaRepository: { estaActiva: async () => true, cambiarEstadoCandidato: cambiar }, cambiar };
}

describe('HU-R2-005 · Desactivación de candidato', () => {
  it('cambia el estado a inactivo y devuelve el candidato', async () => {
    const { cuentaRepository, cambiar } = repositorio(true);
    const resultado = await cambiarEstadoCandidato({ idCandidato, activo: false }, { cuentaRepository });
    expect(cambiar).toHaveBeenCalledWith(idCandidato, false);
    expect(resultado).toEqual({ id: idCandidato, nombre: 'Ana', correo: 'ana@ejemplo.com', activo: false });
  });

  it('si no existe o no es candidato responde CandidatoNoEncontrado', async () => {
    const { cuentaRepository } = repositorio(false);
    await expect(cambiarEstadoCandidato({ idCandidato, activo: false }, { cuentaRepository })).rejects.toBeInstanceOf(
      CandidatoNoEncontrado,
    );
  });

  it('el mensaje del error habla de un solo candidato', async () => {
    const { cuentaRepository } = repositorio(false);
    const error = await cambiarEstadoCandidato({ idCandidato, activo: false }, { cuentaRepository }).catch((e) => e);
    expect(error).toBeInstanceOf(CandidatoIndividualNoEncontrado);
    expect(error.message).toBe('El candidato no existe.');
  });

  it('un identificador que no es UUID falla sin consultar', async () => {
    const { cuentaRepository, cambiar } = repositorio(true);
    await expect(cambiarEstadoCandidato({ idCandidato: 'abc', activo: false }, { cuentaRepository })).rejects.toBeInstanceOf(
      IdentificadorInvalido,
    );
    expect(cambiar).not.toHaveBeenCalled();
  });

  it('exige que activo sea booleano', async () => {
    const { cuentaRepository, cambiar } = repositorio(true);
    const error = await cambiarEstadoCandidato({ idCandidato }, { cuentaRepository }).catch((e) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect(error.camposFaltantes).toEqual(['activo']);
    expect(cambiar).not.toHaveBeenCalled();
  });
});

describe('HU-R2-005 · Reactivación de candidato', () => {
  it('cambia el estado a activo', async () => {
    const { cuentaRepository } = repositorio(true);
    const resultado = await cambiarEstadoCandidato({ idCandidato, activo: true }, { cuentaRepository });
    expect(resultado.activo).toBe(true);
  });
});
