import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { Lenguaje } from '../../grading/domain/catalogs.js';
import {
  AssessmentNoEncontrado,
  IdentificadorInvalido,
  LenguajeNoPermitido,
  LimitePreguntasAlcanzado,
  PlantillaDemasiadoLarga,
  PlantillaInvalida,
  TituloPreguntaInvalido,
  ValoresNumericosInvalidos,
} from '../domain/errors.js';
import { LONGITUD_MAXIMA_PLANTILLA, LONGITUD_MAXIMA_TITULO, PUNTAJE_MAXIMO } from '../domain/pregunta.js';
import { crearPregunta, type SolicitudPregunta } from './crearPregunta.js';
import type { NuevaPregunta, PreguntaRepository } from './ports.js';

const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';

function preparar() {
  const crear = vi.fn(async (nueva: NuevaPregunta) => ({ id: 'p-1', orden: 1, ...nueva }));
  const preguntaRepository: PreguntaRepository = { crear, actualizar: vi.fn(), eliminar: vi.fn() };
  return { crear, dependencies: { preguntaRepository } };
}

const valida: SolicitudPregunta = {
  idAssessment,
  titulo: 'Suma de dos números',
  descripcion: 'Lee dos enteros e imprime su suma.',
  puntaje: 10,
  lenguajes: [{ id: Lenguaje.Java }, { id: Lenguaje.Python }],
};

describe('HU-R1-005 · Creación de pregunta', () => {
  it('crea la pregunta asociada al assessment con sus lenguajes y puntaje', async () => {
    const { dependencies, crear } = preparar();
    const creada = await crearPregunta(valida, dependencies);
    expect(creada).toEqual({
      id: 'p-1',
      orden: 1,
      idAssessment,
      titulo: 'Suma de dos números',
      descripcion: 'Lee dos enteros e imprime su suma.',
      puntaje: 10,
      lenguajes: [
        { id: 1, plantillaCodigo: null },
        { id: 3, plantillaCodigo: null },
      ],
    });
    expect(crear).toHaveBeenCalledTimes(1);
  });

  it('guarda título y descripción sin espacios en los extremos', async () => {
    const { dependencies, crear } = preparar();
    await crearPregunta({ ...valida, titulo: '  Suma  ', descripcion: '  Texto  ' }, dependencies);
    expect(crear.mock.calls[0]?.[0]).toMatchObject({ titulo: 'Suma', descripcion: 'Texto' });
  });

  it('acepta los tres lenguajes del catálogo y descarta repetidos', async () => {
    const { dependencies, crear } = preparar();
    await crearPregunta({ ...valida, lenguajes: [{ id: 3 }, { id: 1 }, { id: 2 }, { id: 1 }] }, dependencies);
    expect(crear.mock.calls[0]?.[0].lenguajes.map((l) => l.id)).toEqual([3, 1, 2]);
  });
});

describe('HU-R1-005 · Campos obligatorios', () => {
  it.each([
    ['sin título', { titulo: undefined }, ['titulo']],
    ['título en blanco', { titulo: '   ' }, ['titulo']],
    ['sin descripción', { descripcion: undefined }, ['descripcion']],
    ['sin puntaje', { puntaje: undefined }, ['puntaje']],
    ['sin lenguajes', { lenguajes: undefined }, ['lenguajes']],
    ['ningún lenguaje seleccionado', { lenguajes: [] }, ['lenguajes']],
    [
      'todos omitidos',
      { titulo: undefined, descripcion: undefined, puntaje: undefined, lenguajes: [] },
      ['titulo', 'descripcion', 'puntaje', 'lenguajes'],
    ],
  ])('%s falla con CamposObligatorios y no guarda nada', async (_nombre, cambio, campos) => {
    const { dependencies, crear } = preparar();
    const error = await crearPregunta({ ...valida, ...cambio }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(campos);
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('HU-R1-005 · Puntaje inválido', () => {
  it.each([
    ['cero', 0],
    ['negativo', -5],
    ['no entero', 1.5],
    ['no numérico', Number.NaN],
    ['máximo + 1', PUNTAJE_MAXIMO + 1],
  ])('un puntaje %s falla con ValoresNumericosInvalidos y no guarda nada', async (_nombre, puntaje) => {
    const { dependencies, crear } = preparar();
    const error = await crearPregunta({ ...valida, puntaje }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValoresNumericosInvalidos);
    expect((error as ValoresNumericosInvalidos).campos).toEqual(['puntaje']);
    expect(crear).not.toHaveBeenCalled();
  });

  it('acepta el puntaje máximo y el mínimo (1)', async () => {
    const { dependencies, crear } = preparar();
    await crearPregunta({ ...valida, puntaje: PUNTAJE_MAXIMO }, dependencies);
    await crearPregunta({ ...valida, puntaje: 1 }, dependencies);
    expect(crear).toHaveBeenCalledTimes(2);
  });
});

describe('HU-R1-005 · Límite de preguntas', () => {
  it('propaga LimitePreguntasAlcanzado cuando el assessment ya tiene la cantidad definida', async () => {
    const { dependencies, crear } = preparar();
    crear.mockRejectedValueOnce(new LimitePreguntasAlcanzado(3));
    await expect(crearPregunta(valida, dependencies)).rejects.toBeInstanceOf(LimitePreguntasAlcanzado);
  });
});

describe('HU-R1-005 · Lenguajes permitidos (RN-007)', () => {
  it.each([
    ['fuera del catálogo', [{ id: 4 }]],
    ['cero', [{ id: 0 }]],
    ['texto', ['java']],
    ['con la forma anterior (número suelto)', [1]],
    ['objeto sin id', [{ plantillaCodigo: 'x' }]],
    ['mezcla válida e inválida', [{ id: Lenguaje.Java }, { id: 99 }]],
  ])('un lenguaje %s falla con LenguajeNoPermitido', async (_nombre, lenguajes) => {
    const { dependencies, crear } = preparar();
    await expect(crearPregunta({ ...valida, lenguajes }, dependencies)).rejects.toBeInstanceOf(LenguajeNoPermitido);
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('HU-R1-005 · Título demasiado largo', () => {
  it('un título de más de 150 caracteres falla con TituloPreguntaInvalido', async () => {
    const { dependencies, crear } = preparar();
    const titulo = 'a'.repeat(LONGITUD_MAXIMA_TITULO + 1);
    await expect(crearPregunta({ ...valida, titulo }, dependencies)).rejects.toBeInstanceOf(TituloPreguntaInvalido);
    expect(crear).not.toHaveBeenCalled();
  });

  it('un título de exactamente 150 caracteres se acepta', async () => {
    const { dependencies, crear } = preparar();
    await crearPregunta({ ...valida, titulo: 'a'.repeat(LONGITUD_MAXIMA_TITULO) }, dependencies);
    expect(crear).toHaveBeenCalledTimes(1);
  });
});

describe('HU-R1-005 · Assessment de la pregunta', () => {
  it('un identificador que no es UUID falla con IdentificadorInvalido sin consultar', async () => {
    const { dependencies, crear } = preparar();
    await expect(crearPregunta({ ...valida, idAssessment: '1; DROP' }, dependencies)).rejects.toBeInstanceOf(
      IdentificadorInvalido,
    );
    expect(crear).not.toHaveBeenCalled();
  });

  it('propaga AssessmentNoEncontrado cuando el assessment no existe', async () => {
    const { dependencies, crear } = preparar();
    crear.mockRejectedValueOnce(new AssessmentNoEncontrado());
    await expect(crearPregunta(valida, dependencies)).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });
});

describe('HU-R1-005 · Plantilla de código por lenguaje', () => {
  it('guarda la plantilla de cada lenguaje tal cual, sin recortar, y null cuando no se envía', async () => {
    const { dependencies, crear } = preparar();
    const plantilla = '  public class Main {\n  }\n  ';
    const creada = await crearPregunta(
      { ...valida, lenguajes: [{ id: Lenguaje.Java, plantillaCodigo: plantilla }, { id: Lenguaje.Python, plantillaCodigo: null }, { id: Lenguaje.JavaScript }] },
      dependencies,
    );
    expect(crear.mock.calls[0]?.[0].lenguajes).toEqual([
      { id: 1, plantillaCodigo: plantilla },
      { id: 3, plantillaCodigo: null },
      { id: 2, plantillaCodigo: null },
    ]);
    expect(creada.lenguajes[0]?.plantillaCodigo).toBe(plantilla);
  });

  it('acepta una plantilla de exactamente 20 000 caracteres y una vacía', async () => {
    const { dependencies, crear } = preparar();
    await crearPregunta({ ...valida, lenguajes: [{ id: 1, plantillaCodigo: 'a'.repeat(LONGITUD_MAXIMA_PLANTILLA) }] }, dependencies);
    await crearPregunta({ ...valida, lenguajes: [{ id: 1, plantillaCodigo: '' }] }, dependencies);
    expect(crear).toHaveBeenCalledTimes(2);
  });

  it('una plantilla de más de 20 000 caracteres falla con PlantillaDemasiadoLarga y no guarda nada', async () => {
    const { dependencies, crear } = preparar();
    const lenguajes = [{ id: 1, plantillaCodigo: 'a'.repeat(LONGITUD_MAXIMA_PLANTILLA + 1) }];
    await expect(crearPregunta({ ...valida, lenguajes }, dependencies)).rejects.toBeInstanceOf(PlantillaDemasiadoLarga);
    expect(crear).not.toHaveBeenCalled();
  });

  it.each([['número', 5], ['objeto', {}], ['booleano', false], ['arreglo', ['a']]])(
    'una plantilla de tipo %s falla con PlantillaInvalida',
    async (_nombre, plantillaCodigo) => {
      const { dependencies, crear } = preparar();
      await expect(
        crearPregunta({ ...valida, lenguajes: [{ id: 1, plantillaCodigo }] }, dependencies),
      ).rejects.toBeInstanceOf(PlantillaInvalida);
      expect(crear).not.toHaveBeenCalled();
    },
  );
});
