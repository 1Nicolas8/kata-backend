import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { HasheadorClave, RepositorioUsuarios } from '../../../autenticacion/aplicacion/puertos.js';
import { Rol, type IdRol } from '../../../autenticacion/dominio/roles.js';
import { EmisorJwt } from '../../../autenticacion/infraestructura/emisorJwt.js';
import type { NuevoAssessment, RepositorioAssessments } from '../../aplicacion/puertos.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const emisor = new EmisorJwt({ llave, reloj: () => new Date('2030-01-01T10:00:00Z') });
const repositorioUsuarios: RepositorioUsuarios = {
  buscarPorCorreo: async () => null,
  crear: async () => {
    throw new Error('no se usa');
  },
};
const hasheador: HasheadorClave = { hashear: async (c) => `hash:${c}`, verificar: async () => false };

const servidores: Server[] = [];
async function levantar() {
  const guardados: NuevoAssessment[] = [];
  const repositorioAssessments: RepositorioAssessments = {
    crear: async (nuevo) => {
      guardados.push(nuevo);
      const { creadoPor: _creadoPor, ...datos } = nuevo;
      return { id: `a-${guardados.length}`, ...datos, activo: true };
    },
  };
  const app = crearApp({ repositorioUsuarios, hasheador, emisorToken: emisor, repositorioAssessments });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return { guardados, base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` };
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

const tokenDe = (rol: IdRol, sub = 'u-admin') => emisor.emitir({ sub, rol });
async function crear(base: string, cuerpo: unknown, token?: string): Promise<Response> {
  return fetch(`${base}/api/administracion/assessments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(cuerpo),
  });
}
const valido = { nombre: 'Evaluación Java', descripcion: 'Lógica', tiempoLimiteMin: 60, cantidadPreguntas: 3 };

describe('HU-R1-004 · Creación de assessment (HTTP)', () => {
  it('responde 201 con el assessment y lo guarda a nombre del administrador de la sesión', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, valido, await tokenDe(Rol.Administrador, 'u-77'));
    expect(respuesta.status).toBe(201);
    expect(await respuesta.json()).toEqual({ id: 'a-1', ...valido, activo: true });
    expect(guardados).toEqual([{ ...valido, creadoPor: 'u-77' }]);
  });

  it('ignora un creadoPor enviado en el cuerpo', async () => {
    const { base, guardados } = await levantar();
    await crear(base, { ...valido, creadoPor: 'otro' }, await tokenDe(Rol.Administrador, 'u-77'));
    expect(guardados[0]?.creadoPor).toBe('u-77');
  });
});

describe('HU-R1-004 · Campos obligatorios (HTTP)', () => {
  it('responde 400 CAMPOS_OBLIGATORIOS listando los campos omitidos', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, { nombre: 'X', tiempoLimiteMin: 10 }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as { codigo: string; campos: string[] };
    expect(cuerpo.codigo).toBe('CAMPOS_OBLIGATORIOS');
    expect(cuerpo.campos).toEqual(['descripcion', 'cantidadPreguntas']);
    expect(guardados).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS con un cuerpo vacío', async () => {
    const { base } = await levantar();
    const respuesta = await crear(base, {}, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { campos: string[] }).campos).toEqual([
      'nombre',
      'descripcion',
      'tiempoLimiteMin',
      'cantidadPreguntas',
    ]);
  });
});

describe('HU-R1-004 · Valores numéricos inválidos (HTTP)', () => {
  it.each([
    ['cero', 0],
    ['negativo', -3],
    ['texto', '10'],
  ])('responde 400 VALORES_NUMERICOS_INVALIDOS con un tiempo límite %s', async (_n, valor) => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, { ...valido, tiempoLimiteMin: valor }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as { codigo: string; campos: string[] };
    expect(cuerpo.codigo).toBe('VALORES_NUMERICOS_INVALIDOS');
    expect(cuerpo.campos).toEqual(['tiempoLimiteMin']);
    expect(guardados).toHaveLength(0);
  });

  it('responde 400 con una cantidad de preguntas menor o igual a cero', async () => {
    const { base } = await levantar();
    const respuesta = await crear(base, { ...valido, cantidadPreguntas: 0 }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { campos: string[] }).campos).toEqual(['cantidadPreguntas']);
  });

  it('responde 400 NOMBRE_INVALIDO con un nombre de más de 150 caracteres', async () => {
    const { base } = await levantar();
    const respuesta = await crear(base, { ...valido, nombre: 'n'.repeat(151) }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('NOMBRE_INVALIDO');
  });
});

describe('HU-R1-001 · Acceso no autorizado por rol (HTTP) aplicado a la creación de assessments', () => {
  it('responde 403 a un candidato y no crea nada', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, valido, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
    expect(guardados).toHaveLength(0);
  });

  it('responde 401 sin token', async () => {
    const { base, guardados } = await levantar();
    expect((await crear(base, valido)).status).toBe(401);
    expect(guardados).toHaveLength(0);
  });
});

describe('HU-R1-004 · Tope de valores numéricos (HTTP)', () => {
  it.each([
    ['tiempo límite 601', { tiempoLimiteMin: 601 }, ['tiempoLimiteMin']],
    ['cantidad de preguntas 51', { cantidadPreguntas: 51 }, ['cantidadPreguntas']],
    ['tiempo límite 40000', { tiempoLimiteMin: 40000 }, ['tiempoLimiteMin']],
  ])('%s responde 400 VALORES_NUMERICOS_INVALIDOS', async (_nombre, cambio, campos) => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, { ...valido, ...cambio }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as { codigo: string; campos: string[] };
    expect(cuerpo.codigo).toBe('VALORES_NUMERICOS_INVALIDOS');
    expect(cuerpo.campos).toEqual(campos);
    expect(guardados).toHaveLength(0);
  });

  it('acepta 600 minutos y 50 preguntas', async () => {
    const { base } = await levantar();
    const respuesta = await crear(
      base,
      { ...valido, tiempoLimiteMin: 600, cantidadPreguntas: 50 },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(201);
  });
});
