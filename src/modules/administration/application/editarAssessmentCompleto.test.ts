import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { CANTIDAD_PREGUNTAS_MAXIMA, TIEMPO_LIMITE_MAXIMO_MIN } from '../domain/assessment.js';
import {
  AssessmentNoEncontrado,
  IdentificadorInvalido,
  LenguajeNoPermitido,
  NombreAssessmentInvalido,
  PlantillaDemasiadoLarga,
  PlantillaInvalida,
  PreguntaIncompleta,
  TituloPreguntaInvalido,
  ValoresNumericosInvalidos,
} from '../domain/errors.js';
import { LONGITUD_MAXIMA_PLANTILLA } from '../domain/pregunta.js';
import { editarAssessmentCompleto, type SolicitudEdicionCompleta } from './editarAssessmentCompleto.js';
import type {
  ActualizacionAssessmentCompleto,
  AdministradorConsultasRepository,
  AssessmentDetalleBase,
  AssessmentRepository,
} from './ports.js';

const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idPregunta = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const idCaso = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

const detalle: AssessmentDetalleBase = {
  id: idAssessment,
  nombre: 'Nuevo',
  descripcion: 'Desc',
  tiempoLimiteMin: 60,
  cantidadPreguntas: 1,
  activo: true,
  preguntas: [
    {
      id: idPregunta,
      orden: 1,
      titulo: 'Suma',
      descripcion: 'x',
      puntaje: 10,
      lenguajes: [{ id: 1, nombre: 'Java', plantillaCodigo: null }],
      casos: [
        { id: idCaso, orden: 1, entrada: '1 2', salidaEsperada: '3', esOculto: false },
        { id: 'c-2', orden: 2, entrada: '5 5', salidaEsperada: '10', esOculto: true },
      ],
    },
  ],
  asignados: [],
  tieneEnvios: false,
};

function preparar(obtenido: AssessmentDetalleBase | null = detalle) {
  const actualizarCompleto = vi.fn(async (_id: string, _datos: ActualizacionAssessmentCompleto) => undefined);
  const assessmentRepository = { actualizarCompleto } as unknown as AssessmentRepository;
  const obtenerAssessment = vi.fn(async () => obtenido);
  const consultasRepository = { obtenerAssessment } as unknown as AdministradorConsultasRepository;
  return { actualizarCompleto, obtenerAssessment, dependencies: { assessmentRepository, consultasRepository } };
}

const casosValidos = [
  { entrada: '1 2', salidaEsperada: '3', esOculto: false },
  { entrada: '5 5', salidaEsperada: '10', esOculto: true },
];
const preguntaValida = { titulo: 'Suma', descripcion: 'Suma dos números', puntaje: 10, lenguajes: [{ id: 1 }], casos: casosValidos };
const valida: SolicitudEdicionCompleta = {
  idAssessment,
  nombre: 'Evaluación Java',
  descripcion: 'Lógica',
  tiempoLimiteMin: 60,
  preguntas: [preguntaValida],
};

describe('HU-R2-001 · Edición completa y atómica del assessment', () => {
  it('guarda todo en una sola operación con la cantidad derivada de las preguntas y devuelve el detalle con faltantes', async () => {
    const { dependencies, actualizarCompleto, obtenerAssessment } = preparar();
    const resultado = await editarAssessmentCompleto(
      { ...valida, nombre: '  Nuevo ', descripcion: ' Desc ', preguntas: [{ ...preguntaValida, id: idPregunta, casos: [{ ...casosValidos[0]!, id: idCaso }, casosValidos[1]!] }] },
      dependencies,
    );
    expect(actualizarCompleto).toHaveBeenCalledTimes(1);
    expect(actualizarCompleto).toHaveBeenCalledWith(idAssessment, {
      nombre: 'Nuevo',
      descripcion: 'Desc',
      tiempoLimiteMin: 60,
      preguntas: [
        {
          id: idPregunta,
          titulo: 'Suma',
          descripcion: 'Suma dos números',
          puntaje: 10,
          lenguajes: [{ id: 1, plantillaCodigo: null }],
          casos: [
            { id: idCaso, entrada: '1 2', salidaEsperada: '3', esOculto: false },
            { entrada: '5 5', salidaEsperada: '10', esOculto: true },
          ],
        },
      ],
    });
    expect(obtenerAssessment).toHaveBeenCalledWith(idAssessment);
    expect(resultado).toEqual({ ...detalle, faltantes: [] });
  });

  it('sin preguntas solo actualiza nombre, descripción y tiempo, y no las envía al repositorio', async () => {
    const { dependencies, actualizarCompleto } = preparar();
    const { preguntas: _omitidas, ...sinPreguntas } = valida;
    await editarAssessmentCompleto(sinPreguntas, dependencies);
    expect(actualizarCompleto).toHaveBeenCalledWith(idAssessment, { nombre: 'Evaluación Java', descripcion: 'Lógica', tiempoLimiteMin: 60 });
  });

  it('responde AssessmentNoEncontrado si, tras guardar, el detalle no existe', async () => {
    const { dependencies } = preparar(null);
    await expect(editarAssessmentCompleto(valida, dependencies)).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });

  it('rechaza un identificador de assessment mal formado sin escribir', async () => {
    const { dependencies, actualizarCompleto } = preparar();
    await expect(editarAssessmentCompleto({ ...valida, idAssessment: 'x' }, dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(actualizarCompleto).not.toHaveBeenCalled();
  });

  it('rechaza ids de pregunta o de caso mal formados, indicando el campo', async () => {
    const { dependencies, actualizarCompleto } = preparar();
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, id: 'no-uuid' }] }, dependencies),
    ).rejects.toThrow(new IdentificadorInvalido('preguntas[0].id'));
    await expect(
      editarAssessmentCompleto(
        { ...valida, preguntas: [{ ...preguntaValida, id: idPregunta, casos: [{ ...casosValidos[0]!, id: 'no-uuid' }, casosValidos[1]!] }] },
        dependencies,
      ),
    ).rejects.toThrow(new IdentificadorInvalido('preguntas[0].casos[0].id'));
    expect(actualizarCompleto).not.toHaveBeenCalled();
  });

  it('rechaza ids repetidos de pregunta o de caso', async () => {
    const { dependencies, actualizarCompleto } = preparar();
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, id: idPregunta }, { ...preguntaValida, id: idPregunta }] }, dependencies),
    ).rejects.toThrow(new IdentificadorInvalido('preguntas[1].id'));
    await expect(
      editarAssessmentCompleto(
        { ...valida, preguntas: [{ ...preguntaValida, id: idPregunta, casos: [{ ...casosValidos[0]!, id: idCaso }, { ...casosValidos[1]!, id: idCaso }] }] },
        dependencies,
      ),
    ).rejects.toThrow(new IdentificadorInvalido('preguntas[0].casos[1].id'));
    expect(actualizarCompleto).not.toHaveBeenCalled();
  });
});

describe('HU-R2-001 · Edición completa: validaciones', () => {
  it('lista los campos obligatorios omitidos', async () => {
    const { dependencies, actualizarCompleto } = preparar();
    await expect(editarAssessmentCompleto({ idAssessment }, dependencies)).rejects.toThrow(
      new CamposObligatorios(['nombre', 'descripcion', 'tiempoLimiteMin']),
    );
    expect(actualizarCompleto).not.toHaveBeenCalled();
  });

  it('trata una lista de preguntas vacía como campo obligatorio faltante', async () => {
    const { dependencies } = preparar();
    await expect(editarAssessmentCompleto({ ...valida, preguntas: [] }, dependencies)).rejects.toThrow(new CamposObligatorios(['preguntas']));
  });

  it('exige enteros mayores que cero dentro de sus máximos', async () => {
    const { dependencies } = preparar();
    await expect(editarAssessmentCompleto({ ...valida, tiempoLimiteMin: 0 }, dependencies)).rejects.toThrow(new ValoresNumericosInvalidos(['tiempoLimiteMin']));
    await expect(editarAssessmentCompleto({ ...valida, tiempoLimiteMin: TIEMPO_LIMITE_MAXIMO_MIN + 1 }, dependencies)).rejects.toBeInstanceOf(ValoresNumericosInvalidos);
    const demasiadas = Array.from({ length: CANTIDAD_PREGUNTAS_MAXIMA + 1 }, () => preguntaValida);
    await expect(editarAssessmentCompleto({ ...valida, preguntas: demasiadas }, dependencies)).rejects.toThrow(new ValoresNumericosInvalidos(['preguntas']));
  });

  it('rechaza un nombre demasiado largo', async () => {
    const { dependencies } = preparar();
    await expect(editarAssessmentCompleto({ ...valida, nombre: 'a'.repeat(300) }, dependencies)).rejects.toBeInstanceOf(NombreAssessmentInvalido);
  });

  it('valida cada pregunta con las reglas de la creación, indicando su posición', async () => {
    const { dependencies, actualizarCompleto } = preparar();
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [preguntaValida, { ...preguntaValida, titulo: '' }] }, dependencies),
    ).rejects.toThrow(new CamposObligatorios(['preguntas[1].titulo']));
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, puntaje: 0 }] }, dependencies),
    ).rejects.toThrow(new ValoresNumericosInvalidos(['preguntas[0].puntaje']));
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, titulo: 'a'.repeat(300) }] }, dependencies),
    ).rejects.toBeInstanceOf(TituloPreguntaInvalido);
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, lenguajes: [{ id: 99 }] }] }, dependencies),
    ).rejects.toBeInstanceOf(LenguajeNoPermitido);
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, lenguajes: [{ id: 1, plantillaCodigo: 'a'.repeat(LONGITUD_MAXIMA_PLANTILLA + 1) }] }] }, dependencies),
    ).rejects.toBeInstanceOf(PlantillaDemasiadoLarga);
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, lenguajes: [{ id: 1, plantillaCodigo: 5 }] }] }, dependencies),
    ).rejects.toBeInstanceOf(PlantillaInvalida);
    expect(actualizarCompleto).not.toHaveBeenCalled();
  });

  it('exige al menos un caso visible, uno oculto y un lenguaje por pregunta (PREGUNTA_INCOMPLETA)', async () => {
    const { dependencies, actualizarCompleto } = preparar();
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, casos: [casosValidos[0]!] }] }, dependencies),
    ).rejects.toBeInstanceOf(PreguntaIncompleta);
    await expect(
      editarAssessmentCompleto({ ...valida, preguntas: [{ ...preguntaValida, lenguajes: [] }] }, dependencies),
    ).rejects.toBeInstanceOf(PreguntaIncompleta);
    expect(actualizarCompleto).not.toHaveBeenCalled();
  });
});
