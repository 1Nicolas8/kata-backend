import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CorreoYaRegistrado } from '../dominio/errores.js';
import { Rol } from '../dominio/roles.js';
import { RepositorioUsuariosPostgres } from './repositorioUsuariosPostgres.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-${process.pid}-${Date.now()}`;
const correo = (sufijo: string) => `${prefijo}-${sufijo}@ejemplo.test`;

let pool: pg.Pool;
let repositorio: RepositorioUsuariosPostgres;

beforeAll(() => {
  if (!urlBaseDatos) {
    throw new Error(
      'Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.',
    );
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  repositorio = new RepositorioUsuariosPostgres(pool);
});

afterEach(async () => {
  await pool.query('DELETE FROM usuarios WHERE correo LIKE $1', [`${prefijo}-%`]);
});

afterAll(async () => {
  await pool?.end();
});

const nuevo = (sufijo: string) => ({
  nombre: 'Usuario de Prueba',
  correo: correo(sufijo),
  hashClave: '$2b$04$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234',
  rol: Rol.Candidato,
});

describe('HU-R1-003 · Persistencia de usuarios en PostgreSQL', () => {
  it('crea un usuario y lo encuentra por correo', async () => {
    const creado = await repositorio.crear(nuevo('a'));
    expect(creado.id).toMatch(/^[0-9a-f-]{36}$/);
    const encontrado = await repositorio.buscarPorCorreo(correo('a'));
    expect(encontrado).toEqual(creado);
    expect(encontrado).toMatchObject({ nombre: 'Usuario de Prueba', rol: Rol.Candidato });
  });

  it('el hashClave leído es el guardado', async () => {
    const datos = nuevo('b');
    await repositorio.crear(datos);
    expect((await repositorio.buscarPorCorreo(datos.correo))?.hashClave).toBe(datos.hashClave);
  });

  it('un correo inexistente devuelve null', async () => {
    expect(await repositorio.buscarPorCorreo(correo('no-existe'))).toBeNull();
  });

  it('un correo duplicado con distinta capitalización falla con CorreoYaRegistrado', async () => {
    await repositorio.crear(nuevo('c'));
    const duplicado = { ...nuevo('c'), correo: correo('c').toUpperCase() };
    await expect(repositorio.crear(duplicado)).rejects.toThrow(CorreoYaRegistrado);
  });
});
