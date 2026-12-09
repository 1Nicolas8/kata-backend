import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from './app.js';
import type { PasswordHasher, UsuarioRepository } from './modules/authentication/application/ports.js';
import { Rol } from './modules/authentication/domain/roles.js';
import { JwtTokenIssuer } from './modules/authentication/infrastructure/jwtTokenIssuer.js';

const tokenIssuer = new JwtTokenIssuer({ llave: 'llave-de-prueba-con-al-menos-32-bytes!!', clock: () => new Date('2030-01-01T10:00:00Z') });
const usuarioRepository: UsuarioRepository = {
  buscarPorCorreo: async () => null,
  crear: async (n) => ({ id: 'u-9', activo: true, ...n }),
};
const passwordHasher: PasswordHasher = { hashear: async (c) => `hash:${c}`, verificar: async () => false };

const servidores: Server[] = [];
async function levantar(): Promise<string> {
  const app = crearApp({ usuarioRepository, passwordHasher, tokenIssuer: tokenIssuer });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

describe('Seguridad y salud de la capa HTTP · ruta inexistente', () => {
  it('responde 404 en JSON con RUTA_NO_ENCONTRADA', async () => {
    const base = await levantar();
    const respuesta = await fetch(`${base}/api/no-existe`);
    expect(respuesta.status).toBe(404);
    expect(respuesta.headers.get('content-type')).toContain('application/json');
    const cuerpo = (await respuesta.json()) as { codigo: string; mensaje: string };
    expect(cuerpo.codigo).toBe('RUTA_NO_ENCONTRADA');
    expect(typeof cuerpo.mensaje).toBe('string');
  });
});

describe('HU-R1-002 · Esquema Bearer sin distinguir mayúsculas (HTTP)', () => {
  it.each(['Bearer', 'bearer', 'BEARER'])('acepta el esquema %s con un solo espacio', async (esquema) => {
    const base = await levantar();
    const token = await tokenIssuer.emitir({ sub: 'u-1', rol: Rol.Administrador });
    const respuesta = await fetch(`${base}/api/administracion/candidatos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `${esquema} ${token}` },
      body: JSON.stringify({ nombre: 'N', correo: 'n@ejemplo.com', clave: 'ClaveSegura1' }),
    });
    expect(respuesta.status).toBe(201);
  });

  it('rechaza con más de un espacio entre esquema y token', async () => {
    const base = await levantar();
    const token = await tokenIssuer.emitir({ sub: 'u-1', rol: Rol.Administrador });
    const respuesta = await fetch(`${base}/api/administracion/candidatos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `bearer  ${token}` },
      body: '{}',
    });
    expect(respuesta.status).toBe(401);
  });
});
