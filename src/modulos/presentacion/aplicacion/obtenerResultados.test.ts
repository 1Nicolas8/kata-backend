import { describe, expect, it } from 'vitest';
import { IdentificadorInvalido } from '../../administracion/dominio/errores.js';
import { AsignacionNoEncontrada, AssessmentNoFinalizado } from '../dominio/errores.js';
import { obtenerResultados } from './obtenerResultados.js';
import type { AsignacionCandidato, RepositorioPresentacion, RepositorioResultados, ResultadoPregunta } from './puertos.js';

const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const inicio = new Date('2030-01-01T10:00:00.000Z');
const fin = new Date('2030-01-01T10:20:30.000Z');

const pregunta = (id: string, orden: number, extra: Partial<ResultadoPregunta> = {}): ResultadoPregunta => ({
  id, orden, titulo: `Pregunta ${orden}`, puntaje: 10, respondida: true, casosExitosos: 2, casosTotales: 2, puntajeObtenido: 10, ...extra,
});

function entorno(opciones: { idEstado?: number; propietario?: string; preguntas?: ResultadoPregunta[]; fechaFin?: Date | null } = {}) {
  const { idEstado = 3, propietario = idCandidato, fechaFin = fin } = opciones;
  const preguntas = opciones.preguntas ?? [pregunta('p1', 1), pregunta('p2', 2, { casosExitosos: 1, puntajeObtenido: 5 })];
  const consultas: Array<[string, string]> = [];
  const repositorioPresentacion = {
    buscarAsignacion: async (id, candidato): Promise<AsignacionCandidato | null> =>
      candidato === propietario
        ? { id, idEstado, fechaInicio: idEstado === 1 ? null : inicio, fechaFin, nombre: 'Algoritmos', descripcion: 'd', tiempoLimiteMin: 30, cantidadPreguntas: preguntas.length }
        : null,
  } as RepositorioPresentacion;
  const repositorioResultados: RepositorioResultados = {
    listarResultadosPreguntas: async (id, candidato) => {
      consultas.push([id, candidato]);
      return preguntas;
    },
  };
  return { dependencias: { repositorioPresentacion, repositorioResultados }, consultas };
}
const solicitud = (extra: { idAsignacion?: string } = {}) => ({ idAsignacion, idCandidato, ...extra });

describe('HU-R1-015 · Resumen de resultados', () => {
  it('muestra el puntaje obtenido sobre el máximo, las preguntas correctas e incorrectas y el tiempo consumido', async () => {
    const { dependencias } = entorno();
    const r = await obtenerResultados(solicitud(), dependencias);
    expect(r).toMatchObject({
      id: idAsignacion, nombre: 'Algoritmos', estado: 'Finalizada',
      fechaInicio: '2030-01-01T10:00:00.000Z', fechaFin: '2030-01-01T10:20:30.000Z', tiempoConsumidoSegundos: 1230,
      puntajeObtenido: 15, puntajeMaximo: 20, preguntasCorrectas: 1, preguntasIncorrectas: 1,
    });
  });

  it('solo está disponible para asignaciones finalizadas: Pendiente y En curso se rechazan', async () => {
    for (const idEstado of [1, 2]) {
      const { dependencias, consultas } = entorno({ idEstado });
      await expect(obtenerResultados(solicitud(), dependencias)).rejects.toBeInstanceOf(AssessmentNoFinalizado);
      expect(consultas).toEqual([]);
    }
  });

  it('rechaza una asignación ajena como no encontrada', async () => {
    const { dependencias } = entorno({ propietario: 'otro' });
    await expect(obtenerResultados(solicitud(), dependencias)).rejects.toBeInstanceOf(AsignacionNoEncontrada);
  });

  it('rechaza un identificador que no es UUID sin consultar', async () => {
    const { dependencias, consultas } = entorno();
    await expect(obtenerResultados(solicitud({ idAsignacion: 'no-es-uuid' }), dependencias)).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(consultas).toEqual([]);
  });

  it('consulta las preguntas una sola vez con la asignación y el candidato de la sesión', async () => {
    const { dependencias, consultas } = entorno();
    await obtenerResultados(solicitud(), dependencias);
    expect(consultas).toEqual([[idAsignacion, idCandidato]]);
  });
});

describe('HU-R1-015 · Criterio de pregunta correcta', () => {
  it('es correcta la pregunta cuyo último envío aprobó todos los casos; las demás, incluidas las no respondidas, son incorrectas', async () => {
    const { dependencias } = entorno({
      preguntas: [
        pregunta('p1', 1),
        pregunta('p2', 2, { casosExitosos: 1, puntajeObtenido: 5 }),
        pregunta('p3', 3, { respondida: false, casosExitosos: 0, casosTotales: 2, puntajeObtenido: 0 }),
        pregunta('p4', 4, { casosExitosos: 0, casosTotales: 0, puntajeObtenido: 0 }),
      ],
    });
    const r = await obtenerResultados(solicitud(), dependencias);
    expect(r.preguntas.map((p) => p.correcta)).toEqual([true, false, false, false]);
    expect(r.preguntasCorrectas).toBe(1);
    expect(r.preguntasIncorrectas).toBe(3);
  });
});

describe('HU-R1-015 · Detalle por pregunta', () => {
  it('muestra para cada pregunta los casos exitosos sobre el total, el porcentaje y el puntaje obtenido, ordenadas', async () => {
    const { dependencias } = entorno({
      preguntas: [
        pregunta('p2', 2, { casosExitosos: 1, casosTotales: 4, puntajeObtenido: 2.5 }),
        pregunta('p1', 1, { respondida: false, casosExitosos: 0, casosTotales: 3, puntajeObtenido: 0 }),
      ],
    });
    const r = await obtenerResultados(solicitud(), dependencias);
    expect(r.preguntas).toEqual([
      { id: 'p1', orden: 1, titulo: 'Pregunta 1', estado: 'Sin responder', correcta: false, casosExitosos: 0, casosTotales: 3, porcentajeCasosExitosos: 0, puntaje: 10, puntajeObtenido: 0 },
      { id: 'p2', orden: 2, titulo: 'Pregunta 2', estado: 'Respondida', correcta: false, casosExitosos: 1, casosTotales: 4, porcentajeCasosExitosos: 25, puntaje: 10, puntajeObtenido: 2.5 },
    ]);
    expect(r.puntajeObtenido).toBe(2.5);
  });

  it('HU-R1-006 · Caso de prueba oculto: el resultado completo no contiene entradas ni salidas de casos', async () => {
    const { dependencias } = entorno();
    const texto = JSON.stringify(await obtenerResultados(solicitud(), dependencias));
    expect(texto).not.toContain('SECRETO');
    expect(texto).not.toMatch(/entrada|salida|codigo/i);
  });
});
