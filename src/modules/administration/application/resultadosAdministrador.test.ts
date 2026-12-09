import { describe, expect, it, vi } from 'vitest';
import { AsignacionNoEncontrada, PreguntaNoEncontradaEnAsignacion } from '../../presentation/domain/errors.js';
import type { CierreAutomaticoRepository } from '../../presentation/application/ports.js';
import { EnvioNoEncontrado, IdentificadorInvalido } from '../domain/errors.js';
import type {
  EnvioDetalleFila,
  EnvioHistorialFila,
  ResultadoAsignacionFila,
  ResultadoDetalleFila,
  ResultadosAdministradorRepository,
} from './ports.js';
import {
  listarEnviosPregunta,
  listarResultados,
  obtenerDetalleResultado,
  obtenerEnvio,
} from './resultadosAdministrador.js';

const idAsignacion = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = 'a1b2c3d4-0000-4000-8000-000000000001';
const idPregunta = 'b1b2c3d4-0000-4000-8000-000000000002';
const idEnvio = 'c1b2c3d4-0000-4000-8000-000000000003';
const ahora = new Date('2030-01-01T10:00:00Z');

const cabecera: ResultadoAsignacionFila = {
  idAsignacion,
  candidato: { id: idCandidato, nombre: 'Ana', correo: 'ana@ejemplo.com' },
  assessment: { id: idAssessment, nombre: 'Backend' },
  idEstado: 3,
  fechaInicio: new Date('2030-01-01T09:00:00Z'),
  fechaFin: new Date('2030-01-01T09:30:00Z'),
  tiempoLimiteMin: 60,
  puntajeObtenido: 15,
  puntajeMaximo: 30,
  fechaAceptacionGrabacion: new Date('2030-01-01T08:59:30Z'),
  urlGrabacion: 'https://ph.example/replay/abc',
};

function armar(sobre: Partial<ResultadosAdministradorRepository> = {}) {
  const finalizarVencidos = vi.fn(async (_ahora: Date) => 0);
  const cierreAutomaticoRepository: CierreAutomaticoRepository = { finalizarVencidos };
  const resultadosRepository: ResultadosAdministradorRepository = {
    listarResultados: vi.fn(async () => [cabecera]),
    buscarResultado: vi.fn(async () => null),
    listarEnvios: vi.fn(async () => []),
    buscarEnvio: vi.fn(async () => null),
    ...sobre,
  };
  return { finalizarVencidos, dependencies: { resultadosRepository, cierreAutomaticoRepository, clock: () => ahora } };
}

describe('HU-R2-006 · Listado de resultados', () => {
  it('muestra por cada asignación el candidato, el assessment, el estado, el puntaje, el tiempo consumido y la fecha de finalización', async () => {
    const { dependencies } = armar();
    expect(await listarResultados({}, dependencies)).toEqual([
      {
        idAsignacion,
        candidato: { id: idCandidato, nombre: 'Ana', correo: 'ana@ejemplo.com' },
        assessment: { id: idAssessment, nombre: 'Backend' },
        estado: 'Finalizada',
        puntajeObtenido: 15,
        puntajeMaximo: 30,
        tiempoConsumidoSegundos: 1800,
        fechaFin: '2030-01-01T09:30:00.000Z',
        grabacion: { aceptadaEn: '2030-01-01T08:59:30.000Z', url: 'https://ph.example/replay/abc' },
      },
    ]);
  });

  it('antes de listar finaliza las asignaciones vencidas con el reloj actual', async () => {
    const { dependencies, finalizarVencidos } = armar();
    await listarResultados({}, dependencies);
    expect(finalizarVencidos).toHaveBeenCalledWith(ahora);
  });

  it('una asignación en curso no tiene fecha de fin y su tiempo consumido llega hasta ahora', async () => {
    const enCurso = { ...cabecera, idEstado: 2, fechaFin: null, fechaInicio: new Date('2030-01-01T09:40:00Z') };
    const { dependencies } = armar({ listarResultados: async () => [enCurso] });
    const [resultado] = await listarResultados({}, dependencies);
    expect(resultado).toMatchObject({ estado: 'En curso', fechaFin: null, tiempoConsumidoSegundos: 1200 });
  });

  it('una asignación en curso no supera el tiempo límite al calcular el tiempo consumido', async () => {
    const enCurso = { ...cabecera, idEstado: 2, fechaFin: null, fechaInicio: new Date('2030-01-01T07:00:00Z') };
    const { dependencies } = armar({ listarResultados: async () => [enCurso] });
    const [resultado] = await listarResultados({}, dependencies);
    expect(resultado?.tiempoConsumidoSegundos).toBe(3600);
  });
});

describe('Grabación de la sesión · resultados del administrador', () => {
  it('sin aceptación ni enlace la grabación llega con valores nulos', async () => {
    const sinGrabacion = { ...cabecera, fechaAceptacionGrabacion: null, urlGrabacion: null };
    const { dependencies } = armar({ listarResultados: async () => [sinGrabacion] });
    const [resultado] = await listarResultados({}, dependencies);
    expect(resultado?.grabacion).toEqual({ aceptadaEn: null, url: null });
  });

  it('el detalle de una asignación incluye la grabación', async () => {
    const { dependencies } = armar({ buscarResultado: async () => ({ cabecera, preguntas: [] }) });
    const detalle = await obtenerDetalleResultado(idAsignacion, dependencies);
    expect(detalle.grabacion).toEqual({ aceptadaEn: '2030-01-01T08:59:30.000Z', url: 'https://ph.example/replay/abc' });
  });
});

describe('HU-R2-006 · Filtro de resultados', () => {
  it('pasa al repositorio los filtros por assessment y por candidato combinados', async () => {
    const listar = vi.fn(async () => [cabecera]);
    const { dependencies } = armar({ listarResultados: listar });
    await listarResultados({ idAssessment, idCandidato }, dependencies);
    expect(listar).toHaveBeenCalledWith({ idAssessment, idCandidato });
  });

  it('un filtro que no es UUID falla sin consultar', async () => {
    const listar = vi.fn(async () => []);
    const { dependencies } = armar({ listarResultados: listar });
    await expect(listarResultados({ idAssessment: 'abc' }, dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    await expect(listarResultados({ idCandidato: 'abc' }, dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(listar).not.toHaveBeenCalled();
  });
});

describe('HU-R2-006 · Sin resultados', () => {
  it('devuelve una lista vacía cuando nadie ha presentado assessments', async () => {
    const { dependencies } = armar({ listarResultados: async () => [] });
    expect(await listarResultados({}, dependencies)).toEqual([]);
  });
});

describe('HU-R2-006 · Detalle por pregunta', () => {
  const detalle: ResultadoDetalleFila = {
    cabecera,
    preguntas: [
      { id: idPregunta, titulo: 'Suma', orden: 1, puntajeMaximo: 10, idLenguaje: 3, casosExitosos: 2, casosTotales: 3, puntajeObtenido: 6.67, cantidadEnvios: 4 },
      { id: 'p-2', titulo: 'Resta', orden: 2, puntajeMaximo: 20, idLenguaje: null, casosExitosos: 0, casosTotales: 5, puntajeObtenido: 0, cantidadEnvios: 0 },
    ],
  };

  it('muestra por pregunta el lenguaje del envío calificado, los casos exitosos sobre el total y el puntaje obtenido', async () => {
    const { dependencies } = armar({ buscarResultado: async () => detalle });
    const resultado = await obtenerDetalleResultado(idAsignacion, dependencies);
    expect(resultado.estado).toBe('Finalizada');
    expect(resultado.preguntas[0]).toEqual({
      id: idPregunta,
      titulo: 'Suma',
      orden: 1,
      puntajeMaximo: 10,
      lenguaje: { id: 3, nombre: 'Python' },
      casosExitosos: 2,
      casosTotales: 3,
      puntajeObtenido: 6.67,
      cantidadEnvios: 4,
      sinEnvios: false,
    });
  });

  it('HU-R2-007 · Pregunta sin envíos: se indica sinEnvios con puntaje 0 y sin lenguaje', async () => {
    const { dependencies } = armar({ buscarResultado: async () => detalle });
    const resultado = await obtenerDetalleResultado(idAsignacion, dependencies);
    expect(resultado.preguntas[1]).toMatchObject({ lenguaje: null, puntajeObtenido: 0, cantidadEnvios: 0, sinEnvios: true });
  });

  it('finaliza las vencidas antes de consultar', async () => {
    const { dependencies, finalizarVencidos } = armar({ buscarResultado: async () => detalle });
    await obtenerDetalleResultado(idAsignacion, dependencies);
    expect(finalizarVencidos).toHaveBeenCalledWith(ahora);
  });

  it('una asignación inexistente o no iniciada responde AsignacionNoEncontrada', async () => {
    const { dependencies } = armar();
    await expect(obtenerDetalleResultado(idAsignacion, dependencies)).rejects.toBeInstanceOf(AsignacionNoEncontrada);
  });

  it('un identificador que no es UUID falla sin consultar', async () => {
    const buscar = vi.fn(async () => null);
    const { dependencies } = armar({ buscarResultado: buscar });
    await expect(obtenerDetalleResultado('abc', dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(buscar).not.toHaveBeenCalled();
  });
});

describe('HU-R2-007 · Historial de envíos', () => {
  const detalle: ResultadoDetalleFila = {
    cabecera,
    preguntas: [{ id: idPregunta, titulo: 'Suma', orden: 1, puntajeMaximo: 10, idLenguaje: 3, casosExitosos: 2, casosTotales: 3, puntajeObtenido: 6.67, cantidadEnvios: 2 }],
  };
  const envios: EnvioHistorialFila[] = [
    { id: 'e-2', fechaEnvio: new Date('2030-01-01T09:20:00Z'), idLenguaje: 3, idEstado: 1, casosExitosos: 2, casosTotales: 3, puntajeObtenido: 6.67, esCalificado: true },
    { id: 'e-1', fechaEnvio: new Date('2030-01-01T09:10:00Z'), idLenguaje: 2, idEstado: 2, casosExitosos: 0, casosTotales: 3, puntajeObtenido: 0, esCalificado: false },
  ];

  it('lista todos los envíos con su fecha y resultado e identifica el envío calificado', async () => {
    const { dependencies } = armar({ buscarResultado: async () => detalle, listarEnvios: async () => envios });
    expect(await listarEnviosPregunta({ idAsignacion, idPregunta }, dependencies)).toEqual([
      { id: 'e-2', fechaEnvio: '2030-01-01T09:20:00.000Z', lenguaje: { id: 3, nombre: 'Python' }, estado: 'Calificado', casosExitosos: 2, casosTotales: 3, puntajeObtenido: 6.67, esCalificado: true },
      { id: 'e-1', fechaEnvio: '2030-01-01T09:10:00.000Z', lenguaje: { id: 2, nombre: 'JavaScript' }, estado: 'Error de compilación', casosExitosos: 0, casosTotales: 3, puntajeObtenido: 0, esCalificado: false },
    ]);
  });

  it('una pregunta sin envíos devuelve una lista vacía', async () => {
    const { dependencies } = armar({ buscarResultado: async () => detalle });
    expect(await listarEnviosPregunta({ idAsignacion, idPregunta }, dependencies)).toEqual([]);
  });

  it('una asignación inexistente responde AsignacionNoEncontrada', async () => {
    const { dependencies } = armar();
    await expect(listarEnviosPregunta({ idAsignacion, idPregunta }, dependencies)).rejects.toBeInstanceOf(AsignacionNoEncontrada);
  });

  it('una pregunta que no es del assessment responde PreguntaNoEncontradaEnAsignacion', async () => {
    const { dependencies } = armar({ buscarResultado: async () => detalle });
    await expect(
      listarEnviosPregunta({ idAsignacion, idPregunta: 'd1b2c3d4-0000-4000-8000-000000000009' }, dependencies),
    ).rejects.toBeInstanceOf(PreguntaNoEncontradaEnAsignacion);
  });

  it('identificadores que no son UUID fallan sin consultar', async () => {
    const { dependencies } = armar();
    await expect(listarEnviosPregunta({ idAsignacion: 'x', idPregunta }, dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    await expect(listarEnviosPregunta({ idAsignacion, idPregunta: 'x' }, dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
  });
});

describe('HU-R2-007 · Código calificado', () => {
  const envio: EnvioDetalleFila = {
    id: idEnvio,
    idAsignacion,
    idPregunta,
    codigoFuente: 'print(1)',
    idLenguaje: 3,
    idEstado: 1,
    fechaEnvio: new Date('2030-01-01T09:20:00Z'),
    salidaCompilacion: null,
    casosExitosos: 1,
    casosTotales: 2,
    puntajeObtenido: 5,
    casos: [
      { entrada: '1', salidaEsperada: '1', salidaObtenida: '1', exitoso: true, error: null, tiempoMs: 12, esOculto: false },
      { entrada: '2', salidaEsperada: '4', salidaObtenida: '2', exitoso: false, error: null, tiempoMs: 10, esOculto: true },
    ],
  };

  it('muestra el código con su lenguaje, fecha y resultado por caso, incluidos los ocultos', async () => {
    const { dependencies } = armar({ buscarEnvio: async () => envio });
    expect(await obtenerEnvio(idEnvio, dependencies)).toEqual({
      id: idEnvio,
      idAsignacion,
      idPregunta,
      codigoFuente: 'print(1)',
      lenguaje: { id: 3, nombre: 'Python' },
      fechaEnvio: '2030-01-01T09:20:00.000Z',
      estado: 'Calificado',
      salidaCompilacion: null,
      casosExitosos: 1,
      casosTotales: 2,
      puntajeObtenido: 5,
      casos: envio.casos,
    });
  });

  it('un envío inexistente responde EnvioNoEncontrado', async () => {
    const { dependencies } = armar();
    await expect(obtenerEnvio(idEnvio, dependencies)).rejects.toBeInstanceOf(EnvioNoEncontrado);
  });

  it('un identificador que no es UUID falla sin consultar', async () => {
    const buscar = vi.fn(async () => null);
    const { dependencies } = armar({ buscarEnvio: buscar });
    await expect(obtenerEnvio('abc', dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(buscar).not.toHaveBeenCalled();
  });
});
