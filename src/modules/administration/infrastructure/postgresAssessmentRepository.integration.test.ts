import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { obtenerDetalleAssessment } from '../application/consultasAdministrador.js';
import type { NuevaPreguntaCompleta } from '../application/ports.js';
import { PostgresConsultasRepository } from './postgresConsultasRepository.js';
import { PostgresAssessmentRepository } from './postgresAssessmentRepository.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-${process.pid}-${Date.now()}`;

let pool: pg.Pool;
let repository: PostgresAssessmentRepository;
let idUsuario: string;

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error(
      'Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.',
    );
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  repository = new PostgresAssessmentRepository(pool);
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
    const creado = await repository.crear({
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
    const creado = await repository.crear({
      nombre,
      descripcion: 'x',
      tiempoLimiteMin: 1,
      cantidadPreguntas: 1,
      creadoPor: idUsuario,
    });
    expect(creado.nombre).toBe(nombre);
  });
});

const preguntaCompleta = (titulo: string, lenguajes: NuevaPreguntaCompleta['lenguajes']): NuevaPreguntaCompleta => ({
  titulo,
  descripcion: 'Descripción',
  puntaje: 10,
  lenguajes,
  casos: [
    { entrada: '1 2', salidaEsperada: '3', esOculto: false },
    { entrada: '', salidaEsperada: '0', esOculto: true },
    { entrada: '5', salidaEsperada: '5', esOculto: true },
  ],
});
const datosCompletos = (nombre: string, preguntas: NuevaPreguntaCompleta[]) => ({
  nombre,
  descripcion: 'x',
  tiempoLimiteMin: 30,
  cantidadPreguntas: preguntas.length,
  creadoPor: idUsuario,
  preguntas,
});
const contarPropios = async (tabla: 'evaluaciones' | 'preguntas' | 'pregunta_lenguajes' | 'casos_prueba'): Promise<number> => {
  const consultas = {
    evaluaciones: 'SELECT count(*)::int AS n FROM evaluaciones WHERE nombre LIKE $1',
    preguntas: 'SELECT count(*)::int AS n FROM preguntas p JOIN evaluaciones e USING (id_evaluacion) WHERE e.nombre LIKE $1',
    pregunta_lenguajes:
      'SELECT count(*)::int AS n FROM pregunta_lenguajes l JOIN preguntas p USING (id_pregunta) JOIN evaluaciones e USING (id_evaluacion) WHERE e.nombre LIKE $1',
    casos_prueba:
      'SELECT count(*)::int AS n FROM casos_prueba c JOIN preguntas p USING (id_pregunta) JOIN evaluaciones e USING (id_evaluacion) WHERE e.nombre LIKE $1',
  } as const;
  const { rows } = await pool.query<{ n: number }>(consultas[tabla], [`${prefijo}-%`]);
  return rows[0]!.n;
};

describe('HU-R1-004 · Creación completa del assessment en PostgreSQL', () => {
  it('inserta assessment, preguntas, lenguajes con plantilla y casos con orden consecutivo, y queda completo', async () => {
    const plantilla = '  public class Main {}\n';
    const creado = await repository.crearCompleto(
      datosCompletos(`${prefijo}-completo`, [
        preguntaCompleta('Suma', [{ id: 1, plantillaCodigo: plantilla }, { id: 3, plantillaCodigo: null }]),
        preguntaCompleta('Resta', [{ id: 2, plantillaCodigo: null }]),
      ]),
    );
    expect(creado).toMatchObject({ nombre: `${prefijo}-completo`, cantidadPreguntas: 2, activo: true });
    expect(creado.preguntas.map((p) => p.orden)).toEqual([1, 2]);
    expect(creado.preguntas[0]!.id).toMatch(/^[0-9a-f-]{36}$/);

    const detalle = await obtenerDetalleAssessment(creado.id, { consultasRepository: new PostgresConsultasRepository(pool) });
    expect(detalle.faltantes).toEqual([]);
    expect(detalle.preguntas.map((p) => [p.id, p.orden, p.titulo])).toEqual([
      [creado.preguntas[0]!.id, 1, 'Suma'],
      [creado.preguntas[1]!.id, 2, 'Resta'],
    ]);
    expect(detalle.preguntas[0]!.lenguajes).toEqual([
      { id: 1, nombre: 'Java', plantillaCodigo: plantilla },
      { id: 3, nombre: 'Python', plantillaCodigo: null },
    ]);
    expect(detalle.preguntas[0]!.casos.map((c) => [c.orden, c.entrada, c.esOculto])).toEqual([
      [1, '1 2', false],
      [2, '', true],
      [3, '5', true],
    ]);
    expect(detalle.preguntas[1]!.casos.map((c) => c.orden)).toEqual([1, 2, 3]);
  });

  it('revierte todo si un lenguaje de la segunda pregunta no existe: no queda assessment ni preguntas', async () => {
    await expect(
      repository.crearCompleto(
        datosCompletos(`${prefijo}-rollback`, [
          preguntaCompleta('Primera', [{ id: 1, plantillaCodigo: 'x' }]),
          preguntaCompleta('Segunda', [{ id: 1, plantillaCodigo: null }, { id: 99, plantillaCodigo: null }]),
        ]),
      ),
    ).rejects.toThrow();
    expect(await contarPropios('evaluaciones')).toBe(0);
    expect(await contarPropios('preguntas')).toBe(0);
    expect(await contarPropios('pregunta_lenguajes')).toBe(0);
    expect(await contarPropios('casos_prueba')).toBe(0);
  });

  it('revierte todo si falla un caso de la última pregunta', async () => {
    const invalida = { ...preguntaCompleta('Segunda', [{ id: 1, plantillaCodigo: null }]), casos: [{ entrada: 'x', salidaEsperada: null as unknown as string, esOculto: false }] };
    await expect(
      repository.crearCompleto(datosCompletos(`${prefijo}-rollback2`, [preguntaCompleta('Primera', [{ id: 2, plantillaCodigo: null }]), invalida])),
    ).rejects.toThrow();
    expect(await contarPropios('evaluaciones')).toBe(0);
    expect(await contarPropios('preguntas')).toBe(0);
    expect(await contarPropios('casos_prueba')).toBe(0);
  });

  it('guarda como texto una plantilla con comillas e inyección SQL', async () => {
    const plantilla = `'; DROP TABLE pregunta_lenguajes; --`;
    const creado = await repository.crearCompleto(
      datosCompletos(`${prefijo}-inyeccion`, [preguntaCompleta('P', [{ id: 3, plantillaCodigo: plantilla }])]),
    );
    const { rows } = await pool.query('SELECT plantilla_codigo FROM pregunta_lenguajes WHERE id_pregunta = $1', [creado.preguntas[0]!.id]);
    expect(rows[0].plantilla_codigo).toBe(plantilla);
  });
});
