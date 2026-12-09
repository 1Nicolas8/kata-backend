import { describe, expect, it } from 'vitest';
import { AsignacionNoEncontrada, AssessmentFinalizado, AssessmentNoIniciado, TiempoAgotado } from '../domain/errors.js';
import type { AsignacionCandidato, PresentacionRepository } from './ports.js';
import { validarAccionEnTiempo } from './validarAccionEnTiempo.js';

const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const inicio = new Date('2030-01-01T10:00:00.000Z');
const en = (segundos: number) => () => new Date(inicio.getTime() + segundos * 1000);

function entorno(idEstado: number, propietario = idCandidato) {
  const finalizadas: string[] = [];
  const presentacionRepository: PresentacionRepository = {
    listarAsignaciones: async () => [],
    buscarAsignacion: async (id, candidato): Promise<AsignacionCandidato | null> =>
      candidato === propietario
        ? { id, idEstado, fechaInicio: idEstado === 1 ? null : inicio, nombre: 'n', descripcion: 'd', tiempoLimiteMin: 30, cantidadPreguntas: 1, fechaFin: null, assessmentActivo: true, grabacionAceptada: false }
        : null,
    listarPreguntas: async () => [],
    iniciar: async () => undefined,
    guardarUrlGrabacion: async () => undefined,
    finalizar: async (id) => {
      finalizadas.push(id);
    },
  };
  return { presentacionRepository, finalizadas };
}

describe('HU-R1-010 · Acciones fuera de tiempo', () => {
  it('permite ejecutar o enviar mientras queda tiempo', async () => {
    const { presentacionRepository } = entorno(2);
    await expect(validarAccionEnTiempo({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(1799) })).resolves.toEqual({ fechaInicio: inicio, tiempoLimiteMin: 30 });
  });

  it('rechaza con tiempo agotado y finaliza el assessment', async () => {
    const { presentacionRepository, finalizadas } = entorno(2);
    await expect(
      validarAccionEnTiempo({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(1800) }),
    ).rejects.toBeInstanceOf(TiempoAgotado);
    expect(finalizadas).toEqual([idAsignacion]);
  });

  it('rechaza si el assessment ya está finalizado', async () => {
    const { presentacionRepository } = entorno(3);
    await expect(
      validarAccionEnTiempo({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(10) }),
    ).rejects.toBeInstanceOf(AssessmentFinalizado);
  });

  it('rechaza si el assessment no se ha iniciado', async () => {
    const { presentacionRepository } = entorno(1);
    await expect(
      validarAccionEnTiempo({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(10) }),
    ).rejects.toBeInstanceOf(AssessmentNoIniciado);
  });

  it('una asignación ajena se trata como inexistente', async () => {
    const { presentacionRepository } = entorno(2, 'otro');
    await expect(
      validarAccionEnTiempo({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(10) }),
    ).rejects.toBeInstanceOf(AsignacionNoEncontrada);
  });
});
