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
  await pool.query('DELETE FROM evaluaciones WHERE nombre LIKE $1', [`${prefijo}-%`]);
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

describe('HU-R2-005 · Estado de la cuenta en PostgreSQL', () => {
  it('buscarPorCorreo devuelve también las cuentas inactivas, con activo false', async () => {
    const creado = await repository.crear(nuevo('i'));
    expect(creado.activo).toBe(true);
    await repository.cambiarEstadoCandidato(creado.id, false);
    expect(await repository.buscarPorCorreo(correo('i'))).toMatchObject({ id: creado.id, activo: false });
  });

  it('desactiva y reactiva a un candidato y estaActiva lo refleja', async () => {
    const creado = await repository.crear(nuevo('j'));
    expect(await repository.cambiarEstadoCandidato(creado.id, false)).toEqual({
      id: creado.id, nombre: 'Usuario de Prueba', correo: correo('j'), activo: false,
    });
    expect(await repository.estaActiva(creado.id)).toBe(false);
    expect((await repository.cambiarEstadoCandidato(creado.id, true))?.activo).toBe(true);
    expect(await repository.estaActiva(creado.id)).toBe(true);
  });

  it('un administrador no se desactiva por esta vía', async () => {
    const admin = await repository.crear({ ...nuevo('k'), rol: Rol.Administrador });
    expect(await repository.cambiarEstadoCandidato(admin.id, false)).toBeNull();
    expect(await repository.estaActiva(admin.id)).toBe(true);
  });

  it('un identificador inexistente devuelve null y cuenta como inactiva', async () => {
    const inexistente = '00000000-0000-4000-8000-000000000000';
    expect(await repository.cambiarEstadoCandidato(inexistente, false)).toBeNull();
    expect(await repository.estaActiva(inexistente)).toBe(false);
  });

  it('conserva las asignaciones del candidato desactivado', async () => {
    const creado = await repository.crear(nuevo('l'));
    const admin = await repository.crear({ ...nuevo('m'), rol: Rol.Administrador });
    const { rows } = await pool.query<{ id_evaluacion: string }>(
      `INSERT INTO evaluaciones (nombre, descripcion, tiempo_limite_min, cantidad_preguntas, creado_por)
       VALUES ($1, 'x', 30, 1, $2) RETURNING id_evaluacion`,
      [`${prefijo}-eval`, admin.id],
    );
    await pool.query('INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado) VALUES ($1, $2, 1)', [rows[0]!.id_evaluacion, creado.id]);
    await repository.cambiarEstadoCandidato(creado.id, false);
    const { rows: asignaciones } = await pool.query('SELECT 1 FROM asignaciones WHERE id_candidato = $1', [creado.id]);
    expect(asignaciones).toHaveLength(1);
  });
});
