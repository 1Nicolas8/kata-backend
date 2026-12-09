import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from './app.js';
import type { PasswordHasher, UsuarioRepository, UsuarioRegistrado } from './modules/authentication/application/ports.js';
import { Rol } from './modules/authentication/domain/roles.js';
import { JwtTokenIssuer } from './modules/authentication/infrastructure/jwtTokenIssuer.js';
import { createAuthenticationMiddleware } from './modules/authentication/infrastructure/http/authenticationMiddleware.js';
import { requireRole } from './modules/authentication/infrastructure/http/roleMiddleware.js';
import { errorHandler } from './modules/authentication/infrastructure/http/errorTranslator.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const ahora = new Date('2030-01-01T10:00:00Z');

const usuarios: UsuarioRegistrado[] = [
  { id: 'u-1', nombre: 'Ana Admin', correo: 'ana@ejemplo.com', hashClave: 'hash:ClaveSegura1', rol: Rol.Administrador, activo: true },
  { id: 'u-2', nombre: 'Carlos Candidato', correo: 'carlos@ejemplo.com', hashClave: 'hash:OtraClave123', rol: Rol.Candidato, activo: true },
];

const usuarioRepository: UsuarioRepository = {
  buscarPorCorreo: async (correo) => usuarios.find((u) => u.correo === correo) ?? null,
  crear: async () => {
    throw new Error('no usado');
  },
};
const passwordHasher: PasswordHasher = {
  hashear: async (clave) => `hash:${clave}`,
  verificar: async (clave, hash) => hash === `hash:${clave}`,
};

const servidores: Server[] = [];
async function levantar(app: express.Express): Promise<string> {
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

function emisorCon(clock: () => Date): JwtTokenIssuer {
  return new JwtTokenIssuer({ llave, clock });
}
function appCompleta(clock: () => Date = () => ahora): express.Express {
  return crearApp({ usuarioRepository, passwordHasher, tokenIssuer: emisorCon(clock) });
}
function iniciarSesion(base: string, cuerpo: string, tipo = 'application/json'): Promise<Response> {
  return fetch(`${base}/api/autenticacion/inicio-sesion`, {
    method: 'POST',
    headers: { 'Content-Type': tipo },
    body: cuerpo,
  });
}

describe('HU-R1-001 · Inicio de sesión exitoso (HTTP)', () => {
  it('responde 200 con token y datos del usuario', async () => {
    const base = await levantar(appCompleta());
    const respuesta = await iniciarSesion(base, JSON.stringify({ correo: 'ana@ejemplo.com', clave: 'ClaveSegura1' }));
    expect(respuesta.status).toBe(200);
    const cuerpo = (await respuesta.json()) as { token: string; usuario: unknown };
    expect(typeof cuerpo.token).toBe('string');
    expect(cuerpo.usuario).toEqual({ id: 'u-1', nombre: 'Ana Admin', rol: Rol.Administrador });
    expect(JSON.stringify(cuerpo)).not.toContain('hash');
  });
});

describe('HU-R1-001 · Credenciales inválidas (HTTP)', () => {
  it('responde 401 con el mismo mensaje para correo inexistente y clave incorrecta', async () => {
    const base = await levantar(appCompleta());
    const inexistente = await iniciarSesion(base, JSON.stringify({ correo: 'nadie@ejemplo.com', clave: 'ClaveSegura1' }));
    const incorrecta = await iniciarSesion(base, JSON.stringify({ correo: 'ana@ejemplo.com', clave: 'equivocada' }));
    expect(inexistente.status).toBe(401);
    expect(incorrecta.status).toBe(401);
    const a = (await inexistente.json()) as { codigo: string; mensaje: string };
    const b = (await incorrecta.json()) as { codigo: string; mensaje: string };
    expect(a).toEqual(b);
    expect(a.codigo).toBe('CREDENCIALES_INVALIDAS');
  });
});

describe('HU-R1-001 · Campos obligatorios (HTTP)', () => {
  it('responde 400 con los campos faltantes', async () => {
    const base = await levantar(appCompleta());
    const respuesta = await iniciarSesion(base, JSON.stringify({ correo: '', clave: '' }));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: ['correo', 'clave'] });
  });

  it.each([
    ['un cuerpo que no es JSON válido', '{no es json', 'application/json'],
    ['un cuerpo con otro tipo de contenido', 'correo=a&clave=b', 'text/plain'],
    ['un cuerpo vacío', '', 'application/json'],
    ['un JSON que no es un objeto', '[1,2]', 'application/json'],
    ['campos que no son texto', JSON.stringify({ correo: 5, clave: { a: 1 } }), 'application/json'],
  ])('trata %s como campos faltantes (400, no 500)', async (_nombre, cuerpo, tipo) => {
    const base = await levantar(appCompleta());
    const respuesta = await iniciarSesion(base, cuerpo, tipo);
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CAMPOS_OBLIGATORIOS', campos: ['correo', 'clave'] });
  });
});

describe('HU-R1-001 · Sesión expirada (HTTP)', () => {
  it('responde 401 SESION_EXPIRADA con un token vencido según el reloj inyectado', async () => {
    const tokenIssuer = emisorCon(() => ahora);
    const token = await tokenIssuer.emitir({ sub: 'u-2', rol: Rol.Candidato });
    const relojAdelantado = () => new Date(ahora.getTime() + 61 * 60 * 1000);
    const app = express();
    app.get('/protegida', createAuthenticationMiddleware({ tokenIssuer: emisorCon(relojAdelantado) }), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);
    const base = await levantar(app);
    const respuesta = await fetch(`${base}/protegida`, { headers: { Authorization: `Bearer ${token}` } });
    expect(respuesta.status).toBe(401);
    expect(await respuesta.json()).toMatchObject({ codigo: 'SESION_EXPIRADA' });
  });
});

describe('HU-R1-001 · Acceso no autorizado por rol (HTTP)', () => {
  async function appConRutaAdmin(): Promise<{ base: string; tokenIssuer: JwtTokenIssuer }> {
    const tokenIssuer = emisorCon(() => ahora);
    const app = express();
    app.get(
      '/solo-admin',
      createAuthenticationMiddleware({ tokenIssuer: tokenIssuer }),
      requireRole(Rol.Administrador),
      (req, res) => {
        res.json({ sub: req.sesion?.sub });
      },
    );
    app.use(errorHandler);
    return { base: await levantar(app), tokenIssuer };
  }

  it('responde 403 para un candidato en una ruta de administrador', async () => {
    const { base, tokenIssuer } = await appConRutaAdmin();
    const token = await tokenIssuer.emitir({ sub: 'u-2', rol: Rol.Candidato });
    const respuesta = await fetch(`${base}/solo-admin`, { headers: { Authorization: `Bearer ${token}` } });
    expect(respuesta.status).toBe(403);
    expect(await respuesta.json()).toMatchObject({ codigo: 'ACCESO_DENEGADO' });
  });

  it('permite al administrador y deja la sesión en la petición', async () => {
    const { base, tokenIssuer } = await appConRutaAdmin();
    const token = await tokenIssuer.emitir({ sub: 'u-1', rol: Rol.Administrador });
    const respuesta = await fetch(`${base}/solo-admin`, { headers: { Authorization: `Bearer ${token}` } });
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ sub: 'u-1' });
  });
});

describe('HU-R1-002 · Acceso posterior al cierre (HTTP)', () => {
  async function appProtegida(): Promise<string> {
    const app = express();
    app.get('/protegida', createAuthenticationMiddleware({ tokenIssuer: emisorCon(() => ahora) }), (_req, res) => {
      res.json({ ok: true });
    });
    app.use(errorHandler);
    return levantar(app);
  }

  it.each([
    ['sin cabecera Authorization', undefined],
    ['con esquema distinto de Bearer', 'Basic abc'],
    ['con Bearer sin token', 'Bearer '],
    ['con un token con formato incorrecto', 'Bearer esto-no-es-un-jwt'],
  ])('responde 401 TOKEN_INVALIDO %s', async (_nombre, cabecera) => {
    const base = await appProtegida();
    const respuesta = await fetch(`${base}/protegida`, {
      headers: cabecera === undefined ? {} : { Authorization: cabecera },
    });
    expect(respuesta.status).toBe(401);
    expect(await respuesta.json()).toMatchObject({ codigo: 'TOKEN_INVALIDO' });
  });

  it('no existe un endpoint de cierre de sesión', async () => {
    const base = await levantar(appCompleta());
    const respuesta = await fetch(`${base}/api/autenticacion/cierre-sesion`, { method: 'POST' });
    expect(respuesta.status).toBe(404);
  });
});

describe('Seguridad y salud de la capa HTTP', () => {
  it('GET /api/salud responde ok sin autenticación y sin X-Powered-By', async () => {
    const base = await levantar(appCompleta());
    const respuesta = await fetch(`${base}/api/salud`);
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ estado: 'ok' });
    expect(respuesta.headers.get('x-powered-by')).toBeNull();
  });

  it('acepta un cuerpo JSON de 200 kb (la creación completa de un assessment lleva varias plantillas)', async () => {
    const base = await levantar(appCompleta());
    const medio = JSON.stringify({ correo: 'a@b.com', clave: 'x'.repeat(200 * 1024) });
    const respuesta = await iniciarSesion(base, medio);
    expect(respuesta.status).not.toBe(413);
  });

  it('rechaza un cuerpo JSON mayor a 1 MB con 413 sin filtrar detalles', async () => {
    const base = await levantar(appCompleta());
    const grande = JSON.stringify({ correo: 'a@b.com', clave: 'x'.repeat(1100 * 1024) });
    const respuesta = await iniciarSesion(base, grande);
    expect(respuesta.status).toBe(413);
    const cuerpo = (await respuesta.json()) as { codigo: string; mensaje: string };
    expect(cuerpo.codigo).toBe('CUERPO_DEMASIADO_GRANDE');
  });

  it('un error no reconocido responde 500 genérico sin filtrar información', async () => {
    const app = express();
    app.get('/falla', () => {
      throw new Error('detalle interno secreto en /ruta/interna');
    });
    app.use(errorHandler);
    const base = await levantar(app);
    const respuesta = await fetch(`${base}/falla`);
    expect(respuesta.status).toBe(500);
    const texto = await respuesta.text();
    expect(texto).not.toContain('secreto');
    expect(texto).not.toContain('ruta');
    expect(JSON.parse(texto)).toMatchObject({ codigo: 'ERROR_INTERNO' });
  });
});

describe('HU-R2-005 · Inicio de sesión con cuenta inactiva (HTTP)', () => {
  const inactivo = { id: 'u-2', nombre: 'Cai Candidato', correo: 'cai@ejemplo.com', rol: Rol.Candidato, activo: false };
  function appConCuenta(estado: { activo: boolean }): express.Express {
    return crearApp({
      usuarioRepository: {
        buscarPorCorreo: async (correo) =>
          correo === inactivo.correo
            ? { ...inactivo, activo: estado.activo, hashClave: await passwordHasher.hashear('ClaveSegura1') }
            : null,
        crear: async () => {
          throw new Error('no se usa');
        },
      },
      passwordHasher,
      tokenIssuer: emisorCon(() => ahora),
    });
  }

  it('con contraseña correcta responde 403 CUENTA_INACTIVA y no entrega token', async () => {
    const base = await levantar(appConCuenta({ activo: false }));
    const respuesta = await iniciarSesion(base, JSON.stringify({ correo: inactivo.correo, clave: 'ClaveSegura1' }));
    expect(respuesta.status).toBe(403);
    const cuerpo = await respuesta.json();
    expect(cuerpo.codigo).toBe('CUENTA_INACTIVA');
    expect(JSON.stringify(cuerpo)).not.toContain('token');
  });

  it('con contraseña incorrecta responde 401 CREDENCIALES_INVALIDAS', async () => {
    const base = await levantar(appConCuenta({ activo: false }));
    const respuesta = await iniciarSesion(base, JSON.stringify({ correo: inactivo.correo, clave: 'Incorrecta99' }));
    expect(respuesta.status).toBe(401);
    expect((await respuesta.json()).codigo).toBe('CREDENCIALES_INVALIDAS');
  });

  it('reactivada, vuelve a iniciar sesión', async () => {
    const estado = { activo: false };
    const base = await levantar(appConCuenta(estado));
    estado.activo = true;
    const respuesta = await iniciarSesion(base, JSON.stringify({ correo: inactivo.correo, clave: 'ClaveSegura1' }));
    expect(respuesta.status).toBe(200);
  });
});
