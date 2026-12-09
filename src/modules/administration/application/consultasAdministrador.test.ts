import { describe, expect, it } from 'vitest';
import { AssessmentNoEncontrado, IdentificadorInvalido } from '../domain/errors.js';
import { listarAssessments, listarCandidatos, obtenerDetalleAssessment } from './consultasAdministrador.js';
import type { AssessmentDetalleBase, PreguntaDetalle, AdministradorConsultasRepository } from './ports.js';

const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';

function pregunta(orden: number, ocultos: boolean[]): PreguntaDetalle {
  return {
    id: `p-${orden}`,
    orden,
    titulo: 'Suma',
    descripcion: 'x',
    puntaje: 10,
    lenguajes: [{ id: 1, nombre: 'Java', plantillaCodigo: null }],
    casos: ocultos.map((esOculto, i) => ({ id: `c-${orden}-${i}`, orden: i + 1, entrada: '1', salidaEsperada: '2', esOculto })),
  };
}
function base(cantidadPreguntas: number, preguntas: PreguntaDetalle[]): AssessmentDetalleBase {
  return {
    id: idAssessment,
    nombre: 'Backend',
    descripcion: 'x',
    tiempoLimiteMin: 60,
    cantidadPreguntas,
    activo: true,
    preguntas,
    asignados: ['u-1'],
    tieneEnvios: true,
  };
}
const busquedasRecibidas: Array<string | undefined> = [];
function repositorioCon(detalle: AssessmentDetalleBase | null): AdministradorConsultasRepository {
  return {
    listarCandidatos: async (busqueda) => {
      busquedasRecibidas.push(busqueda);
      return [
        { id: 'u-1', nombre: 'Ana', correo: 'ana@ejemplo.com', activo: true, fechaCreacion: '2030-01-01T00:00:00.000Z', cantidadAssessmentsAsignados: 2, hash: 'secreto' } as never,
      ];
    },
    listarAssessments: async () => [
      { id: 'a-1', nombre: 'B', descripcion: 'x', tiempoLimiteMin: 30, cantidadPreguntas: 2, preguntasRegistradas: 1, completo: false, activo: true, tieneEnvios: true },
    ],
    obtenerAssessment: async () => detalle,
  };
}

describe('HU-R1-004 · Listado de assessments', () => {
  it('devuelve cada assessment con su conteo de preguntas registradas', async () => {
    const lista = await listarAssessments({ consultasRepository: repositorioCon(null) });
    expect(lista).toEqual([
      { id: 'a-1', nombre: 'B', descripcion: 'x', tiempoLimiteMin: 30, cantidadPreguntas: 2, preguntasRegistradas: 1, completo: false, activo: true, tieneEnvios: true },
    ]);
  });
});

describe('Listado de candidatos para el administrador', () => {
  it('expone solo los campos del contrato, sin datos de credenciales', async () => {
    const lista = await listarCandidatos({}, { consultasRepository: repositorioCon(null) });
    expect(lista).toEqual([
      { id: 'u-1', nombre: 'Ana', correo: 'ana@ejemplo.com', activo: true, fechaCreacion: '2030-01-01T00:00:00.000Z', cantidadAssessmentsAsignados: 2 },
    ]);
  });
});

describe('HU-R2-004 · Búsqueda de candidatos', () => {
  it('pasa el término recortado al repositorio', async () => {
    busquedasRecibidas.length = 0;
    await listarCandidatos({ busqueda: '  ana  ' }, { consultasRepository: repositorioCon(null) });
    expect(busquedasRecibidas).toEqual(['ana']);
  });

  it('un término vacío o solo de espacios equivale a no filtrar', async () => {
    busquedasRecibidas.length = 0;
    await listarCandidatos({ busqueda: '   ' }, { consultasRepository: repositorioCon(null) });
    await listarCandidatos({}, { consultasRepository: repositorioCon(null) });
    expect(busquedasRecibidas).toEqual([undefined, undefined]);
  });
});

describe('HU-R1-006 · Casos mínimos por pregunta (detalle del assessment)', () => {
  it('un assessment completo no tiene faltantes', async () => {
    const detalle = base(1, [pregunta(1, [false, true])]);
    const resultado = await obtenerDetalleAssessment(idAssessment, { consultasRepository: repositorioCon(detalle) });
    expect(resultado.faltantes).toEqual([]);
    expect(resultado.preguntas).toHaveLength(1);
    expect(resultado.asignados).toEqual(['u-1']);
  });

  it('conserva el indicador tieneEnvios del repositorio', async () => {
    const sinEnvios = { ...base(1, [pregunta(1, [false, true])]), tieneEnvios: false };
    expect((await obtenerDetalleAssessment(idAssessment, { consultasRepository: repositorioCon(sinEnvios) })).tieneEnvios).toBe(false);
    expect((await obtenerDetalleAssessment(idAssessment, { consultasRepository: repositorioCon(base(1, [])) })).tieneEnvios).toBe(true);
  });

  it('identifica la pregunta sin casos ocultos y las preguntas por registrar', async () => {
    const detalle = base(3, [pregunta(1, [false]), pregunta(2, [true])]);
    const resultado = await obtenerDetalleAssessment(idAssessment, { consultasRepository: repositorioCon(detalle) });
    expect(resultado.faltantes).toEqual([
      'Falta 1 pregunta por registrar (hay 2 de 3).',
      'La pregunta 1 no tiene casos de prueba ocultos.',
      'La pregunta 2 no tiene casos de prueba visibles.',
    ]);
  });

  it('rechaza un identificador que no es UUID', async () => {
    await expect(obtenerDetalleAssessment('no-es-uuid', { consultasRepository: repositorioCon(null) })).rejects.toBeInstanceOf(
      IdentificadorInvalido,
    );
  });

  it('lanza AssessmentNoEncontrado si no existe', async () => {
    await expect(obtenerDetalleAssessment(idAssessment, { consultasRepository: repositorioCon(null) })).rejects.toBeInstanceOf(
      AssessmentNoEncontrado,
    );
  });
});
