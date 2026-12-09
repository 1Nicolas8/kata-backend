import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AssessmentConEnvios,
  AssessmentInactivo,
  AssessmentNoEncontrado,
  CantidadPreguntasInferiorARegistradas,
  CasoPruebaNoEncontrado,
  PreguntaNoEncontrada,
} from '../domain/errors.js';
import { PostgresAsignacionRepository } from './postgresAsignacionRepository.js';
import { PostgresAssessmentRepository } from './postgresAssessmentRepository.js';
import { PostgresCasoPruebaRepository } from './postgresCasoPruebaRepository.js';
import { PostgresPreguntaRepository } from './postgresPreguntaRepository.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-gestion-${process.pid}-${Date.now()}`;
const idInexistente = '00000000-0000-4000-8000-000000000000';

let pool: pg.Pool;
let assessments: PostgresAssessmentRepository;
let preguntas: PostgresPreguntaRepository;
let casos: PostgresCasoPruebaRepository;
let asignaciones: PostgresAsignacionRepository;
let idAdmin: string;
let contador = 0;

interface Escenario {
  idAssessment: string;
  idsPreguntas: string[];
  idsCasos: string[];
}

/** Assessment de 3 preguntas con 2 casos cada una (uno visible y uno oculto). */
async function escenario(): Promise<Escenario> {
  contador += 1;
  const creado = await assessments.crear({
    nombre: `${prefijo}-${contador}`,
    descripcion: 'Descripción',
    tiempoLimiteMin: 30,
    cantidadPreguntas: 3,
    creadoPor: idAdmin,
  });
  const idsPreguntas: string[] = [];
  const idsCasos: string[] = [];
  for (const n of [1, 2, 3]) {
    const p = await preguntas.crear({
      idAssessment: creado.id,
      titulo: `Pregunta ${n}`,
      descripcion: 'x',
      puntaje: 10,
      lenguajes: [{ id: 1, plantillaCodigo: null }],
    });
    idsPreguntas.push(p.id);
    for (const esOculto of [false, true]) {
      const c = await casos.crear({ idPregunta: p.id, entrada: 'e', salidaEsperada: 's', esOculto });
      idsCasos.push(c.id);
    }
  }
  return { idAssessment: creado.id, idsPreguntas, idsCasos };
}

async function nuevoCandidato(): Promise<string> {
  contador += 1;
  const { rows } = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena) VALUES (2, 'Candidato de Prueba', $1, 'hash-de-prueba')
     RETURNING id_usuario`,
    [`${prefijo}-${contador}@ejemplo.test`],
  );
  return rows[0]!.id_usuario;
}

/** Registra un envío de una asignación del assessment. */
async function conEnvio(esc: Escenario): Promise<void> {
  const idCandidato = await nuevoCandidato();
  const asignacion = await pool.query<{ id_asignacion: string }>(
    `INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado, fecha_inicio) VALUES ($1, $2, 2, now()) RETURNING id_asignacion`,
    [esc.idAssessment, idCandidato],
  );
  await pool.query(
    `INSERT INTO envios (id_asignacion, id_pregunta, id_lenguaje, id_estado, codigo_fuente, casos_exitosos, casos_totales, puntaje_obtenido)
     VALUES ($1, $2, 1, 1, 'codigo', 1, 2, 5)`,
    [asignacion.rows[0]!.id_asignacion, esc.idsPreguntas[0]],
  );
}

const contar = async (tabla: string, columna: string, valor: string): Promise<number> =>
  (await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${tabla} WHERE ${columna} = $1`, [valor])).rows[0]!.n;

async function limpiar(): Promise<void> {
  await pool.query(
    `DELETE FROM envios WHERE id_asignacion IN
       (SELECT a.id_asignacion FROM asignaciones a JOIN evaluaciones e ON e.id_evaluacion = a.id_evaluacion WHERE e.creado_por = $1)`,
    [idAdmin],
  );
  await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idAdmin]);
  await pool.query('DELETE FROM usuarios WHERE id_rol = 2 AND correo LIKE $1', [`${prefijo}-%@ejemplo.test`]);
}

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error('Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.');
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  assessments = new PostgresAssessmentRepository(pool);
  preguntas = new PostgresPreguntaRepository(pool);
  casos = new PostgresCasoPruebaRepository(pool);
  asignaciones = new PostgresAsignacionRepository(pool);
  const usuario = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena) VALUES (1, 'Admin de Prueba', $1, 'hash-de-prueba')
     RETURNING id_usuario`,
    [`${prefijo}-admin@ejemplo.test`],
  );
  idAdmin = usuario.rows[0]!.id_usuario;
});
afterEach(async () => {
  await limpiar();
});
afterAll(async () => {
  if (pool) {
    await limpiar();
    await pool.query('DELETE FROM usuarios WHERE id_usuario = $1', [idAdmin]);
    await pool.end();
  }
});

const datos = { nombre: 'Nuevo nombre', descripcion: 'Nueva descripción', tiempoLimiteMin: 45, cantidadPreguntas: 4 };

describe('HU-R2-001 · Edición de assessment (PostgreSQL)', () => {
  it('Edición de assessment: actualiza un assessment sin envíos', async () => {
    const esc = await escenario();
    const resultado = await assessments.actualizar(esc.idAssessment, datos);
    expect(resultado).toEqual({ id: esc.idAssessment, ...datos, activo: true });
    const fila = await pool.query('SELECT nombre, descripcion, tiempo_limite_min, cantidad_preguntas FROM evaluaciones WHERE id_evaluacion = $1', [
      esc.idAssessment,
    ]);
    expect(fila.rows[0]).toEqual({ nombre: 'Nuevo nombre', descripcion: 'Nueva descripción', tiempo_limite_min: 45, cantidad_preguntas: 4 });
  });

  it('Edición de assessment: responde AssessmentNoEncontrado si no existe', async () => {
    await expect(assessments.actualizar(idInexistente, datos)).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });

  it('Cantidad de preguntas inferior a las registradas: informa la inconsistencia y no guarda', async () => {
    const esc = await escenario();
    const error = await assessments.actualizar(esc.idAssessment, { ...datos, cantidadPreguntas: 2 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CantidadPreguntasInferiorARegistradas);
    const { rows } = await pool.query('SELECT nombre FROM evaluaciones WHERE id_evaluacion = $1', [esc.idAssessment]);
    expect(rows[0].nombre).not.toBe('Nuevo nombre');
  });

  it('Cantidad de preguntas igual a las registradas: se permite', async () => {
    const esc = await escenario();
    await expect(assessments.actualizar(esc.idAssessment, { ...datos, cantidadPreguntas: 3 })).resolves.toMatchObject({ cantidadPreguntas: 3 });
  });

  it('Assessment con envíos: permite cambiar solo el nombre y la descripción', async () => {
    const esc = await escenario();
    await conEnvio(esc);
    const resultado = await assessments.actualizar(esc.idAssessment, { ...datos, tiempoLimiteMin: 30, cantidadPreguntas: 3 });
    expect(resultado).toMatchObject({ nombre: 'Nuevo nombre', descripcion: 'Nueva descripción', tiempoLimiteMin: 30, cantidadPreguntas: 3 });
  });

  it.each([
    ['el tiempo límite', { tiempoLimiteMin: 99 }],
    ['la cantidad de preguntas', { cantidadPreguntas: 5 }],
  ])('Assessment con envíos: impide cambiar %s sin alterar nada', async (_nombre, cambio) => {
    const esc = await escenario();
    await conEnvio(esc);
    const error = await assessments
      .actualizar(esc.idAssessment, { ...datos, tiempoLimiteMin: 30, cantidadPreguntas: 3, ...cambio })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AssessmentConEnvios);
    const { rows } = await pool.query('SELECT nombre, tiempo_limite_min, cantidad_preguntas FROM evaluaciones WHERE id_evaluacion = $1', [
      esc.idAssessment,
    ]);
    expect(rows[0]).toMatchObject({ tiempo_limite_min: 30, cantidad_preguntas: 3 });
    expect(rows[0].nombre).not.toBe('Nuevo nombre');
  });
});

describe('HU-R2-002 · Eliminación y desactivación de assessment (PostgreSQL)', () => {
  it('Eliminación de assessment: elimina el assessment con sus preguntas, casos y asignaciones', async () => {
    const esc = await escenario();
    const idCandidato = await nuevoCandidato();
    await asignaciones.asignar(esc.idAssessment, [idCandidato]);
    await assessments.eliminar(esc.idAssessment);
    expect(await contar('evaluaciones', 'id_evaluacion', esc.idAssessment)).toBe(0);
    expect(await contar('preguntas', 'id_evaluacion', esc.idAssessment)).toBe(0);
    expect(await contar('asignaciones', 'id_evaluacion', esc.idAssessment)).toBe(0);
    for (const idPregunta of esc.idsPreguntas) expect(await contar('casos_prueba', 'id_pregunta', idPregunta)).toBe(0);
  });

  it('Eliminación de assessment: responde AssessmentNoEncontrado si no existe', async () => {
    await expect(assessments.eliminar(idInexistente)).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });

  it('Desactivación de assessment con envíos: no se elimina, ofrece desactivar y conserva los resultados', async () => {
    const esc = await escenario();
    await conEnvio(esc);
    const error = await assessments.eliminar(esc.idAssessment).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AssessmentConEnvios);
    expect((error as Error).message).toMatch(/desactiv/i);
    expect(await contar('evaluaciones', 'id_evaluacion', esc.idAssessment)).toBe(1);
    expect(await contar('envios', 'id_pregunta', esc.idsPreguntas[0]!)).toBe(1);
  });

  it('Desactivación de assessment con envíos: se puede desactivar y reactivar conservando los resultados', async () => {
    const esc = await escenario();
    await conEnvio(esc);
    expect(await assessments.cambiarEstado(esc.idAssessment, false)).toMatchObject({ id: esc.idAssessment, activo: false });
    expect(await contar('envios', 'id_pregunta', esc.idsPreguntas[0]!)).toBe(1);
    expect(await assessments.cambiarEstado(esc.idAssessment, true)).toMatchObject({ activo: true });
  });

  it('Desactivación: responde AssessmentNoEncontrado si no existe', async () => {
    await expect(assessments.cambiarEstado(idInexistente, false)).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });

  it('Assessment desactivado: impide asignarlo e informa que está inactivo, y reactivado se asigna', async () => {
    const esc = await escenario();
    const idCandidato = await nuevoCandidato();
    await assessments.cambiarEstado(esc.idAssessment, false);
    await expect(asignaciones.asignar(esc.idAssessment, [idCandidato])).rejects.toBeInstanceOf(AssessmentInactivo);
    expect(await contar('asignaciones', 'id_evaluacion', esc.idAssessment)).toBe(0);
    await assessments.cambiarEstado(esc.idAssessment, true);
    await expect(asignaciones.asignar(esc.idAssessment, [idCandidato])).resolves.toHaveLength(1);
  });
});

describe('HU-R2-003 · Edición y eliminación de preguntas y casos (PostgreSQL)', () => {
  it('Edición de pregunta: actualiza los datos y reemplaza los lenguajes', async () => {
    const esc = await escenario();
    const idPregunta = esc.idsPreguntas[1]!;
    const resultado = await preguntas.actualizar(idPregunta, {
      titulo: 'Nuevo título',
      descripcion: 'Nueva',
      puntaje: 20,
      lenguajes: [
        { id: 2, plantillaCodigo: 'plantilla' },
        { id: 3, plantillaCodigo: null },
      ],
    });
    expect(resultado).toMatchObject({ id: idPregunta, idAssessment: esc.idAssessment, orden: 2, titulo: 'Nuevo título', puntaje: 20 });
    const { rows } = await pool.query('SELECT id_lenguaje, plantilla_codigo FROM pregunta_lenguajes WHERE id_pregunta = $1 ORDER BY id_lenguaje', [
      idPregunta,
    ]);
    expect(rows).toEqual([
      { id_lenguaje: 2, plantilla_codigo: 'plantilla' },
      { id_lenguaje: 3, plantilla_codigo: null },
    ]);
    expect(await contar('casos_prueba', 'id_pregunta', idPregunta)).toBe(2);
  });

  it('Edición de pregunta: responde PreguntaNoEncontrada si no existe', async () => {
    await expect(preguntas.actualizar(idInexistente, { titulo: 't', descripcion: 'd', puntaje: 1, lenguajes: [{ id: 1, plantillaCodigo: null }] })).rejects.toBeInstanceOf(
      PreguntaNoEncontrada,
    );
    await expect(preguntas.eliminar(idInexistente)).rejects.toBeInstanceOf(PreguntaNoEncontrada);
  });

  it('Eliminación de pregunta: elimina la pregunta con sus casos y deja el orden de las restantes contiguo', async () => {
    const esc = await escenario();
    await preguntas.eliminar(esc.idsPreguntas[0]!);
    expect(await contar('preguntas', 'id_pregunta', esc.idsPreguntas[0]!)).toBe(0);
    expect(await contar('casos_prueba', 'id_pregunta', esc.idsPreguntas[0]!)).toBe(0);
    const { rows } = await pool.query<{ id_pregunta: string; orden: number }>(
      'SELECT id_pregunta, orden FROM preguntas WHERE id_evaluacion = $1 ORDER BY orden',
      [esc.idAssessment],
    );
    expect(rows.map((f) => [f.id_pregunta, f.orden])).toEqual([
      [esc.idsPreguntas[1], 1],
      [esc.idsPreguntas[2], 2],
    ]);
  });

  it('Edición de casos de prueba: modifica un caso de prueba', async () => {
    const esc = await escenario();
    const idCaso = esc.idsCasos[0]!;
    const resultado = await casos.actualizar(idCaso, { entrada: '9', salidaEsperada: '10', esOculto: true });
    expect(resultado).toMatchObject({ id: idCaso, idPregunta: esc.idsPreguntas[0], orden: 1, entrada: '9', salidaEsperada: '10', esOculto: true });
    const { rows } = await pool.query('SELECT entrada, salida_esperada, es_oculto FROM casos_prueba WHERE id_caso = $1', [idCaso]);
    expect(rows[0]).toEqual({ entrada: '9', salida_esperada: '10', es_oculto: true });
  });

  it('Edición de casos de prueba: elimina un caso de prueba y responde CasoPruebaNoEncontrado si no existe', async () => {
    const esc = await escenario();
    await casos.eliminar(esc.idsCasos[0]!);
    expect(await contar('casos_prueba', 'id_caso', esc.idsCasos[0]!)).toBe(0);
    expect(await contar('casos_prueba', 'id_pregunta', esc.idsPreguntas[0]!)).toBe(1);
    await expect(casos.eliminar(idInexistente)).rejects.toBeInstanceOf(CasoPruebaNoEncontrado);
    await expect(casos.actualizar(idInexistente, { entrada: '', salidaEsperada: 's', esOculto: false })).rejects.toBeInstanceOf(CasoPruebaNoEncontrado);
  });

  it('Pregunta en assessment con envíos: impide modificar o eliminar la pregunta y sus casos sin alterar nada', async () => {
    const esc = await escenario();
    await conEnvio(esc);
    const idPregunta = esc.idsPreguntas[0]!;
    const idCaso = esc.idsCasos[0]!;
    const intentos = [
      () => preguntas.actualizar(idPregunta, { titulo: 'X', descripcion: 'x', puntaje: 1, lenguajes: [{ id: 2, plantillaCodigo: null }] }),
      () => preguntas.eliminar(idPregunta),
      () => casos.actualizar(idCaso, { entrada: 'z', salidaEsperada: 'z', esOculto: true }),
      () => casos.eliminar(idCaso),
    ];
    for (const intento of intentos) await expect(intento()).rejects.toBeInstanceOf(AssessmentConEnvios);
    const pregunta = await pool.query('SELECT titulo, puntaje FROM preguntas WHERE id_pregunta = $1', [idPregunta]);
    expect(pregunta.rows[0]).toEqual({ titulo: 'Pregunta 1', puntaje: 10 });
    const caso = await pool.query('SELECT entrada, es_oculto FROM casos_prueba WHERE id_caso = $1', [idCaso]);
    expect(caso.rows[0]).toEqual({ entrada: 'e', es_oculto: false });
    expect(await contar('casos_prueba', 'id_pregunta', idPregunta)).toBe(2);
  });

  it('Pregunta en assessment con envíos: un envío de otra asignación del mismo assessment también bloquea', async () => {
    const esc = await escenario();
    await conEnvio(esc);
    await expect(preguntas.eliminar(esc.idsPreguntas[2]!)).rejects.toBeInstanceOf(AssessmentConEnvios);
  });
});
