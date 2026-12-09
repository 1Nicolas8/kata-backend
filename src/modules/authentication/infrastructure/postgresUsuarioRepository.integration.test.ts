import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CorreoYaRegistrado } from '../domain/errors.js';
import { Rol } from '../domain/roles.js';
import { PostgresUsuarioRepository } from './postgresUsuarioRepository.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-${process.pid}-${Date.now()}`;
const correo = (sufijo: string) => `${prefijo}-${sufijo}@ejemplo.test`;

let pool: pg.Pool;
let repository: PostgresUsuarioRepository;

beforeAll(() => {
  if (!urlBaseDatos) {
    throw new Error(
      'Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.',
    );
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  repository = new PostgresUsuarioRepository(pool);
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
    const creado = await repository.crear(nuevo('a'));
    expect(creado.id).toMatch(/^[0-9a-f-]{36}$/);
    const encontrado = await repository.buscarPorCorreo(correo('a'));
    expect(encontrado).toEqual(creado);
    expect(encontrado).toMatchObject({ nombre: 'Usuario de Prueba', rol: Rol.Candidato });
  });

  it('el hashClave leído es el guardado', async () => {
    const datos = nuevo('b');
    await repository.crear(datos);
    expect((await repository.buscarPorCorreo(datos.correo))?.hashClave).toBe(datos.hashClave);
  });

  it('un correo inexistente devuelve null', async () => {
    expect(await repository.buscarPorCorreo(correo('no-existe'))).toBeNull();
  });

  it('un correo duplicado con distinta capitalización falla con CorreoYaRegistrado', async () => {
    await repository.crear(nuevo('c'));
    const duplicado = { ...nuevo('c'), correo: correo('c').toUpperCase() };
    await expect(repository.crear(duplicado)).rejects.toThrow(CorreoYaRegistrado);
  });
});
