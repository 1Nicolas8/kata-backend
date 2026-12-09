import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import {
  AssessmentConEnvios,
  CantidadPreguntasInferiorARegistradas,
  IdentificadorInvalido,
  NombreAssessmentInvalido,
  ValoresNumericosInvalidos,
} from '../domain/errors.js';
import { editarAssessment, type SolicitudEdicionAssessment } from './editarAssessment.js';
import type { AssessmentRepository, DatosAssessmentEditable } from './ports.js';

const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';

function preparar() {
  const actualizar = vi.fn(async (id: string, datos: DatosAssessmentEditable) => ({ id, ...datos, activo: true }));
  const assessmentRepository: AssessmentRepository = {
    crear: vi.fn(),
    crearCompleto: vi.fn(),
    actualizarCompleto: vi.fn(),
    actualizar,
    eliminar: vi.fn(),
    cambiarEstado: vi.fn(),
  };
  return { actualizar, dependencies: { assessmentRepository } };
}

const valida: SolicitudEdicionAssessment = {
  idAssessment,
  nombre: 'Evaluación Java',
  descripcion: 'Lógica',
  tiempoLimiteMin: 60,
  cantidadPreguntas: 3,
};

describe('HU-R2-001 · Edición de assessment', () => {
  it('actualiza el assessment con los datos recibidos y devuelve el resultado', async () => {
    const { dependencies, actualizar } = preparar();
    const resultado = await editarAssessment({ ...valida, nombre: '  Nuevo nombre ', descripcion: ' Otra ' }, dependencies);
    expect(actualizar).toHaveBeenCalledWith(idAssessment, {
      nombre: 'Nuevo nombre',
      descripcion: 'Otra',
      tiempoLimiteMin: 60,
      cantidadPreguntas: 3,
    });
    expect(resultado).toMatchObject({ id: idAssessment, nombre: 'Nuevo nombre', activo: true });
  });

  it('rechaza un identificador de assessment inválido sin escribir', async () => {
    const { dependencies, actualizar } = preparar();
    await expect(editarAssessment({ ...valida, idAssessment: 'x' }, dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(actualizar).not.toHaveBeenCalled();
  });
});

describe('HU-R2-001 · Validación de datos', () => {
  it.each(['nombre', 'descripcion', 'tiempoLimiteMin', 'cantidadPreguntas'] as const)(
    'informa el campo obligatorio omitido %s e impide guardar',
    async (campo) => {
      const { dependencies, actualizar } = preparar();
      const error = await editarAssessment({ ...valida, [campo]: undefined }, dependencies).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(CamposObligatorios);
      expect((error as CamposObligatorios).camposFaltantes).toEqual([campo]);
      expect(actualizar).not.toHaveBeenCalled();
    },
  );

  it('trata un nombre solo con espacios como omitido', async () => {
    const { dependencies } = preparar();
    await expect(editarAssessment({ ...valida, nombre: '   ' }, dependencies)).rejects.toBeInstanceOf(CamposObligatorios);
  });

  it.each([0, -1, 1.5, Number.NaN, 601])('rechaza un tiempo límite de %s', async (valor) => {
    const { dependencies, actualizar } = preparar();
    const error = await editarAssessment({ ...valida, tiempoLimiteMin: valor }, dependencies).catch((e: unknown) => e);
    expect((error as ValoresNumericosInvalidos).campos).toEqual(['tiempoLimiteMin']);
    expect(actualizar).not.toHaveBeenCalled();
  });

  it.each([0, -3, 2.5, 51])('rechaza una cantidad de preguntas de %s', async (valor) => {
    const { dependencies, actualizar } = preparar();
    const error = await editarAssessment({ ...valida, cantidadPreguntas: valor }, dependencies).catch((e: unknown) => e);
    expect((error as ValoresNumericosInvalidos).campos).toEqual(['cantidadPreguntas']);
    expect(actualizar).not.toHaveBeenCalled();
  });

  it('rechaza un nombre demasiado largo', async () => {
    const { dependencies } = preparar();
    await expect(editarAssessment({ ...valida, nombre: 'a'.repeat(151) }, dependencies)).rejects.toBeInstanceOf(NombreAssessmentInvalido);
  });
});

describe('HU-R2-001 · Cantidad de preguntas inferior a las registradas', () => {
  it('propaga la inconsistencia que informa el repositorio', async () => {
    const { dependencies, actualizar } = preparar();
    actualizar.mockRejectedValueOnce(new CantidadPreguntasInferiorARegistradas(3, 2));
    await expect(editarAssessment({ ...valida, cantidadPreguntas: 2 }, dependencies)).rejects.toBeInstanceOf(
      CantidadPreguntasInferiorARegistradas,
    );
  });
});

describe('HU-R2-001 · Assessment con envíos', () => {
  it('propaga el bloqueo que informa el repositorio', async () => {
    const { dependencies, actualizar } = preparar();
    actualizar.mockRejectedValueOnce(new AssessmentConEnvios('modificar'));
    await expect(editarAssessment(valida, dependencies)).rejects.toBeInstanceOf(AssessmentConEnvios);
  });
});
