import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import {
  AssessmentConEnvios,
  IdentificadorInvalido,
  LenguajeNoPermitido,
  PreguntaNoEncontrada,
  ValoresNumericosInvalidos,
} from '../domain/errors.js';
import { editarCasoPrueba, eliminarCasoPrueba } from './editarCasoPrueba.js';
import { editarPregunta, eliminarPregunta } from './editarPregunta.js';
import type { CasoPruebaRepository, DatosPreguntaEditable, NuevoCasoDePregunta, PreguntaRepository } from './ports.js';

const idPregunta = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const idCaso = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function preparar() {
  const actualizarPregunta = vi.fn(async (id: string, datos: DatosPreguntaEditable) => ({
    id,
    idAssessment: 'a-1',
    orden: 1,
    ...datos,
  }));
  const eliminarPreguntaMock = vi.fn(async () => undefined);
  const preguntaRepository: PreguntaRepository = {
    crear: vi.fn(),
    actualizar: actualizarPregunta,
    eliminar: eliminarPreguntaMock,
  };
  const actualizarCaso = vi.fn(async (id: string, datos: NuevoCasoDePregunta) => ({ id, idPregunta, orden: 1, ...datos }));
  const eliminarCasoMock = vi.fn(async () => undefined);
  const casoPruebaRepository: CasoPruebaRepository = {
    crear: vi.fn(),
    actualizar: actualizarCaso,
    eliminar: eliminarCasoMock,
  };
  return { actualizarPregunta, eliminarPreguntaMock, actualizarCaso, eliminarCasoMock, preguntaRepository, casoPruebaRepository };
}

const validaPregunta = {
  idPregunta,
  titulo: ' Suma ',
  descripcion: 'Suma dos números',
  puntaje: 10,
  lenguajes: [{ id: 1 }, { id: 3, plantillaCodigo: 'def f(): pass' }],
};

describe('HU-R2-003 · Edición de pregunta', () => {
  it('actualiza la pregunta con sus lenguajes y plantillas', async () => {
    const { preguntaRepository, actualizarPregunta } = preparar();
    const resultado = await editarPregunta(validaPregunta, { preguntaRepository });
    expect(actualizarPregunta).toHaveBeenCalledWith(idPregunta, {
      titulo: 'Suma',
      descripcion: 'Suma dos números',
      puntaje: 10,
      lenguajes: [
        { id: 1, plantillaCodigo: null },
        { id: 3, plantillaCodigo: 'def f(): pass' },
      ],
    });
    expect(resultado.id).toBe(idPregunta);
  });

  it('aplica las validaciones de la creación', async () => {
    const { preguntaRepository, actualizarPregunta } = preparar();
    await expect(editarPregunta({ ...validaPregunta, titulo: '' }, { preguntaRepository })).rejects.toBeInstanceOf(CamposObligatorios);
    await expect(editarPregunta({ ...validaPregunta, lenguajes: [] }, { preguntaRepository })).rejects.toBeInstanceOf(CamposObligatorios);
    await expect(editarPregunta({ ...validaPregunta, puntaje: 0 }, { preguntaRepository })).rejects.toBeInstanceOf(
      ValoresNumericosInvalidos,
    );
    await expect(editarPregunta({ ...validaPregunta, lenguajes: [{ id: 99 }] }, { preguntaRepository })).rejects.toBeInstanceOf(
      LenguajeNoPermitido,
    );
    await expect(editarPregunta({ ...validaPregunta, idPregunta: 'x' }, { preguntaRepository })).rejects.toBeInstanceOf(
      IdentificadorInvalido,
    );
    expect(actualizarPregunta).not.toHaveBeenCalled();
  });
});

describe('HU-R2-003 · Eliminación de pregunta', () => {
  it('elimina la pregunta por su identificador', async () => {
    const { preguntaRepository, eliminarPreguntaMock } = preparar();
    await eliminarPregunta({ idPregunta }, { preguntaRepository });
    expect(eliminarPreguntaMock).toHaveBeenCalledWith(idPregunta);
  });

  it('rechaza un identificador inválido', async () => {
    const { preguntaRepository, eliminarPreguntaMock } = preparar();
    await expect(eliminarPregunta({ idPregunta: 'x' }, { preguntaRepository })).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(eliminarPreguntaMock).not.toHaveBeenCalled();
  });
});

describe('HU-R2-003 · Edición de casos de prueba', () => {
  it('modifica un caso de prueba', async () => {
    const { casoPruebaRepository, actualizarCaso } = preparar();
    const resultado = await editarCasoPrueba({ idCaso, entrada: '1 2', salidaEsperada: '3', esOculto: true }, { casoPruebaRepository });
    expect(actualizarCaso).toHaveBeenCalledWith(idCaso, { entrada: '1 2', salidaEsperada: '3', esOculto: true });
    expect(resultado.id).toBe(idCaso);
  });

  it('usa entrada vacía cuando se omite', async () => {
    const { casoPruebaRepository, actualizarCaso } = preparar();
    await editarCasoPrueba({ idCaso, salidaEsperada: '3', esOculto: false }, { casoPruebaRepository });
    expect(actualizarCaso.mock.calls[0]?.[1].entrada).toBe('');
  });

  it('exige salida esperada y marca de oculto, y un identificador válido', async () => {
    const { casoPruebaRepository, actualizarCaso } = preparar();
    await expect(editarCasoPrueba({ idCaso, salidaEsperada: ' ', esOculto: true }, { casoPruebaRepository })).rejects.toBeInstanceOf(
      CamposObligatorios,
    );
    await expect(editarCasoPrueba({ idCaso, salidaEsperada: '3' }, { casoPruebaRepository })).rejects.toBeInstanceOf(CamposObligatorios);
    await expect(
      editarCasoPrueba({ idCaso: 'x', salidaEsperada: '3', esOculto: true }, { casoPruebaRepository }),
    ).rejects.toBeInstanceOf(IdentificadorInvalido);
    expect(actualizarCaso).not.toHaveBeenCalled();
  });

  it('elimina un caso de prueba', async () => {
    const { casoPruebaRepository, eliminarCasoMock } = preparar();
    await eliminarCasoPrueba({ idCaso }, { casoPruebaRepository });
    expect(eliminarCasoMock).toHaveBeenCalledWith(idCaso);
    await expect(eliminarCasoPrueba({ idCaso: 'x' }, { casoPruebaRepository })).rejects.toBeInstanceOf(IdentificadorInvalido);
  });
});

describe('HU-R2-003 · Pregunta en assessment con envíos', () => {
  it('propaga el bloqueo del repositorio al modificar o eliminar', async () => {
    const { preguntaRepository, casoPruebaRepository, actualizarPregunta, eliminarPreguntaMock, actualizarCaso, eliminarCasoMock } =
      preparar();
    const bloqueo = () => new AssessmentConEnvios('modificar');
    actualizarPregunta.mockRejectedValueOnce(bloqueo());
    eliminarPreguntaMock.mockRejectedValueOnce(bloqueo());
    actualizarCaso.mockRejectedValueOnce(bloqueo());
    eliminarCasoMock.mockRejectedValueOnce(bloqueo());
    await expect(editarPregunta(validaPregunta, { preguntaRepository })).rejects.toBeInstanceOf(AssessmentConEnvios);
    await expect(eliminarPregunta({ idPregunta }, { preguntaRepository })).rejects.toBeInstanceOf(AssessmentConEnvios);
    await expect(
      editarCasoPrueba({ idCaso, salidaEsperada: '3', esOculto: true }, { casoPruebaRepository }),
    ).rejects.toBeInstanceOf(AssessmentConEnvios);
    await expect(eliminarCasoPrueba({ idCaso }, { casoPruebaRepository })).rejects.toBeInstanceOf(AssessmentConEnvios);
  });

  it('propaga que la pregunta no existe', async () => {
    const { preguntaRepository, actualizarPregunta } = preparar();
    actualizarPregunta.mockRejectedValueOnce(new PreguntaNoEncontrada());
    await expect(editarPregunta(validaPregunta, { preguntaRepository })).rejects.toBeInstanceOf(PreguntaNoEncontrada);
  });
});
