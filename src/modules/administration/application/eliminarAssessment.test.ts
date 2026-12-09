import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { AssessmentConEnvios, AssessmentNoEncontrado, IdentificadorInvalido } from '../domain/errors.js';
import { cambiarEstadoAssessment } from './cambiarEstadoAssessment.js';
import { eliminarAssessment } from './eliminarAssessment.js';
import type { AssessmentRepository } from './ports.js';

const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';

function preparar() {
  const eliminar = vi.fn(async () => undefined);
  const cambiarEstado = vi.fn(async (id: string, activo: boolean) => ({
    id,
    nombre: 'n',
    descripcion: 'd',
    tiempoLimiteMin: 10,
    cantidadPreguntas: 1,
    activo,
  }));
  const assessmentRepository: AssessmentRepository = {
    crear: vi.fn(),
    crearCompleto: vi.fn(),
    actualizarCompleto: vi.fn(),
    actualizar: vi.fn(),
    eliminar,
    cambiarEstado,
  };
  return { eliminar, cambiarEstado, dependencies: { assessmentRepository } };
}

describe('HU-R2-002 · Eliminación de assessment', () => {
  it('elimina el assessment por su identificador', async () => {
    const { dependencies, eliminar } = preparar();
    await eliminarAssessment({ idAssessment }, dependencies);
    expect(eliminar).toHaveBeenCalledWith(idAssessment);
  });

  it('rechaza un identificador inválido sin eliminar', async () => {
    const { dependencies, eliminar } = preparar();
    await expect(eliminarAssessment({ idAssessment: 'x' }, dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(eliminar).not.toHaveBeenCalled();
  });

  it('propaga que el assessment no existe', async () => {
    const { dependencies, eliminar } = preparar();
    eliminar.mockRejectedValueOnce(new AssessmentNoEncontrado());
    await expect(eliminarAssessment({ idAssessment }, dependencies)).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });
});

describe('HU-R2-002 · Desactivación de assessment con envíos', () => {
  it('propaga que no puede eliminarse y el mensaje ofrece desactivarlo', async () => {
    const { dependencies, eliminar } = preparar();
    eliminar.mockRejectedValueOnce(new AssessmentConEnvios('eliminar'));
    const error = await eliminarAssessment({ idAssessment }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AssessmentConEnvios);
    expect((error as Error).message).toMatch(/desactiv/i);
  });

  it.each([true, false])('cambia el estado activo a %s', async (activo) => {
    const { dependencies, cambiarEstado } = preparar();
    const resultado = await cambiarEstadoAssessment({ idAssessment, activo }, dependencies);
    expect(cambiarEstado).toHaveBeenCalledWith(idAssessment, activo);
    expect(resultado.activo).toBe(activo);
  });

  it.each([undefined, 'si'] as const)('exige un valor booleano de activo (%s)', async (activo) => {
    const { dependencies, cambiarEstado } = preparar();
    const error = await cambiarEstadoAssessment({ idAssessment, activo: activo as unknown as boolean }, dependencies).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect(cambiarEstado).not.toHaveBeenCalled();
  });

  it('rechaza un identificador inválido al cambiar el estado', async () => {
    const { dependencies } = preparar();
    await expect(cambiarEstadoAssessment({ idAssessment: 'x', activo: false }, dependencies)).rejects.toBeInstanceOf(
      IdentificadorInvalido,
    );
  });
});
