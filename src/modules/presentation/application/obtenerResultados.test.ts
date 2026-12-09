import { describe, expect, it, vi } from 'vitest';
import { IdentificadorInvalido } from '../../administration/domain/errors.js';
import { AsignacionNoEncontrada, AssessmentNoFinalizado } from '../domain/errors.js';
import { obtenerResultados } from './obtenerResultados.js';
import type { AsignacionCandidato, PresentacionRepository, ResultadoRepository, ResultadoPregunta } from './ports.js';

const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const inicio = new Date('2030-01-01T10:00:00.000Z');
const fin = new Date('2030-01-01T10:20:30.000Z');

const pregunta = (id: string, orden: number, extra: Partial<ResultadoPregunta> = {}): ResultadoPregunta => ({
  id, orden, titulo: `Pregunta ${orden}`, puntaje: 10, respondida: true, casosExitosos: 2, casosTotales: 2, puntajeObtenido: 10, ...extra,
});

const en = (segundos: number) => () => new Date(inicio.getTime() + segundos * 1000);

function entorno(
  options: { idEstado?: number; propietario?: string; preguntas?: ResultadoPregunta[]; fechaFin?: Date | null; clock?: () => Date } = {},
) {
  const { propietario = idCandidato, clock = en(10) } = options;
  let { idEstado = 3, fechaFin = fin } = options;
  const finalizaciones: Array<[string, string, Date]> = [];
  const preguntas = options.preguntas ?? [pregunta('p1', 1), pregunta('p2', 2, { casosExitosos: 1, puntajeObtenido: 5 })];
  const consultas: Array<[string, string]> = [];
  const presentacionRepository = {
    buscarAsignacion: async (id, candidato): Promise<AsignacionCandidato | null> =>
      candidato === propietario
        ? { id, idEstado, fechaInicio: idEstado === 1 ? null : inicio, fechaFin, nombre: 'Algoritmos', descripcion: 'd', tiempoLimiteMin: 30, cantidadPreguntas: preguntas.length, assessmentActivo: true, grabacionAceptada: false }
        : null,
    finalizar: async (id: string, candidato: string, fecha: Date) => {
      finalizaciones.push([id, candidato, fecha]);
      idEstado = 3;
      fechaFin = fecha;
    },
  } as PresentacionRepository;
  const resultadoRepository: ResultadoRepository = {
    listarResultadosPreguntas: async (id, candidato) => {
      consultas.push([id, candidato]);
      return preguntas;
    },
  };
  return { dependencies: { presentacionRepository, resultadoRepository, clock }, consultas, finalizaciones };
}
const solicitud = (extra: { idAsignacion?: string } = {}) => ({ idAsignacion, idCandidato, ...extra });

describe('HU-R1-015 · Resumen de resultados', () => {
  it('muestra el puntaje obtenido sobre el máximo, las preguntas correctas e incorrectas y el tiempo consumido', async () => {
    const { dependencies } = entorno();
    const r = await obtenerResultados(solicitud(), dependencies);
    expect(r).toMatchObject({
      id: idAsignacion, nombre: 'Algoritmos', estado: 'Finalizada',
      fechaInicio: '2030-01-01T10:00:00.000Z', fechaFin: '2030-01-01T10:20:30.000Z', tiempoConsumidoSegundos: 1230,
      puntajeObtenido: 15, puntajeMaximo: 20, preguntasCorrectas: 1, preguntasIncorrectas: 1,
    });
  });

  it('solo está disponible para asignaciones finalizadas: Pendiente y En curso con tiempo vigente se rechazan', async () => {
    for (const idEstado of [1, 2]) {
      const { dependencies, consultas, finalizaciones } = entorno({ idEstado, fechaFin: null });
      await expect(obtenerResultados(solicitud(), dependencies)).rejects.toBeInstanceOf(AssessmentNoFinalizado);
      expect(consultas).toEqual([]);
      expect(finalizaciones).toEqual([]);
    }
  });

  it('Pendiente sigue rechazada aunque el reloj esté muy adelantado', async () => {
    const { dependencies, finalizaciones } = entorno({ idEstado: 1, fechaFin: null, clock: en(100_000) });
    await expect(obtenerResultados(solicitud(), dependencies)).rejects.toBeInstanceOf(AssessmentNoFinalizado);
    expect(finalizaciones).toEqual([]);
  });

  it('rechaza una asignación ajena como no encontrada', async () => {
    const { dependencies } = entorno({ propietario: 'otro' });
    await expect(obtenerResultados(solicitud(), dependencies)).rejects.toBeInstanceOf(AsignacionNoEncontrada);
  });

  it('rechaza un identificador que no es UUID sin consultar', async () => {
    const { dependencies, consultas } = entorno();
    await expect(obtenerResultados(solicitud({ idAsignacion: 'no-es-uuid' }), dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(consultas).toEqual([]);
  });

  it('consulta las preguntas una sola vez con la asignación y el candidato de la sesión', async () => {
    const { dependencies, consultas } = entorno();
    await obtenerResultados(solicitud(), dependencies);
    expect(consultas).toEqual([[idAsignacion, idCandidato]]);
  });
});

describe('HU-R1-015 · Criterio de pregunta correcta', () => {
  it('es correcta la pregunta cuyo último envío aprobó todos los casos; las demás, incluidas las no respondidas, son incorrectas', async () => {
    const { dependencies } = entorno({
      preguntas: [
        pregunta('p1', 1),
        pregunta('p2', 2, { casosExitosos: 1, puntajeObtenido: 5 }),
        pregunta('p3', 3, { respondida: false, casosExitosos: 0, casosTotales: 2, puntajeObtenido: 0 }),
        pregunta('p4', 4, { casosExitosos: 0, casosTotales: 0, puntajeObtenido: 0 }),
      ],
    });
    const r = await obtenerResultados(solicitud(), dependencies);
    expect(r.preguntas.map((p) => p.correcta)).toEqual([true, false, false, false]);
    expect(r.preguntasCorrectas).toBe(1);
    expect(r.preguntasIncorrectas).toBe(3);
  });
});

describe('HU-R1-015 · Detalle por pregunta', () => {
  it('muestra para cada pregunta los casos exitosos sobre el total, el porcentaje y el puntaje obtenido, ordenadas', async () => {
    const { dependencies } = entorno({
      preguntas: [
        pregunta('p2', 2, { casosExitosos: 1, casosTotales: 4, puntajeObtenido: 2.5 }),
        pregunta('p1', 1, { respondida: false, casosExitosos: 0, casosTotales: 3, puntajeObtenido: 0 }),
      ],
    });
    const r = await obtenerResultados(solicitud(), dependencies);
    expect(r.preguntas).toEqual([
      { id: 'p1', orden: 1, titulo: 'Pregunta 1', estado: 'Sin responder', correcta: false, casosExitosos: 0, casosTotales: 3, porcentajeCasosExitosos: 0, puntaje: 10, puntajeObtenido: 0 },
      { id: 'p2', orden: 2, titulo: 'Pregunta 2', estado: 'Respondida', correcta: false, casosExitosos: 1, casosTotales: 4, porcentajeCasosExitosos: 25, puntaje: 10, puntajeObtenido: 2.5 },
    ]);
    expect(r.puntajeObtenido).toBe(2.5);
  });

  it('HU-R1-006 · Caso de prueba oculto: el resultado completo no contiene entradas ni salidas de casos', async () => {
    const { dependencies } = entorno();
    const texto = JSON.stringify(await obtenerResultados(solicitud(), dependencies));
    expect(texto).not.toContain('SECRETO');
    expect(texto).not.toMatch(/entrada|salida|codigo/i);
  });
});

describe('HU-R1-015 · Resultados de un assessment vencido que el cierre automático aún no procesó', () => {
  const limite = new Date('2030-01-01T10:30:00.000Z');

  it('a un segundo del final sigue En curso: se rechaza y no se finaliza', async () => {
    const { dependencies, finalizaciones } = entorno({ idEstado: 2, fechaFin: null, clock: en(1799) });
    await expect(obtenerResultados(solicitud(), dependencies)).rejects.toBeInstanceOf(AssessmentNoFinalizado);
    expect(finalizaciones).toEqual([]);
  });

  it('vencida hace un segundo: finaliza con fecha fin igual al límite y devuelve los resultados', async () => {
    const { dependencies, finalizaciones } = entorno({ idEstado: 2, fechaFin: null, clock: en(1801) });
    const r = await obtenerResultados(solicitud(), dependencies);
    expect(finalizaciones).toEqual([[idAsignacion, idCandidato, limite]]);
    expect(r).toMatchObject({ estado: 'Finalizada', fechaFin: limite.toISOString(), tiempoConsumidoSegundos: 1800 });
  });

  it('justo en el límite: se considera vencida y finaliza', async () => {
    const { dependencies, finalizaciones } = entorno({ idEstado: 2, fechaFin: null, clock: en(1800) });
    const r = await obtenerResultados(solicitud(), dependencies);
    expect(finalizaciones).toEqual([[idAsignacion, idCandidato, limite]]);
    expect(r.fechaFin).toBe(limite.toISOString());
  });

  it('dos consultas seguidas no cambian la fecha fin', async () => {
    const clock = vi.fn(en(1801));
    const { dependencies, finalizaciones } = entorno({ idEstado: 2, fechaFin: null, clock });
    const primera = await obtenerResultados(solicitud(), dependencies);
    clock.mockImplementation(en(5000));
    const segunda = await obtenerResultados(solicitud(), dependencies);
    expect(finalizaciones).toHaveLength(1);
    expect(segunda.fechaFin).toBe(primera.fechaFin);
    expect(segunda.fechaFin).toBe(limite.toISOString());
  });
});
