import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { LenguajePregunta } from '../aplicacion/puertos.js';
import { AssessmentNoEncontrado, LimitePreguntasAlcanzado, PreguntaNoEncontrada } from '../dominio/errores.js';
import { RepositorioAssessmentsPostgres } from './repositorioAssessmentsPostgres.js';
import { RepositorioCasosPruebaPostgres } from './repositorioCasosPruebaPostgres.js';
import { RepositorioPreguntasPostgres } from './repositorioPreguntasPostgres.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-${process.pid}-${Date.now()}`;
const idInexistente = '00000000-0000-4000-8000-000000000000';

let pool: pg.Pool;
let assessments: RepositorioAssessmentsPostgres;
let preguntas: RepositorioPreguntasPostgres;
let casos: RepositorioCasosPruebaPostgres;
let idUsuario: string;
let contador = 0;

async function nuevoAssessment(cantidadPreguntas: number): Promise<string> {
  contador += 1;
  const creado = await assessments.crear({
    nombre: `${prefijo}-${contador}`,
    descripcion: 'x',
    tiempoLimiteMin: 30,
    cantidadPreguntas,
    creadoPor: idUsuario,
  });
  return creado.id;
}

const conPlantilla = (id: number, plantillaCodigo: string | null = null): LenguajePregunta => ({ id, plantillaCodigo });

const datosPregunta = (idAssessment: string, lenguajes: readonly LenguajePregunta[] = [conPlantilla(1), conPlantilla(3)]) => ({
  idAssessment,
  titulo: 'Suma',
  descripcion: 'Suma dos números',
  puntaje: 10,
  lenguajes,
});

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error(
      'Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.',
    );
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  assessments = new RepositorioAssessmentsPostgres(pool);
  preguntas = new RepositorioPreguntasPostgres(pool);
  casos = new RepositorioCasosPruebaPostgres(pool);
  const usuario = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena)
     VALUES (1, 'Admin de Prueba', $1, 'hash-de-prueba') RETURNING id_usuario`,
    [`${prefijo}@ejemplo.test`],
  );
  idUsuario = usuario.rows[0]!.id_usuario;
});

afterEach(async () => {
  await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idUsuario]);
});

afterAll(async () => {
  if (pool) {
    await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idUsuario]);
    await pool.query('DELETE FROM usuarios WHERE correo = $1', [`${prefijo}@ejemplo.test`]);
    await pool.end();
  }
});

describe('HU-R1-005 · Persistencia de preguntas en PostgreSQL', () => {
  it('crea la pregunta con sus lenguajes y orden consecutivo dentro del assessment', async () => {
    const idAssessment = await nuevoAssessment(3);
    const primera = await preguntas.crear(datosPregunta(idAssessment));
    const segunda = await preguntas.crear(datosPregunta(idAssessment, [conPlantilla(2)]));
    expect(primera.id).toMatch(/^[0-9a-f-]{36}$/);
    expect([primera.orden, segunda.orden]).toEqual([1, 2]);
    expect(primera).toMatchObject({ idAssessment, titulo: 'Suma', puntaje: 10, lenguajes: [conPlantilla(1), conPlantilla(3)] });
    const lenguajes = await pool.query(
      'SELECT id_lenguaje FROM pregunta_lenguajes WHERE id_pregunta = $1 ORDER BY id_lenguaje',
      [primera.id],
    );
    expect(lenguajes.rows.map((f) => f.id_lenguaje)).toEqual([1, 3]);
  });

  it('HU-R1-005 · Plantilla de código por lenguaje: guarda la plantilla tal cual y null cuando no hay', async () => {
    const idAssessment = await nuevoAssessment(1);
    const plantilla = "  class Main {\n\t// ' \"; DROP TABLE preguntas; --\n  }  ";
    const creada = await preguntas.crear(datosPregunta(idAssessment, [conPlantilla(1, plantilla), conPlantilla(3), conPlantilla(2, '')]));
    expect(creada.lenguajes).toEqual([conPlantilla(1, plantilla), conPlantilla(3), conPlantilla(2, '')]);
    const filas = await pool.query(
      'SELECT id_lenguaje, plantilla_codigo FROM pregunta_lenguajes WHERE id_pregunta = $1 ORDER BY id_lenguaje',
      [creada.id],
    );
    expect(filas.rows).toEqual([
      { id_lenguaje: 1, plantilla_codigo: plantilla },
      { id_lenguaje: 2, plantilla_codigo: '' },
      { id_lenguaje: 3, plantilla_codigo: null },
    ]);
  });

  it('guarda como texto un título con comillas e inyección SQL', async () => {
    const idAssessment = await nuevoAssessment(1);
    const titulo = `'; DROP TABLE preguntas; --`;
    const creada = await preguntas.crear({ ...datosPregunta(idAssessment), titulo });
    expect(creada.titulo).toBe(titulo);
  });

  it('HU-R1-005 · Límite de preguntas: rechaza la pregunta que excede la cantidad definida', async () => {
    const idAssessment = await nuevoAssessment(1);
    await preguntas.crear(datosPregunta(idAssessment));
    await expect(preguntas.crear(datosPregunta(idAssessment))).rejects.toBeInstanceOf(LimitePreguntasAlcanzado);
    const total = await pool.query('SELECT count(*)::int AS n FROM preguntas WHERE id_evaluacion = $1', [idAssessment]);
    expect(total.rows[0].n).toBe(1);
  });

  it('rechaza con AssessmentNoEncontrado cuando el assessment no existe', async () => {
    await expect(preguntas.crear(datosPregunta(idInexistente))).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });

  it('revierte la pregunta completa si falla la inserción de un lenguaje (atomicidad)', async () => {
    const idAssessment = await nuevoAssessment(2);
    await expect(preguntas.crear(datosPregunta(idAssessment, [conPlantilla(1), conPlantilla(99)]))).rejects.toThrow();
    const total = await pool.query('SELECT count(*)::int AS n FROM preguntas WHERE id_evaluacion = $1', [idAssessment]);
    expect(total.rows[0].n).toBe(0);
    const lenguajes = await pool.query(
      `SELECT count(*)::int AS n FROM pregunta_lenguajes pl
       JOIN preguntas p ON p.id_pregunta = pl.id_pregunta WHERE p.id_evaluacion = $1`,
      [idAssessment],
    );
    expect(lenguajes.rows[0].n).toBe(0);
    const reintento = await preguntas.crear(datosPregunta(idAssessment));
    expect(reintento.orden).toBe(1);
  });
});

describe('HU-R1-006 · Persistencia de casos de prueba en PostgreSQL', () => {
  it('asocia el caso a la pregunta con orden consecutivo y marca de oculto', async () => {
    const idAssessment = await nuevoAssessment(1);
    const pregunta = await preguntas.crear(datosPregunta(idAssessment));
    const visible = await casos.crear({ idPregunta: pregunta.id, entrada: '2 3', salidaEsperada: '5', esOculto: false });
    const oculto = await casos.crear({ idPregunta: pregunta.id, entrada: '', salidaEsperada: '0', esOculto: true });
    expect(visible.id).toMatch(/^[0-9a-f-]{36}$/);
    expect([visible.orden, oculto.orden]).toEqual([1, 2]);
    const filas = await pool.query(
      'SELECT entrada, salida_esperada, es_oculto, orden FROM casos_prueba WHERE id_pregunta = $1 ORDER BY orden',
      [pregunta.id],
    );
    expect(filas.rows).toEqual([
      { entrada: '2 3', salida_esperada: '5', es_oculto: false, orden: 1 },
      { entrada: '', salida_esperada: '0', es_oculto: true, orden: 2 },
    ]);
  });

  it('guarda como texto una entrada con comillas e inyección SQL', async () => {
    const idAssessment = await nuevoAssessment(1);
    const pregunta = await preguntas.crear(datosPregunta(idAssessment));
    const entrada = `'; DROP TABLE casos_prueba; --`;
    const creado = await casos.crear({ idPregunta: pregunta.id, entrada, salidaEsperada: 'x', esOculto: false });
    expect(creado.entrada).toBe(entrada);
  });

  it('rechaza con PreguntaNoEncontrada cuando la pregunta no existe', async () => {
    await expect(
      casos.crear({ idPregunta: idInexistente, entrada: '', salidaEsperada: 'x', esOculto: false }),
    ).rejects.toBeInstanceOf(PreguntaNoEncontrada);
  });
});
