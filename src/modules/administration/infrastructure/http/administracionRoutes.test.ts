import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type {
  PasswordHasher,
  NuevoUsuario,
  UsuarioRepository,
  UsuarioRegistrado,
} from '../../../authentication/application/ports.js';
import { CorreoYaRegistrado } from '../../../authentication/domain/errors.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const clock = () => new Date('2030-01-01T10:00:00Z');
const tokenIssuer = new JwtTokenIssuer({ llave, clock });

function crearRepositorio() {
  const guardados: UsuarioRegistrado[] = [
    { id: 'u-1', nombre: 'Ana Admin', correo: 'ana@ejemplo.com', hashClave: 'hash:ClaveSegura1', rol: Rol.Administrador, activo: true },
  ];
  const repository: UsuarioRepository = {
    buscarPorCorreo: async (correo) => guardados.find((u) => u.correo === correo) ?? null,
    crear: async (nuevo: NuevoUsuario) => {
      if (guardados.some((u) => u.correo.toLowerCase() === nuevo.correo.toLowerCase())) throw new CorreoYaRegistrado();
      const usuario = { id: `u-${guardados.length + 1}`, activo: true, ...nuevo };
      guardados.push(usuario);
      return usuario;
    },
  };
  return { guardados, repository };
}
const passwordHasher: PasswordHasher = {
  hashear: async (clave) => `hash:${clave}`,
  verificar: async (clave, hash) => hash === `hash:${clave}`,
};

const servidores: Server[] = [];
async function levantar() {
  const { guardados, repository } = crearRepositorio();
  const app = crearApp({ usuarioRepository: repository, passwordHasher, tokenIssuer: tokenIssuer });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return { guardados, base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` };
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

async function tokenDe(rol: IdRol): Promise<string> {
  return tokenIssuer.emitir({ sub: 'u-x', rol });
}
async function crearCandidato(base: string, cuerpo: unknown, token?: string): Promise<Response> {
  return fetch(`${base}/api/administracion/candidatos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(cuerpo),
  });
}
const valido = { nombre: 'Carla Candidata', correo: 'carla@ejemplo.com', clave: 'ClaveSegura1' };

describe('HU-R1-003 · Creación de candidato (HTTP)', () => {
  it('responde 201, crea la cuenta con rol Candidato y guarda un hash, no la clave', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crearCandidato(base, valido, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(201);
    const cuerpo = (await respuesta.json()) as Record<string, unknown>;
    expect(cuerpo).toEqual({ id: 'u-2', nombre: 'Carla Candidata', correo: 'carla@ejemplo.com', rol: Rol.Candidato });
    const guardado = guardados.find((u) => u.correo === 'carla@ejemplo.com');
    expect(guardado?.rol).toBe(Rol.Candidato);
    expect(guardado?.hashClave).not.toBe('ClaveSegura1');
    expect(JSON.stringify(cuerpo)).not.toContain('hashClave');
    expect(JSON.stringify(cuerpo)).not.toContain('ClaveSegura1');
  });

  it('ignora un rol enviado en el cuerpo', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crearCandidato(base, { ...valido, rol: Rol.Administrador }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(201);
    expect(((await respuesta.json()) as { rol: number }).rol).toBe(Rol.Candidato);
    expect(guardados.find((u) => u.correo === 'carla@ejemplo.com')?.rol).toBe(Rol.Candidato);
  });
});

describe('HU-R1-003 · Campos obligatorios (HTTP)', () => {
  it.each([
    ['nombre', { correo: valido.correo, clave: valido.clave }],
    ['correo', { nombre: valido.nombre, clave: valido.clave }],
    ['clave', { nombre: valido.nombre, correo: valido.correo }],
  ])('responde 400 CAMPOS_OBLIGATORIOS al omitir %s y no crea nada', async (campo, cuerpo) => {
    const { base, guardados } = await levantar();
    const respuesta = await crearCandidato(base, cuerpo, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: [campo] });
    expect(guardados).toHaveLength(1);
  });

  it('lista todos los campos faltantes cuando el cuerpo no es un objeto', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crearCandidato(base, [1], await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: ['nombre', 'correo', 'clave'] });
    expect(guardados).toHaveLength(1);
  });
});

describe('HU-R1-003 · Correo duplicado (HTTP)', () => {
  it('responde 409 CORREO_YA_REGISTRADO, también con distinta capitalización', async () => {
    const { base } = await levantar();
    const token = await tokenDe(Rol.Administrador);
    const exacto = await crearCandidato(base, { ...valido, correo: 'ana@ejemplo.com' }, token);
    const mayusculas = await crearCandidato(base, { ...valido, correo: 'ANA@Ejemplo.com' }, token);
    expect(exacto.status).toBe(409);
    expect(mayusculas.status).toBe(409);
    expect(await mayusculas.json()).toMatchObject({ codigo: 'CORREO_YA_REGISTRADO' });
  });
});

describe('HU-R1-003 · Formato de datos inválido (HTTP)', () => {
  it('responde 400 CORREO_INVALIDO con un correo mal formado', async () => {
    const { base } = await levantar();
    const respuesta = await crearCandidato(base, { ...valido, correo: 'no-es-correo' }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CORREO_INVALIDO' });
  });

  it('responde 400 CLAVE_INVALIDA con una clave de menos de 8 caracteres', async () => {
    const { base } = await levantar();
    const respuesta = await crearCandidato(base, { ...valido, clave: 'corta1' }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CLAVE_INVALIDA' });
  });
});

describe('HU-R1-001 · Acceso no autorizado por rol (HTTP) aplicado a la creación de candidatos', () => {
  it('responde 403 a un candidato con sesión válida y no crea nada', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crearCandidato(base, valido, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toMatchObject({ codigo: 'ACCESO_DENEGADO' });
    expect(guardados).toHaveLength(1);
  });

  it('responde 401 sin token', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crearCandidato(base, valido);
    expect(respuesta.status).toBe(401);
    expect(guardados).toHaveLength(1);
  });
});
