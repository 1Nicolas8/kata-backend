import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';
import { AssessmentConEnvios, AssessmentNoEncontrado, CasoPruebaNoEncontrado, PreguntaNoEncontrada } from '../../domain/errors.js';
import type {
  ActualizacionAssessmentCompleto,
  AdministradorConsultasRepository,
  AssessmentDetalleBase,
  AssessmentRepository,
} from '../../application/ports.js';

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
const idPregunta = '7c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';

const detalle: AssessmentDetalleBase = {
  id: idAssessment,
  nombre: 'Backend',
  descripcion: 'Evaluación',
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
        { id: 'c-1', orden: 1, entrada: '1 2', salidaEsperada: '3', esOculto: false },
        { id: 'c-2', orden: 2, entrada: '5 5', salidaEsperada: '10', esOculto: true },
      ],
    },
  ],
  asignados: [],
  tieneEnvios: false,
};

const servidores: Server[] = [];
async function levantar(falla?: Error) {
  const guardados: Array<[string, ActualizacionAssessmentCompleto]> = [];
  const assessmentRepository = {
    actualizarCompleto: async (id: string, datos: ActualizacionAssessmentCompleto) => {
      if (falla !== undefined) throw falla;
      guardados.push([id, datos]);
    },
  } as unknown as AssessmentRepository;
  const consultasRepository = { obtenerAssessment: async () => detalle } as unknown as AdministradorConsultasRepository;
  const app = crearApp({ usuarioRepository, passwordHasher, tokenIssuer, assessmentRepository, consultasRepository });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return { guardados, base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` };
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

const tokenDe = (rol: IdRol) => tokenIssuer.emitir({ sub: 'u-admin', rol });
async function editar(base: string, cuerpo: unknown, token?: string, id = idAssessment): Promise<Response> {
  return fetch(`${base}/api/administracion/assessments/${id}/completo`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(cuerpo),
  });
}
const casos = [
  { entrada: '1 2', salidaEsperada: '3', esOculto: false },
  { entrada: '5 5', salidaEsperada: '10', esOculto: true },
];
const valido = {
  nombre: 'Backend',
  descripcion: 'Evaluación',
  tiempoLimiteMin: 60,
  preguntas: [{ id: idPregunta, titulo: 'Suma', descripcion: 'x', puntaje: 10, lenguajes: [{ id: 1, plantillaCodigo: null }], casos }],
};

describe('HU-R2-001 · Edición completa y atómica del assessment (HTTP)', () => {
  it('responde 200 con el detalle actualizado y pasa el estado final de las preguntas al repositorio', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await editar(base, valido, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ ...detalle, faltantes: [] });
    expect(guardados).toEqual([
      [
        idAssessment,
        {
          nombre: 'Backend',
          descripcion: 'Evaluación',
          tiempoLimiteMin: 60,
          preguntas: [{ id: idPregunta, titulo: 'Suma', descripcion: 'x', puntaje: 10, lenguajes: [{ id: 1, plantillaCodigo: null }], casos }],
        },
      ],
    ]);
  });

  it('sin preguntas solo envía nombre, descripción y tiempo', async () => {
    const { base, guardados } = await levantar();
    const { preguntas: _p, ...sinPreguntas } = valido;
    expect((await editar(base, sinPreguntas, await tokenDe(Rol.Administrador))).status).toBe(200);
    expect(guardados[0]?.[1]).toEqual({ nombre: 'Backend', descripcion: 'Evaluación', tiempoLimiteMin: 60 });
  });

  it('trata preguntas: null como omitidas', async () => {
    const { base, guardados } = await levantar();
    await editar(base, { ...valido, preguntas: null }, await tokenDe(Rol.Administrador));
    expect(guardados[0]?.[1]).toEqual({ nombre: 'Backend', descripcion: 'Evaluación', tiempoLimiteMin: 60 });
  });

  it('responde 400 CAMPOS_OBLIGATORIOS y no guarda', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await editar(base, { nombre: 'X' }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: ['descripcion', 'tiempoLimiteMin'] });
    expect(guardados).toHaveLength(0);
  });

  it('responde 400 PREGUNTA_INCOMPLETA si una pregunta no tiene caso oculto', async () => {
    const { base, guardados } = await levantar();
    const cuerpo = { ...valido, preguntas: [{ ...valido.preguntas[0]!, casos: [casos[0]] }] };
    const respuesta = await editar(base, cuerpo, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'PREGUNTA_INCOMPLETA' });
    expect(guardados).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS si preguntas no es una lista', async () => {
    const { base } = await levantar();
    const respuesta = await editar(base, { ...valido, preguntas: 'x' }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: ['preguntas'] });
  });

  it('responde 400 IDENTIFICADOR_INVALIDO para ids mal formados (assessment, pregunta, caso) o que no son texto', async () => {
    const { base, guardados } = await levantar();
    const token = await tokenDe(Rol.Administrador);
    expect(await (await editar(base, valido, token, 'no-uuid')).json()).toMatchObject({ codigo: 'IDENTIFICADOR_INVALIDO' });
    const conId = (id: unknown, casosEnviados = casos) => ({ ...valido, preguntas: [{ ...valido.preguntas[0]!, id, casos: casosEnviados }] });
    expect(await (await editar(base, conId('xyz'), token)).json()).toMatchObject({ codigo: 'IDENTIFICADOR_INVALIDO' });
    expect(await (await editar(base, conId(123), token)).json()).toMatchObject({ codigo: 'IDENTIFICADOR_INVALIDO' });
    const casoMalo = [{ ...casos[0]!, id: 'xyz' }, casos[1]!];
    expect(await (await editar(base, conId(idPregunta, casoMalo), token)).json()).toMatchObject({ codigo: 'IDENTIFICADOR_INVALIDO' });
    expect(guardados).toHaveLength(0);
  });

  it('exige sesión de administrador', async () => {
    const { base } = await levantar();
    expect((await editar(base, valido)).status).toBe(401);
    expect((await editar(base, valido, await tokenDe(Rol.Candidato))).status).toBe(403);
  });

  it.each([
    ['ASSESSMENT_NO_ENCONTRADO', 404, new AssessmentNoEncontrado()],
    ['PREGUNTA_NO_ENCONTRADA', 404, new PreguntaNoEncontrada()],
    ['CASO_PRUEBA_NO_ENCONTRADO', 404, new CasoPruebaNoEncontrado()],
    ['ASSESSMENT_CON_ENVIOS', 409, new AssessmentConEnvios('modificar')],
  ])('traduce %s a %i', async (codigo, estado, error) => {
    const { base } = await levantar(error);
    const respuesta = await editar(base, valido, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(estado);
    expect(await respuesta.json()).toMatchObject({ codigo });
  });
});
