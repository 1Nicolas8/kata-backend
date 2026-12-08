import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { RepositorioAssessmentsPostgres } from './repositorioAssessmentsPostgres.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-${process.pid}-${Date.now()}`;

let pool: pg.Pool;
let repositorio: RepositorioAssessmentsPostgres;
let idUsuario: string;

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error(
      'Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.',
    );
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  repositorio = new RepositorioAssessmentsPostgres(pool);
  const usuario = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena)
     VALUES (1, 'Admin de Prueba', $1, 'hash-de-prueba') RETURNING id_usuario`,
    [`${prefijo}@ejemplo.test`],
  );
  idUsuario = usuario.rows[0]!.id_usuario;
});

afterEach(async () => {
  await pool.query('DELETE FROM evaluaciones WHERE nombre LIKE $1', [`${prefijo}-%`]);
});

afterAll(async () => {
  if (pool) {
    await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idUsuario]);
    await pool.query('DELETE FROM usuarios WHERE correo = $1', [`${prefijo}@ejemplo.test`]);
    await pool.end();
  }
});

describe('HU-R1-004 · Persistencia de assessments en PostgreSQL', () => {
  it('crea el assessment activo y lo devuelve con su identificador', async () => {
    const creado = await repositorio.crear({
      nombre: `${prefijo}-a`,
      descripcion: 'Descripción de prueba',
      tiempoLimiteMin: 45,
      cantidadPreguntas: 2,
      creadoPor: idUsuario,
    });
    expect(creado.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(creado).toMatchObject({
      nombre: `${prefijo}-a`,
      descripcion: 'Descripción de prueba',
      tiempoLimiteMin: 45,
      cantidadPreguntas: 2,
      activo: true,
    });
    const fila = await pool.query(
      'SELECT creado_por, tiempo_limite_min, cantidad_preguntas FROM evaluaciones WHERE id_evaluacion = $1',
      [creado.id],
    );
    expect(fila.rows[0]).toEqual({ creado_por: idUsuario, tiempo_limite_min: 45, cantidad_preguntas: 2 });
  });

  it('guarda como texto un nombre con comillas e inyección SQL', async () => {
    const nombre = `${prefijo}-'; DROP TABLE evaluaciones; --`;
    const creado = await repositorio.crear({
      nombre,
      descripcion: 'x',
      tiempoLimiteMin: 1,
      cantidadPreguntas: 1,
      creadoPor: idUsuario,
    });
    expect(creado.nombre).toBe(nombre);
  });
});
