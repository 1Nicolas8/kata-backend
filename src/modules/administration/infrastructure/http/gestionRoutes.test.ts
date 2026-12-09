import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';
import type {
  AsignacionRepository,
  AssessmentRepository,
  CasoPruebaRepository,
  DatosAssessmentEditable,
  DatosPreguntaEditable,
  NuevoCasoDePregunta,
  PreguntaRepository,
} from '../../application/ports.js';
import {
  AssessmentConEnvios,
  AssessmentInactivo,
  AssessmentNoEncontrado,
  CantidadPreguntasInferiorARegistradas,
  CasoPruebaNoEncontrado,
  PreguntaNoEncontrada,
} from '../../domain/errors.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const tokenIssuer = new JwtTokenIssuer({ llave, clock: () => new Date('2030-01-01T10:00:00Z') });
const usuarioRepository: UsuarioRepository = {
  buscarPorCorreo: async () => null,
  crear: async () => {
    throw new Error('no se usa');
  },
};
const passwordHasher: PasswordHasher = { hashear: async (c) => `hash:${c}`, verificar: async () => false };
const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idPregunta = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const idCaso = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

const servidores: Server[] = [];
async function levantar() {
  const assessmentRepository = {
    crear: vi.fn(),
    crearCompleto: vi.fn(),
    actualizarCompleto: vi.fn(),
    actualizar: vi.fn(async (id: string, datos: DatosAssessmentEditable) => ({ id, ...datos, activo: true })),
    eliminar: vi.fn(async () => undefined),
    cambiarEstado: vi.fn(async (id: string, activo: boolean) => ({
      id,
      nombre: 'n',
      descripcion: 'd',
      tiempoLimiteMin: 10,
      cantidadPreguntas: 1,
      activo,
    })),
  } satisfies AssessmentRepository;
  const preguntaRepository = {
    crear: vi.fn(),
    actualizar: vi.fn(async (id: string, datos: DatosPreguntaEditable) => ({ id, idAssessment, orden: 2, ...datos })),
    eliminar: vi.fn(async () => undefined),
  } satisfies PreguntaRepository;
  const casoPruebaRepository = {
    crear: vi.fn(),
    actualizar: vi.fn(async (id: string, datos: NuevoCasoDePregunta) => ({ id, idPregunta, orden: 1, ...datos })),
    eliminar: vi.fn(async () => undefined),
  } satisfies CasoPruebaRepository;
  const asignacionRepository = { asignar: vi.fn() } satisfies AsignacionRepository;
  const app = crearApp({
    usuarioRepository,
    passwordHasher,
    tokenIssuer,
    assessmentRepository,
    preguntaRepository,
    casoPruebaRepository,
    asignacionRepository,
  });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return {
    assessmentRepository,
    preguntaRepository,
    casoPruebaRepository,
    asignacionRepository,
    base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/administracion`,
  };
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

const tokenDe = (rol: IdRol) => tokenIssuer.emitir({ sub: 'u-admin', rol });
async function llamar(metodo: string, url: string, cuerpo?: unknown, token?: string): Promise<Response> {
  return fetch(url, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });
}
const admin = () => tokenDe(Rol.Administrador);

const validoAssessment = { nombre: 'Evaluación Java', descripcion: 'Lógica', tiempoLimiteMin: 60, cantidadPreguntas: 3 };
const validaPregunta = {
  titulo: 'Suma',
  descripcion: 'Suma dos números',
  puntaje: 10,
  lenguajes: [{ id: 1 }, { id: 3, plantillaCodigo: 'def f(): pass' }],
};
const validoCaso = { entrada: '2 3', salidaEsperada: '5', esOculto: true };

describe('HU-R2-001 · Edición de assessment (HTTP)', () => {
  it('Edición de assessment: responde 200 con el assessment actualizado', async () => {
    const { base, assessmentRepository } = await levantar();
    const respuesta = await llamar('PUT', `${base}/assessments/${idAssessment}`, validoAssessment, await admin());
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ id: idAssessment, ...validoAssessment, activo: true });
    expect(assessmentRepository.actualizar).toHaveBeenCalledWith(idAssessment, validoAssessment);
  });

  it('Validación de datos: responde 400 CAMPOS_OBLIGATORIOS y no guarda', async () => {
    const { base, assessmentRepository } = await levantar();
    const respuesta = await llamar('PUT', `${base}/assessments/${idAssessment}`, { ...validoAssessment, nombre: undefined }, await admin());
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: ['nombre'] });
    expect(assessmentRepository.actualizar).not.toHaveBeenCalled();
  });

  it('Validación de datos: responde 400 VALORES_NUMERICOS_INVALIDOS con valores menores o iguales a cero', async () => {
    const { base } = await levantar();
    const respuesta = await llamar('PUT', `${base}/assessments/${idAssessment}`, { ...validoAssessment, tiempoLimiteMin: 0, cantidadPreguntas: -1 }, await admin());
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'VALORES_NUMERICOS_INVALIDOS', campos: ['tiempoLimiteMin', 'cantidadPreguntas'] });
  });

  it('Cantidad de preguntas inferior a las registradas: responde 400 CANTIDAD_PREGUNTAS_INFERIOR_A_REGISTRADAS', async () => {
    const { base, assessmentRepository } = await levantar();
    assessmentRepository.actualizar.mockRejectedValueOnce(new CantidadPreguntasInferiorARegistradas(2, 3));
    const respuesta = await llamar('PUT', `${base}/assessments/${idAssessment}`, { ...validoAssessment, cantidadPreguntas: 2 }, await admin());
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CANTIDAD_PREGUNTAS_INFERIOR_A_REGISTRADAS' });
  });

  it('Assessment con envíos: responde 409 ASSESSMENT_CON_ENVIOS', async () => {
    const { base, assessmentRepository } = await levantar();
    assessmentRepository.actualizar.mockRejectedValueOnce(new AssessmentConEnvios('modificar'));
    const respuesta = await llamar('PUT', `${base}/assessments/${idAssessment}`, validoAssessment, await admin());
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toMatchObject({ codigo: 'ASSESSMENT_CON_ENVIOS' });
  });

  it('responde 404 si el assessment no existe y 400 si el identificador no es válido', async () => {
    const { base, assessmentRepository } = await levantar();
    assessmentRepository.actualizar.mockRejectedValueOnce(new AssessmentNoEncontrado());
    expect((await llamar('PUT', `${base}/assessments/${idAssessment}`, validoAssessment, await admin())).status).toBe(404);
    const invalido = await llamar('PUT', `${base}/assessments/xyz`, validoAssessment, await admin());
    expect(invalido.status).toBe(400);
    expect(await invalido.json()).toMatchObject({ codigo: 'IDENTIFICADOR_INVALIDO' });
  });
});

describe('HU-R2-002 · Eliminación y desactivación de assessment (HTTP)', () => {
  it('Eliminación de assessment: responde 204 sin cuerpo', async () => {
    const { base, assessmentRepository } = await levantar();
    const respuesta = await llamar('DELETE', `${base}/assessments/${idAssessment}`, undefined, await admin());
    expect(respuesta.status).toBe(204);
    expect(await respuesta.text()).toBe('');
    expect(assessmentRepository.eliminar).toHaveBeenCalledWith(idAssessment);
  });

  it('Desactivación de assessment con envíos: responde 409 ASSESSMENT_CON_ENVIOS ofreciendo desactivarlo', async () => {
    const { base, assessmentRepository } = await levantar();
    assessmentRepository.eliminar.mockRejectedValueOnce(new AssessmentConEnvios('eliminar'));
    const respuesta = await llamar('DELETE', `${base}/assessments/${idAssessment}`, undefined, await admin());
    expect(respuesta.status).toBe(409);
    const cuerpo = (await respuesta.json()) as { codigo: string; mensaje: string };
    expect(cuerpo.codigo).toBe('ASSESSMENT_CON_ENVIOS');
    expect(cuerpo.mensaje).toMatch(/desactiv/i);
  });

  it('responde 404 al eliminar un assessment que no existe', async () => {
    const { base, assessmentRepository } = await levantar();
    assessmentRepository.eliminar.mockRejectedValueOnce(new AssessmentNoEncontrado());
    expect((await llamar('DELETE', `${base}/assessments/${idAssessment}`, undefined, await admin())).status).toBe(404);
  });

  it.each([true, false])('Desactivación de assessment con envíos: PATCH estado activo=%s responde 200', async (activo) => {
    const { base, assessmentRepository } = await levantar();
    const respuesta = await llamar('PATCH', `${base}/assessments/${idAssessment}/estado`, { activo }, await admin());
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({ id: idAssessment, activo });
    expect(assessmentRepository.cambiarEstado).toHaveBeenCalledWith(idAssessment, activo);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS si activo no es booleano y 404 si el assessment no existe', async () => {
    const { base, assessmentRepository } = await levantar();
    const sinActivo = await llamar('PATCH', `${base}/assessments/${idAssessment}/estado`, { activo: 'si' }, await admin());
    expect(sinActivo.status).toBe(400);
    expect(await sinActivo.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: ['activo'] });
    assessmentRepository.cambiarEstado.mockRejectedValueOnce(new AssessmentNoEncontrado());
    expect((await llamar('PATCH', `${base}/assessments/${idAssessment}/estado`, { activo: true }, await admin())).status).toBe(404);
  });

  it('Assessment desactivado: asignarlo responde 409 ASSESSMENT_INACTIVO', async () => {
    const { base, asignacionRepository } = await levantar();
    asignacionRepository.asignar.mockRejectedValueOnce(new AssessmentInactivo());
    const respuesta = await llamar(
      'POST',
      `${base}/assessments/${idAssessment}/asignaciones`,
      { idsCandidatos: ['7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18'] },
      await admin(),
    );
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toMatchObject({ codigo: 'ASSESSMENT_INACTIVO' });
  });
});

describe('HU-R2-003 · Edición y eliminación de preguntas y casos (HTTP)', () => {
  it('Edición de pregunta: responde 200 con la pregunta actualizada', async () => {
    const { base, preguntaRepository } = await levantar();
    const respuesta = await llamar('PUT', `${base}/preguntas/${idPregunta}`, validaPregunta, await admin());
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({ id: idPregunta, idAssessment, orden: 2, titulo: 'Suma', puntaje: 10 });
    expect(preguntaRepository.actualizar).toHaveBeenCalledTimes(1);
  });

  it('Edición de pregunta: aplica las validaciones de la creación (400)', async () => {
    const { base, preguntaRepository } = await levantar();
    const sinTitulo = await llamar('PUT', `${base}/preguntas/${idPregunta}`, { ...validaPregunta, titulo: undefined }, await admin());
    expect(sinTitulo.status).toBe(400);
    expect(await sinTitulo.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: ['titulo'] });
    const puntaje = await llamar('PUT', `${base}/preguntas/${idPregunta}`, { ...validaPregunta, puntaje: 0 }, await admin());
    expect(await puntaje.json()).toMatchObject({ codigo: 'VALORES_NUMERICOS_INVALIDOS' });
    expect(preguntaRepository.actualizar).not.toHaveBeenCalled();
  });

  it('Eliminación de pregunta: responde 204, y 404 si no existe', async () => {
    const { base, preguntaRepository } = await levantar();
    expect((await llamar('DELETE', `${base}/preguntas/${idPregunta}`, undefined, await admin())).status).toBe(204);
    expect(preguntaRepository.eliminar).toHaveBeenCalledWith(idPregunta);
    preguntaRepository.eliminar.mockRejectedValueOnce(new PreguntaNoEncontrada());
    expect((await llamar('DELETE', `${base}/preguntas/${idPregunta}`, undefined, await admin())).status).toBe(404);
  });

  it('Edición de casos de prueba: responde 200 con el caso actualizado y 400 sin salida esperada', async () => {
    const { base, casoPruebaRepository } = await levantar();
    const respuesta = await llamar('PUT', `${base}/casos-prueba/${idCaso}`, validoCaso, await admin());
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ id: idCaso, idPregunta, orden: 1, ...validoCaso });
    const sinSalida = await llamar('PUT', `${base}/casos-prueba/${idCaso}`, { ...validoCaso, salidaEsperada: undefined }, await admin());
    expect(sinSalida.status).toBe(400);
    expect(casoPruebaRepository.actualizar).toHaveBeenCalledTimes(1);
  });

  it('Edición de casos de prueba: entrada que no es texto responde 400 y entrada omitida se toma vacía', async () => {
    const { base, casoPruebaRepository } = await levantar();
    const numerica = await llamar('PUT', `${base}/casos-prueba/${idCaso}`, { ...validoCaso, entrada: 5 }, await admin());
    expect(numerica.status).toBe(400);
    await llamar('PUT', `${base}/casos-prueba/${idCaso}`, { salidaEsperada: '5', esOculto: false }, await admin());
    expect(casoPruebaRepository.actualizar).toHaveBeenCalledWith(idCaso, { entrada: '', salidaEsperada: '5', esOculto: false });
  });

  it('Edición de casos de prueba: elimina un caso con 204, y 404 si no existe', async () => {
    const { base, casoPruebaRepository } = await levantar();
    expect((await llamar('DELETE', `${base}/casos-prueba/${idCaso}`, undefined, await admin())).status).toBe(204);
    casoPruebaRepository.eliminar.mockRejectedValueOnce(new CasoPruebaNoEncontrado());
    const respuesta = await llamar('DELETE', `${base}/casos-prueba/${idCaso}`, undefined, await admin());
    expect(respuesta.status).toBe(404);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CASO_PRUEBA_NO_ENCONTRADO' });
  });

  it('Pregunta en assessment con envíos: modificar o eliminar responde 409 ASSESSMENT_CON_ENVIOS', async () => {
    const { base, preguntaRepository, casoPruebaRepository } = await levantar();
    preguntaRepository.actualizar.mockRejectedValueOnce(new AssessmentConEnvios('modificar'));
    preguntaRepository.eliminar.mockRejectedValueOnce(new AssessmentConEnvios('modificar'));
    casoPruebaRepository.actualizar.mockRejectedValueOnce(new AssessmentConEnvios('modificar'));
    casoPruebaRepository.eliminar.mockRejectedValueOnce(new AssessmentConEnvios('modificar'));
    const respuestas = [
      await llamar('PUT', `${base}/preguntas/${idPregunta}`, validaPregunta, await admin()),
      await llamar('DELETE', `${base}/preguntas/${idPregunta}`, undefined, await admin()),
      await llamar('PUT', `${base}/casos-prueba/${idCaso}`, validoCaso, await admin()),
      await llamar('DELETE', `${base}/casos-prueba/${idCaso}`, undefined, await admin()),
    ];
    for (const respuesta of respuestas) {
      expect(respuesta.status).toBe(409);
      expect(await respuesta.json()).toMatchObject({ codigo: 'ASSESSMENT_CON_ENVIOS' });
    }
  });
});

describe('HU-R2-001 a HU-R2-003 · Autorización de las rutas de gestión', () => {
  it.each([
    ['PUT', `/assessments/${idAssessment}`, validoAssessment],
    ['DELETE', `/assessments/${idAssessment}`, undefined],
    ['PATCH', `/assessments/${idAssessment}/estado`, { activo: false }],
    ['PUT', `/preguntas/${idPregunta}`, validaPregunta],
    ['DELETE', `/preguntas/${idPregunta}`, undefined],
    ['PUT', `/casos-prueba/${idCaso}`, validoCaso],
    ['DELETE', `/casos-prueba/${idCaso}`, undefined],
  ])('%s %s exige sesión (401) y rol de administrador (403)', async (metodo, ruta, cuerpo) => {
    const { base } = await levantar();
    expect((await llamar(metodo, `${base}${ruta}`, cuerpo)).status).toBe(401);
    expect((await llamar(metodo, `${base}${ruta}`, cuerpo, await tokenDe(Rol.Candidato))).status).toBe(403);
  });
});
