import { describe, expect, it } from 'vitest';
import { IdentificadorInvalido } from '../../administration/domain/errors.js';
import { AsignacionNoEncontrada, AssessmentNoIniciado, ConfirmacionRequerida } from '../domain/errors.js';
import { finalizarAssessment } from './finalizarAssessment.js';
import type { AsignacionCandidato, PreguntaAsignada, PresentacionRepository } from './ports.js';

const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const inicio = new Date('2030-01-01T10:00:00.000Z');
const en = (segundos: number) => () => new Date(inicio.getTime() + segundos * 1000);

const pregunta = (id: string, respondida: boolean, puntajeObtenido: number): PreguntaAsignada => ({
  id, orden: 1, titulo: 't', descripcion: 'd', puntaje: 10, respondida, puntajeObtenido, lenguajes: [{ id: 1, plantillaCodigo: null }], casos: [],
});

function entorno(options: { idEstado?: number; segundos?: number; propietario?: string; preguntas?: PreguntaAsignada[]; fechaFinPrevia?: Date } = {}) {
  const { idEstado = 2, segundos = 600, propietario = idCandidato, fechaFinPrevia } = options;
  const preguntas = options.preguntas ?? [pregunta('p1', true, 6.5), pregunta('p2', true, 2)];
  const estado = { idEstado, fechaFin: fechaFinPrevia ?? null };
  const finalizaciones: Date[] = [];
  const presentacionRepository: PresentacionRepository = {
    listarAsignaciones: async () => [],
    buscarAsignacion: async (id, candidato): Promise<AsignacionCandidato | null> =>
      candidato === propietario
        ? {
            id, idEstado: estado.idEstado, fechaInicio: estado.idEstado === 1 ? null : inicio, fechaFin: estado.fechaFin,
            nombre: 'n', descripcion: 'd', tiempoLimiteMin: 30, cantidadPreguntas: preguntas.length, assessmentActivo: true, grabacionAceptada: false,
          }
        : null,
    listarPreguntas: async () => preguntas,
    iniciar: async () => undefined,
    guardarUrlGrabacion: async () => undefined,
    finalizar: async (_id, _c, fechaFin) => {
      finalizaciones.push(fechaFin);
      if (estado.idEstado === 2) {
        estado.idEstado = 3;
        estado.fechaFin = fechaFin;
      }
    },
  };
  return { dependencies: { presentacionRepository, clock: en(segundos) }, finalizaciones };
}

const solicitud = (extra: { confirmar?: boolean; idAsignacion?: string } = {}) => ({
  idAsignacion, idCandidato, confirmar: undefined as boolean | undefined, ...extra,
});

describe('HU-R1-014 · Finalización manual', () => {
  it('cambia el estado a Finalizada, registra la hora de finalización y devuelve el puntaje acumulado', async () => {
    const { dependencies, finalizaciones } = entorno();
    const r = await finalizarAssessment(solicitud(), dependencies);
    expect(finalizaciones).toEqual([new Date('2030-01-01T10:10:00.000Z')]);
    expect(r).toEqual({ estado: 'Finalizada', fechaFin: '2030-01-01T10:10:00.000Z', preguntasSinResponder: 0, puntajeAcumulado: 8.5 });
  });

  it('finalizar de nuevo no falla y conserva la fecha fin original', async () => {
    const { dependencies, finalizaciones } = entorno({ idEstado: 3, segundos: 900, fechaFinPrevia: new Date('2030-01-01T10:10:00.000Z') });
    const r = await finalizarAssessment(solicitud(), dependencies);
    expect(r.fechaFin).toBe('2030-01-01T10:10:00.000Z');
    expect(r.estado).toBe('Finalizada');
    expect(finalizaciones).toEqual([]);
  });

  it('con el tiempo vencido finaliza con la fecha límite, no con la hora actual', async () => {
    const { dependencies, finalizaciones } = entorno({ segundos: 3000 });
    const r = await finalizarAssessment(solicitud(), dependencies);
    expect(finalizaciones).toEqual([new Date('2030-01-01T10:30:00.000Z')]);
    expect(r.fechaFin).toBe('2030-01-01T10:30:00.000Z');
  });

  it('rechaza una asignación ajena como no encontrada y no finaliza', async () => {
    const { dependencies, finalizaciones } = entorno({ propietario: 'otro' });
    await expect(finalizarAssessment(solicitud(), dependencies)).rejects.toBeInstanceOf(AsignacionNoEncontrada);
    expect(finalizaciones).toEqual([]);
  });

  it('rechaza un identificador que no es UUID', async () => {
    const { dependencies } = entorno();
    await expect(finalizarAssessment(solicitud({ idAsignacion: 'no-es-uuid' }), dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
  });

  it('rechaza finalizar un assessment que aún no se inició', async () => {
    const { dependencies, finalizaciones } = entorno({ idEstado: 1 });
    await expect(finalizarAssessment(solicitud(), dependencies)).rejects.toBeInstanceOf(AssessmentNoIniciado);
    expect(finalizaciones).toEqual([]);
  });
});

describe('HU-R1-014 · Preguntas sin responder', () => {
  const conPendientes = () => [pregunta('p1', true, 6.5), pregunta('p2', false, 0), pregunta('p3', false, 0)];

  it('sin confirmación indica cuántas preguntas no ha respondido y no finaliza', async () => {
    const { dependencies, finalizaciones } = entorno({ preguntas: conPendientes() });
    const error = await finalizarAssessment(solicitud(), dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConfirmacionRequerida);
    expect((error as ConfirmacionRequerida).preguntasSinResponder).toBe(2);
    expect(finalizaciones).toEqual([]);
  });

  it('con confirmar=false tampoco finaliza', async () => {
    const { dependencies, finalizaciones } = entorno({ preguntas: conPendientes() });
    await expect(finalizarAssessment(solicitud({ confirmar: false }), dependencies)).rejects.toBeInstanceOf(ConfirmacionRequerida);
    expect(finalizaciones).toEqual([]);
  });

  it('si confirma, finaliza y las preguntas sin responder aportan puntaje cero', async () => {
    const { dependencies, finalizaciones } = entorno({ preguntas: conPendientes() });
    const r = await finalizarAssessment(solicitud({ confirmar: true }), dependencies);
    expect(finalizaciones).toHaveLength(1);
    expect(r.preguntasSinResponder).toBe(2);
    expect(r.puntajeAcumulado).toBe(6.5);
  });

  it('con el tiempo vencido y confirmado finaliza con la fecha límite', async () => {
    const { dependencies, finalizaciones } = entorno({ preguntas: conPendientes(), segundos: 3000 });
    const r = await finalizarAssessment(solicitud({ confirmar: true }), dependencies);
    expect(finalizaciones).toEqual([new Date('2030-01-01T10:30:00.000Z')]);
    expect(r.preguntasSinResponder).toBe(2);
  });
});
