import { describe, expect, it } from 'vitest';
import { listarAsignaciones } from './listarAsignaciones.js';
import type { AsignacionCandidato, PresentacionRepository } from './ports.js';

const ahora = new Date('2030-01-01T10:00:00Z');
const base: Omit<AsignacionCandidato, 'id' | 'idEstado' | 'fechaInicio'> = {
  nombre: 'Algoritmos',
  descripcion: 'Prueba de algoritmos',
  tiempoLimiteMin: 30,
  cantidadPreguntas: 3,
  fechaFin: null,
  assessmentActivo: true,
  grabacionAceptada: false,
};

function repository(porCandidato: Record<string, AsignacionCandidato[]>, consultados: string[] = []): PresentacionRepository {
  return {
    listarAsignaciones: async (idCandidato) => {
      consultados.push(idCandidato);
      return porCandidato[idCandidato] ?? [];
    },
    buscarAsignacion: async () => null,
    listarPreguntas: async () => [],
    iniciar: async () => undefined,
    guardarUrlGrabacion: async () => undefined,
    finalizar: async () => undefined,
  };
}

describe('HU-R1-008 · Listado de assessments asignados', () => {
  it('muestra nombre, descripción, tiempo límite, cantidad de preguntas y estado', async () => {
    const presentacionRepository = repository({
      c1: [
        { ...base, id: 'a1', idEstado: 1, fechaInicio: null },
        { ...base, id: 'a2', idEstado: 2, fechaInicio: new Date('2030-01-01T09:50:00Z') },
        { ...base, id: 'a3', idEstado: 3, fechaInicio: new Date('2029-12-31T09:00:00Z') },
      ],
    });
    const resultado = await listarAsignaciones({ idCandidato: 'c1' }, { presentacionRepository, clock: () => ahora });
    expect(resultado.mensaje).toBeUndefined();
    expect(resultado.asignaciones).toEqual([
      { id: 'a1', nombre: 'Algoritmos', descripcion: 'Prueba de algoritmos', tiempoLimiteMin: 30, cantidadPreguntas: 3, estado: 'Pendiente' },
      { id: 'a2', nombre: 'Algoritmos', descripcion: 'Prueba de algoritmos', tiempoLimiteMin: 30, cantidadPreguntas: 3, estado: 'En curso' },
      { id: 'a3', nombre: 'Algoritmos', descripcion: 'Prueba de algoritmos', tiempoLimiteMin: 30, cantidadPreguntas: 3, estado: 'Finalizada' },
    ]);
  });
});

describe('HU-R1-008 · Sin assessments asignados', () => {
  it('devuelve lista vacía con un mensaje indicando que no tiene evaluaciones asignadas', async () => {
    const resultado = await listarAsignaciones(
      { idCandidato: 'c1' },
      { presentacionRepository: repository({}), clock: () => ahora },
    );
    expect(resultado.asignaciones).toEqual([]);
    expect(resultado.mensaje).toBe('No tienes evaluaciones asignadas.');
  });
});

describe('HU-R1-008 · Solo assessments propios', () => {
  it('consulta únicamente por el candidato de la sesión', async () => {
    const consultados: string[] = [];
    const presentacionRepository = repository(
      { c1: [{ ...base, id: 'a1', idEstado: 1, fechaInicio: null }], c2: [{ ...base, id: 'a2', idEstado: 1, fechaInicio: null }] },
      consultados,
    );
    const resultado = await listarAsignaciones({ idCandidato: 'c1' }, { presentacionRepository, clock: () => ahora });
    expect(consultados).toEqual(['c1']);
    expect(resultado.asignaciones.map((a) => a.id)).toEqual(['a1']);
  });
});

describe('HU-R1-010 · Tiempo agotado (listado)', () => {
  it('un assessment En curso con el tiempo vencido se muestra Finalizada', async () => {
    const presentacionRepository = repository({
      c1: [{ ...base, id: 'a1', idEstado: 2, fechaInicio: new Date('2030-01-01T09:00:00Z') }],
    });
    const resultado = await listarAsignaciones({ idCandidato: 'c1' }, { presentacionRepository, clock: () => ahora });
    expect(resultado.asignaciones[0]!.estado).toBe('Finalizada');
  });
});

describe('HU-R2-002 · Asignaciones pendientes de un assessment desactivado', () => {
  const inactivo = { ...base, assessmentActivo: false };

  it('no muestra el assessment desactivado que el candidato aún no inició', async () => {
    const presentacionRepository = repository({
      c1: [
        { ...inactivo, id: 'a1', idEstado: 1, fechaInicio: null },
        { ...base, id: 'a2', idEstado: 1, fechaInicio: null },
      ],
    });
    const resultado = await listarAsignaciones({ idCandidato: 'c1' }, { presentacionRepository, clock: () => ahora });
    expect(resultado.asignaciones.map((a) => a.id)).toEqual(['a2']);
  });

  it('sigue mostrando los desactivados ya iniciados o finalizados', async () => {
    const presentacionRepository = repository({
      c1: [
        { ...inactivo, id: 'a1', idEstado: 2, fechaInicio: new Date('2030-01-01T09:50:00Z') },
        { ...inactivo, id: 'a2', idEstado: 3, fechaInicio: new Date('2029-12-31T09:00:00Z') },
      ],
    });
    const resultado = await listarAsignaciones({ idCandidato: 'c1' }, { presentacionRepository, clock: () => ahora });
    expect(resultado.asignaciones.map((a) => [a.id, a.estado])).toEqual([
      ['a1', 'En curso'],
      ['a2', 'Finalizada'],
    ]);
  });

  it('si solo quedan desactivados pendientes, responde lista vacía con el mensaje de sin asignaciones', async () => {
    const presentacionRepository = repository({ c1: [{ ...inactivo, id: 'a1', idEstado: 1, fechaInicio: null }] });
    const resultado = await listarAsignaciones({ idCandidato: 'c1' }, { presentacionRepository, clock: () => ahora });
    expect(resultado).toEqual({ asignaciones: [], mensaje: 'No tienes evaluaciones asignadas.' });
  });
});
