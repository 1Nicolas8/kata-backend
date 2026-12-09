import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { CANTIDAD_PREGUNTAS_MAXIMA, TIEMPO_LIMITE_MAXIMO_MIN } from '../domain/assessment.js';
import {
  CantidadPreguntasInconsistente,
  LenguajeNoPermitido,
  NombreAssessmentInvalido,
  PlantillaDemasiadoLarga,
  PlantillaInvalida,
  PreguntaIncompleta,
  TituloPreguntaInvalido,
  ValoresNumericosInvalidos,
} from '../domain/errors.js';
import { LONGITUD_MAXIMA_PLANTILLA } from '../domain/pregunta.js';
import { crearAssessment, type SolicitudAssessment } from './crearAssessment.js';
import type { NuevoAssessment, NuevoAssessmentCompleto, AssessmentRepository } from './ports.js';

function preparar() {
  const crear = vi.fn(async (nuevo: NuevoAssessment) => ({
    id: 'a-1',
    nombre: nuevo.nombre,
    descripcion: nuevo.descripcion,
    tiempoLimiteMin: nuevo.tiempoLimiteMin,
    cantidadPreguntas: nuevo.cantidadPreguntas,
    activo: true,
  }));
  const crearCompleto = vi.fn(async (nuevo: NuevoAssessmentCompleto) => ({
    id: 'a-1',
    nombre: nuevo.nombre,
    descripcion: nuevo.descripcion,
    tiempoLimiteMin: nuevo.tiempoLimiteMin,
    cantidadPreguntas: nuevo.cantidadPreguntas,
    activo: true,
    preguntas: nuevo.preguntas.map((_p, i) => ({ id: `p-${i + 1}`, orden: i + 1 })),
  }));
  const assessmentRepository: AssessmentRepository = { crear, crearCompleto, actualizar: vi.fn(), eliminar: vi.fn(), cambiarEstado: vi.fn(), actualizarCompleto: vi.fn() };
  return { crear, crearCompleto, dependencies: { assessmentRepository } };
}

const valida: SolicitudAssessment = {
  nombre: 'Evaluación Java',
  descripcion: 'Prueba de lógica',
  tiempoLimiteMin: 60,
  cantidadPreguntas: 3,
  creadoPor: 'u-1',
};

describe('HU-R1-004 · Creación de assessment', () => {
  it('crea el assessment activo y lo devuelve con su identificador', async () => {
    const { dependencies, crear } = preparar();
    const resultado = await crearAssessment(valida, dependencies);
    expect(resultado).toEqual({
      id: 'a-1',
      nombre: 'Evaluación Java',
      descripcion: 'Prueba de lógica',
      tiempoLimiteMin: 60,
      cantidadPreguntas: 3,
      activo: true,
    });
    expect(crear).toHaveBeenCalledWith({
      nombre: 'Evaluación Java',
      descripcion: 'Prueba de lógica',
      tiempoLimiteMin: 60,
      cantidadPreguntas: 3,
      creadoPor: 'u-1',
    });
  });

  it('guarda el nombre y la descripción sin espacios en los extremos', async () => {
    const { dependencies, crear } = preparar();
    await crearAssessment({ ...valida, nombre: '  Evaluación Java ', descripcion: ' Lógica  ' }, dependencies);
    expect(crear.mock.calls[0]![0]).toMatchObject({ nombre: 'Evaluación Java', descripcion: 'Lógica' });
  });
});

describe('HU-R1-004 · Campos obligatorios', () => {
  it.each([
    ['nombre ausente', { nombre: undefined }, ['nombre']],
    ['nombre vacío', { nombre: '   ' }, ['nombre']],
    ['descripción ausente', { descripcion: undefined }, ['descripcion']],
    ['tiempo límite ausente', { tiempoLimiteMin: undefined }, ['tiempoLimiteMin']],
    ['cantidad de preguntas ausente', { cantidadPreguntas: undefined }, ['cantidadPreguntas']],
    [
      'todos ausentes',
      { nombre: undefined, descripcion: undefined, tiempoLimiteMin: undefined, cantidadPreguntas: undefined },
      ['nombre', 'descripcion', 'tiempoLimiteMin', 'cantidadPreguntas'],
    ],
  ])('%s falla con CamposObligatorios y no guarda nada', async (_nombre, cambio, campos) => {
    const { dependencies, crear } = preparar();
    const error = await crearAssessment({ ...valida, ...cambio }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(campos);
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('HU-R1-004 · Valores numéricos inválidos', () => {
  it.each([
    ['tiempo límite cero', { tiempoLimiteMin: 0 }, ['tiempoLimiteMin']],
    ['tiempo límite negativo', { tiempoLimiteMin: -5 }, ['tiempoLimiteMin']],
    ['cantidad de preguntas cero', { cantidadPreguntas: 0 }, ['cantidadPreguntas']],
    ['cantidad de preguntas negativa', { cantidadPreguntas: -1 }, ['cantidadPreguntas']],
    ['tiempo límite no entero', { tiempoLimiteMin: 1.5 }, ['tiempoLimiteMin']],
    ['cantidad de preguntas no numérica', { cantidadPreguntas: Number.NaN }, ['cantidadPreguntas']],
    ['ambos inválidos', { tiempoLimiteMin: 0, cantidadPreguntas: -2 }, ['tiempoLimiteMin', 'cantidadPreguntas']],
  ])('%s falla con ValoresNumericosInvalidos y no guarda nada', async (_nombre, cambio, campos) => {
    const { dependencies, crear } = preparar();
    const error = await crearAssessment({ ...valida, ...cambio }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValoresNumericosInvalidos);
    expect((error as ValoresNumericosInvalidos).campos).toEqual(campos);
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('HU-R1-004 · Tope de valores numéricos', () => {
  it('fija los máximos en 600 minutos y 50 preguntas', () => {
    expect(TIEMPO_LIMITE_MAXIMO_MIN).toBe(600);
    expect(CANTIDAD_PREGUNTAS_MAXIMA).toBe(50);
  });

  it('acepta el tiempo límite y la cantidad de preguntas máximos', async () => {
    const { dependencies, crear } = preparar();
    await crearAssessment(
      { ...valida, tiempoLimiteMin: TIEMPO_LIMITE_MAXIMO_MIN, cantidadPreguntas: CANTIDAD_PREGUNTAS_MAXIMA },
      dependencies,
    );
    expect(crear).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['tiempo límite máximo + 1', { tiempoLimiteMin: TIEMPO_LIMITE_MAXIMO_MIN + 1 }, ['tiempoLimiteMin']],
    ['tiempo límite que desborda smallint', { tiempoLimiteMin: 32768 }, ['tiempoLimiteMin']],
    ['cantidad de preguntas máximo + 1', { cantidadPreguntas: CANTIDAD_PREGUNTAS_MAXIMA + 1 }, ['cantidadPreguntas']],
    ['cantidad de preguntas que desborda smallint', { cantidadPreguntas: 32768 }, ['cantidadPreguntas']],
    [
      'ambos por encima del máximo',
      { tiempoLimiteMin: TIEMPO_LIMITE_MAXIMO_MIN + 1, cantidadPreguntas: CANTIDAD_PREGUNTAS_MAXIMA + 1 },
      ['tiempoLimiteMin', 'cantidadPreguntas'],
    ],
  ])('%s falla con ValoresNumericosInvalidos y no guarda nada', async (_nombre, cambio, campos) => {
    const { dependencies, crear } = preparar();
    const error = await crearAssessment({ ...valida, ...cambio }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValoresNumericosInvalidos);
    expect((error as ValoresNumericosInvalidos).campos).toEqual(campos);
    expect((error as ValoresNumericosInvalidos).message).toContain('máximo');
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('HU-R1-004 · Nombre demasiado largo', () => {
  it('un nombre de más de 150 caracteres falla con NombreAssessmentInvalido', async () => {
    const { dependencies, crear } = preparar();
    await expect(
      crearAssessment({ ...valida, nombre: 'n'.repeat(151) }, dependencies),
    ).rejects.toThrow(NombreAssessmentInvalido);
    expect(crear).not.toHaveBeenCalled();
    await expect(crearAssessment({ ...valida, nombre: 'n'.repeat(150) }, dependencies)).resolves.toBeDefined();
  });
});

const casos = [
  { entrada: '1 2', salidaEsperada: '3', esOculto: false },
  { salidaEsperada: '0', esOculto: true },
];
const preguntaValida = {
  titulo: '  Suma  ',
  descripcion: 'Suma dos números',
  puntaje: 10,
  lenguajes: [{ id: 1, plantillaCodigo: '  class Main {}  ' }, { id: 3 }],
  casos,
};
const completa = { ...valida, cantidadPreguntas: undefined, preguntas: [preguntaValida, { ...preguntaValida, titulo: 'Resta' }] };

describe('HU-R1-004 · Creación completa del assessment', () => {
  it('guarda todo en una sola operación con los datos normalizados y devuelve ids y orden de las preguntas', async () => {
    const { dependencies, crear, crearCompleto } = preparar();
    const resultado = await crearAssessment(completa, dependencies);
    expect(crear).not.toHaveBeenCalled();
    expect(crearCompleto).toHaveBeenCalledTimes(1);
    expect(crearCompleto.mock.calls[0]?.[0]).toEqual({
      nombre: 'Evaluación Java',
      descripcion: 'Prueba de lógica',
      tiempoLimiteMin: 60,
      cantidadPreguntas: 2,
      creadoPor: 'u-1',
      preguntas: [
        {
          titulo: 'Suma',
          descripcion: 'Suma dos números',
          puntaje: 10,
          lenguajes: [{ id: 1, plantillaCodigo: '  class Main {}  ' }, { id: 3, plantillaCodigo: null }],
          casos: [
            { entrada: '1 2', salidaEsperada: '3', esOculto: false },
            { entrada: '', salidaEsperada: '0', esOculto: true },
          ],
        },
        expect.objectContaining({ titulo: 'Resta' }),
      ],
    });
    expect(resultado).toEqual({
      id: 'a-1',
      nombre: 'Evaluación Java',
      descripcion: 'Prueba de lógica',
      tiempoLimiteMin: 60,
      cantidadPreguntas: 2,
      activo: true,
      preguntas: [{ id: 'p-1', orden: 1 }, { id: 'p-2', orden: 2 }],
    });
  });

  it('sin preguntas se comporta exactamente como antes', async () => {
    const { dependencies, crear, crearCompleto } = preparar();
    await crearAssessment(valida, dependencies);
    expect(crear).toHaveBeenCalledTimes(1);
    expect(crearCompleto).not.toHaveBeenCalled();
  });

  it('acepta cantidadPreguntas cuando coincide con las preguntas enviadas', async () => {
    const { dependencies, crearCompleto } = preparar();
    await crearAssessment({ ...completa, cantidadPreguntas: 2 }, dependencies);
    expect(crearCompleto).toHaveBeenCalledTimes(1);
  });

  it('cantidadPreguntas distinta de las preguntas enviadas falla con CantidadPreguntasInconsistente', async () => {
    const { dependencies, crearCompleto } = preparar();
    await expect(crearAssessment({ ...completa, cantidadPreguntas: 3 }, dependencies)).rejects.toBeInstanceOf(
      CantidadPreguntasInconsistente,
    );
    expect(crearCompleto).not.toHaveBeenCalled();
  });

  it('una lista de preguntas vacía falla con CamposObligatorios', async () => {
    const { dependencies, crearCompleto } = preparar();
    const error = await crearAssessment({ ...completa, preguntas: [] }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(['preguntas']);
    expect(crearCompleto).not.toHaveBeenCalled();
  });

  it('acepta 50 preguntas y rechaza 51', async () => {
    const { dependencies, crearCompleto } = preparar();
    await crearAssessment({ ...completa, preguntas: Array(CANTIDAD_PREGUNTAS_MAXIMA).fill(preguntaValida) }, dependencies);
    expect(crearCompleto).toHaveBeenCalledTimes(1);
    const error = await crearAssessment(
      { ...completa, preguntas: Array(CANTIDAD_PREGUNTAS_MAXIMA + 1).fill(preguntaValida) },
      dependencies,
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValoresNumericosInvalidos);
    expect(crearCompleto).toHaveBeenCalledTimes(1);
  });

  it('sigue exigiendo nombre, descripción y tiempo límite, pero no cantidadPreguntas', async () => {
    const { dependencies } = preparar();
    const error = await crearAssessment({ ...completa, nombre: undefined, tiempoLimiteMin: undefined }, dependencies).catch(
      (e: unknown) => e,
    );
    expect((error as CamposObligatorios).camposFaltantes).toEqual(['nombre', 'tiempoLimiteMin']);
  });

  it('un campo omitido en una pregunta falla con CamposObligatorios indicando la posición', async () => {
    const { dependencies, crearCompleto } = preparar();
    const error = await crearAssessment(
      { ...completa, preguntas: [preguntaValida, { ...preguntaValida, titulo: undefined, puntaje: undefined }] },
      dependencies,
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(['preguntas[1].titulo', 'preguntas[1].puntaje']);
    expect(crearCompleto).not.toHaveBeenCalled();
  });

  it('una salida esperada vacía tras recortar falla con CamposObligatorios indicando pregunta y caso', async () => {
    const { dependencies, crearCompleto } = preparar();
    const error = await crearAssessment(
      { ...completa, preguntas: [{ ...preguntaValida, casos: [casos[0]!, { salidaEsperada: '   ', esOculto: true }] }] },
      dependencies,
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(['preguntas[0].casos[1].salidaEsperada']);
    expect(crearCompleto).not.toHaveBeenCalled();
  });

  it('un caso sin esOculto booleano falla con CamposObligatorios', async () => {
    const { dependencies } = preparar();
    const error = await crearAssessment(
      { ...completa, preguntas: [{ ...preguntaValida, casos: [casos[0]!, { salidaEsperada: '0' }] }] },
      dependencies,
    ).catch((e: unknown) => e);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(['preguntas[0].casos[1].esOculto']);
  });

  it('aplica las reglas de dominio existentes: puntaje, título, lenguaje del catálogo y plantilla', async () => {
    const { dependencies, crearCompleto } = preparar();
    const con = (cambio: object) => crearAssessment({ ...completa, preguntas: [preguntaValida, { ...preguntaValida, ...cambio }] }, dependencies);
    await expect(con({ puntaje: 0 })).rejects.toBeInstanceOf(ValoresNumericosInvalidos);
    await expect(con({ titulo: 'a'.repeat(151) })).rejects.toBeInstanceOf(TituloPreguntaInvalido);
    await expect(con({ lenguajes: [{ id: 1 }, { id: 9 }] })).rejects.toBeInstanceOf(LenguajeNoPermitido);
    await expect(con({ lenguajes: [{ id: 1, plantillaCodigo: 'a'.repeat(LONGITUD_MAXIMA_PLANTILLA + 1) }] })).rejects.toBeInstanceOf(
      PlantillaDemasiadoLarga,
    );
    await expect(con({ lenguajes: [{ id: 1, plantillaCodigo: 7 }] })).rejects.toBeInstanceOf(PlantillaInvalida);
    expect(crearCompleto).not.toHaveBeenCalled();
  });

  it('RN-002: una pregunta sin caso visible, sin caso oculto o sin lenguajes falla con PreguntaIncompleta indicando cuál', async () => {
    const { dependencies, crearCompleto } = preparar();
    const error = await crearAssessment(
      {
        ...completa,
        preguntas: [
          preguntaValida,
          { ...preguntaValida, casos: [casos[0]!] },
          { ...preguntaValida, casos: [casos[1]!], lenguajes: [] },
          { ...preguntaValida, casos: [] },
        ],
      },
      dependencies,
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PreguntaIncompleta);
    expect((error as PreguntaIncompleta).faltantes).toEqual([
      'La pregunta 2 no tiene casos de prueba ocultos.',
      'La pregunta 3 no tiene casos de prueba visibles.',
      'La pregunta 3 no tiene lenguajes.',
      'La pregunta 4 no tiene casos de prueba visibles.',
      'La pregunta 4 no tiene casos de prueba ocultos.',
    ]);
    expect(crearCompleto).not.toHaveBeenCalled();
  });

  it('una pregunta sin la lista de casos falla con PreguntaIncompleta', async () => {
    const { dependencies } = preparar();
    await expect(
      crearAssessment({ ...completa, preguntas: [{ ...preguntaValida, casos: undefined }] }, dependencies),
    ).rejects.toBeInstanceOf(PreguntaIncompleta);
  });

  it('propaga el fallo del repositorio sin enmascararlo', async () => {
    const { dependencies, crearCompleto } = preparar();
    crearCompleto.mockRejectedValueOnce(new Error('fallo'));
    await expect(crearAssessment(completa, dependencies)).rejects.toThrow('fallo');
  });
});
