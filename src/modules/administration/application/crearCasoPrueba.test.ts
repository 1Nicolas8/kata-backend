import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { IdentificadorInvalido, PreguntaNoEncontrada } from '../domain/errors.js';
import { crearCasoPrueba, type SolicitudCasoPrueba } from './crearCasoPrueba.js';
import type { NuevoCasoPrueba, CasoPruebaRepository } from './ports.js';

const idPregunta = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';

function preparar() {
  const crear = vi.fn(async (nuevo: NuevoCasoPrueba) => ({ id: 'c-1', orden: 1, ...nuevo }));
  const casoPruebaRepository: CasoPruebaRepository = { crear, actualizar: vi.fn(), eliminar: vi.fn() };
  return { crear, dependencies: { casoPruebaRepository } };
}

const valido: SolicitudCasoPrueba = { idPregunta, entrada: '2 3', salidaEsperada: '5', esOculto: false };

describe('HU-R1-006 · Registro de caso de prueba', () => {
  it('asocia el caso de prueba a la pregunta con su entrada, salida y marca de oculto', async () => {
    const { dependencies, crear } = preparar();
    const creado = await crearCasoPrueba(valido, dependencies);
    expect(creado).toEqual({ id: 'c-1', orden: 1, idPregunta, entrada: '2 3', salidaEsperada: '5', esOculto: false });
    expect(crear).toHaveBeenCalledTimes(1);
  });

  it('registra un caso oculto', async () => {
    const { dependencies, crear } = preparar();
    await crearCasoPrueba({ ...valido, esOculto: true }, dependencies);
    expect(crear.mock.calls[0]?.[0].esOculto).toBe(true);
  });

  it('usa entrada vacía cuando se omite', async () => {
    const { dependencies, crear } = preparar();
    await crearCasoPrueba({ ...valido, entrada: undefined }, dependencies);
    expect(crear.mock.calls[0]?.[0].entrada).toBe('');
  });

  it('conserva la entrada y la salida tal como se enviaron', async () => {
    const { dependencies, crear } = preparar();
    await crearCasoPrueba({ ...valido, entrada: ' 1\n2\n', salidaEsperada: ' 3\n' }, dependencies);
    expect(crear.mock.calls[0]?.[0]).toMatchObject({ entrada: ' 1\n2\n', salidaEsperada: ' 3\n' });
  });
});

describe('HU-R1-006 · Salida esperada obligatoria', () => {
  it.each([
    ['omitida', undefined],
    ['vacía', ''],
    ['solo espacios', '  \n '],
  ])('una salida esperada %s falla con CamposObligatorios y no guarda nada', async (_nombre, salidaEsperada) => {
    const { dependencies, crear } = preparar();
    const error = await crearCasoPrueba({ ...valido, salidaEsperada }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(['salidaEsperada']);
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('HU-R1-006 · Marca de oculto obligatoria', () => {
  it('omitir esOculto falla con CamposObligatorios y no guarda nada', async () => {
    const { dependencies, crear } = preparar();
    const error = await crearCasoPrueba({ ...valido, esOculto: undefined }, dependencies).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(['esOculto']);
    expect(crear).not.toHaveBeenCalled();
  });

  it('informa ambos campos cuando faltan la salida y la marca', async () => {
    const { dependencies } = preparar();
    const error = await crearCasoPrueba({ idPregunta }, dependencies).catch((e: unknown) => e);
    expect((error as CamposObligatorios).camposFaltantes).toEqual(['salidaEsperada', 'esOculto']);
  });
});

describe('HU-R1-006 · Pregunta del caso de prueba', () => {
  it('un identificador que no es UUID falla con IdentificadorInvalido sin consultar', async () => {
    const { dependencies, crear } = preparar();
    await expect(crearCasoPrueba({ ...valido, idPregunta: 'abc' }, dependencies)).rejects.toBeInstanceOf(
      IdentificadorInvalido,
    );
    expect(crear).not.toHaveBeenCalled();
  });

  it('propaga PreguntaNoEncontrada cuando la pregunta no existe', async () => {
    const { dependencies, crear } = preparar();
    crear.mockRejectedValueOnce(new PreguntaNoEncontrada());
    await expect(crearCasoPrueba(valido, dependencies)).rejects.toBeInstanceOf(PreguntaNoEncontrada);
  });
});
