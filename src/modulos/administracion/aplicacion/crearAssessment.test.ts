import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import { CANTIDAD_PREGUNTAS_MAXIMA, TIEMPO_LIMITE_MAXIMO_MIN } from '../dominio/assessment.js';
import { NombreAssessmentInvalido, ValoresNumericosInvalidos } from '../dominio/errores.js';
import { crearAssessment, type SolicitudAssessment } from './crearAssessment.js';
import type { NuevoAssessment, RepositorioAssessments } from './puertos.js';

function preparar() {
  const crear = vi.fn(async (nuevo: NuevoAssessment) => ({
    id: 'a-1',
    nombre: nuevo.nombre,
    descripcion: nuevo.descripcion,
    tiempoLimiteMin: nuevo.tiempoLimiteMin,
    cantidadPreguntas: nuevo.cantidadPreguntas,
    activo: true,
  }));
  const repositorioAssessments: RepositorioAssessments = { crear };
  return { crear, dependencias: { repositorioAssessments } };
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
    const { dependencias, crear } = preparar();
    const resultado = await crearAssessment(valida, dependencias);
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
    const { dependencias, crear } = preparar();
    await crearAssessment({ ...valida, nombre: '  Evaluación Java ', descripcion: ' Lógica  ' }, dependencias);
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
    const { dependencias, crear } = preparar();
    const error = await crearAssessment({ ...valida, ...cambio }, dependencias).catch((e: unknown) => e);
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
    const { dependencias, crear } = preparar();
    const error = await crearAssessment({ ...valida, ...cambio }, dependencias).catch((e: unknown) => e);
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
    const { dependencias, crear } = preparar();
    await crearAssessment(
      { ...valida, tiempoLimiteMin: TIEMPO_LIMITE_MAXIMO_MIN, cantidadPreguntas: CANTIDAD_PREGUNTAS_MAXIMA },
      dependencias,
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
    const { dependencias, crear } = preparar();
    const error = await crearAssessment({ ...valida, ...cambio }, dependencias).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValoresNumericosInvalidos);
    expect((error as ValoresNumericosInvalidos).campos).toEqual(campos);
    expect((error as ValoresNumericosInvalidos).message).toContain('máximo');
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('HU-R1-004 · Nombre demasiado largo', () => {
  it('un nombre de más de 150 caracteres falla con NombreAssessmentInvalido', async () => {
    const { dependencias, crear } = preparar();
    await expect(
      crearAssessment({ ...valida, nombre: 'n'.repeat(151) }, dependencias),
    ).rejects.toThrow(NombreAssessmentInvalido);
    expect(crear).not.toHaveBeenCalled();
    await expect(crearAssessment({ ...valida, nombre: 'n'.repeat(150) }, dependencias)).resolves.toBeDefined();
  });
});
