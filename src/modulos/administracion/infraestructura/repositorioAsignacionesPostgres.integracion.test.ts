import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AsignacionDuplicada,
  AssessmentIncompleto,
  AssessmentNoEncontrado,
  CandidatoNoEncontrado,
} from '../dominio/errores.js';
import { RepositorioAsignacionesPostgres } from './repositorioAsignacionesPostgres.js';
import { RepositorioAssessmentsPostgres } from './repositorioAssessmentsPostgres.js';
import { RepositorioCasosPruebaPostgres } from './repositorioCasosPruebaPostgres.js';
import { RepositorioPreguntasPostgres } from './repositorioPreguntasPostgres.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-asig-${process.pid}-${Date.now()}`;
const idInexistente = '00000000-0000-4000-8000-000000000000';

let pool: pg.Pool;
let asignaciones: RepositorioAsignacionesPostgres;
let assessments: RepositorioAssessmentsPostgres;
let preguntas: RepositorioPreguntasPostgres;
let casos: RepositorioCasosPruebaPostgres;
let idAdmin: string;
let contador = 0;

async function nuevoUsuario(rol: number, activo = true): Promise<string> {
  contador += 1;
  const { rows } = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena, activo)
     VALUES ($1, 'Usuario de Prueba', $2, 'hash-de-prueba', $3) RETURNING id_usuario`,
    [rol, `${prefijo}-${contador}@ejemplo.test`, activo],
  );
  return rows[0]!.id_usuario;
}

/** Crea un assessment con `cantidad` preguntas, cada una con un caso visible y uno oculto. */
async function assessmentCompleto(cantidad = 1): Promise<string> {
  contador += 1;
  const creado = await assessments.crear({
    nombre: `${prefijo}-${contador}`,
    descripcion: 'x',
    tiempoLimiteMin: 30,
    cantidadPreguntas: cantidad,
    creadoPor: idAdmin,
  });
  for (let i = 0; i < cantidad; i += 1) {
    const p = await preguntas.crear({
      idAssessment: creado.id,
      titulo: 'Suma',
      descripcion: 'x',
      puntaje: 10,
      lenguajes: [{ id: 1, plantillaCodigo: null }],
    });
    await casos.crear({ idPregunta: p.id, entrada: '1', salidaEsperada: '1', esOculto: false });
    await casos.crear({ idPregunta: p.id, entrada: '2', salidaEsperada: '2', esOculto: true });
  }
  return creado.id;
}

const contarAsignaciones = async (idAssessment: string): Promise<number> =>
  (await pool.query('SELECT count(*)::int AS n FROM asignaciones WHERE id_evaluacion = $1', [idAssessment])).rows[0].n;

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error('Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.');
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  asignaciones = new RepositorioAsignacionesPostgres(pool);
  assessments = new RepositorioAssessmentsPostgres(pool);
  preguntas = new RepositorioPreguntasPostgres(pool);
  casos = new RepositorioCasosPruebaPostgres(pool);
  idAdmin = await nuevoUsuario(1);
});

afterEach(async () => {
  await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idAdmin]);
});

afterAll(async () => {
  if (pool) {
    await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idAdmin]);
    await pool.query('DELETE FROM usuarios WHERE correo LIKE $1', [`${prefijo}-%@ejemplo.test`]);
    await pool.end();
  }
});

describe('HU-R1-007 · Persistencia de asignaciones en PostgreSQL', () => {
  it('HU-R1-007 · Asignación exitosa: registra la asignación en estado Pendiente', async () => {
    const idAssessment = await assessmentCompleto();
    const candidato = await nuevoUsuario(2);
    const [creada] = await asignaciones.asignar(idAssessment, [candidato]);
    expect(creada).toMatchObject({ idAssessment, idCandidato: candidato, estado: 'Pendiente' });
    const fila = await pool.query('SELECT id_estado FROM asignaciones WHERE id_asignacion = $1', [creada!.id]);
    expect(fila.rows[0].id_estado).toBe(1);
  });

  it('asigna a varios candidatos en una sola operación', async () => {
    const idAssessment = await assessmentCompleto();
    const a = await nuevoUsuario(2);
    const b = await nuevoUsuario(2);
    expect(await asignaciones.asignar(idAssessment, [a, b])).toHaveLength(2);
    expect(await contarAsignaciones(idAssessment)).toBe(2);
  });

  it('HU-R1-007 · Asignación duplicada: rechaza con AsignacionDuplicada y revierte todo el lote', async () => {
    const idAssessment = await assessmentCompleto();
    const existente = await nuevoUsuario(2);
    const nuevo = await nuevoUsuario(2);
    await asignaciones.asignar(idAssessment, [existente]);
    await expect(asignaciones.asignar(idAssessment, [nuevo, existente])).rejects.toBeInstanceOf(AsignacionDuplicada);
    expect(await contarAsignaciones(idAssessment)).toBe(1);
  });

  it('HU-R1-007 · Assessment incompleto: informa las preguntas que faltan y no asigna', async () => {
    contador += 1;
    const creado = await assessments.crear({
      nombre: `${prefijo}-${contador}`,
      descripcion: 'x',
      tiempoLimiteMin: 30,
      cantidadPreguntas: 2,
      creadoPor: idAdmin,
    });
    const p = await preguntas.crear({ idAssessment: creado.id, titulo: 'S', descripcion: 'x', puntaje: 1, lenguajes: [{ id: 1, plantillaCodigo: null }] });
    await casos.crear({ idPregunta: p.id, entrada: '', salidaEsperada: '1', esOculto: false });
    const candidato = await nuevoUsuario(2);
    const error = await asignaciones.asignar(creado.id, [candidato]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AssessmentIncompleto);
    expect((error as AssessmentIncompleto).faltantes).toEqual([
      'Falta 1 pregunta por registrar (hay 1 de 2).',
      'La pregunta 1 no tiene casos de prueba ocultos.',
    ]);
    expect(await contarAsignaciones(creado.id)).toBe(0);
  });

  it('rechaza con AssessmentNoEncontrado cuando el assessment no existe', async () => {
    const candidato = await nuevoUsuario(2);
    await expect(asignaciones.asignar(idInexistente, [candidato])).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });

  it('rechaza con CandidatoNoEncontrado si un usuario no existe o no tiene rol Candidato, sin asignar a nadie', async () => {
    const idAssessment = await assessmentCompleto();
    const candidato = await nuevoUsuario(2);
    await expect(asignaciones.asignar(idAssessment, [candidato, idInexistente])).rejects.toBeInstanceOf(
      CandidatoNoEncontrado,
    );
    await expect(asignaciones.asignar(idAssessment, [candidato, idAdmin])).rejects.toBeInstanceOf(CandidatoNoEncontrado);
    expect(await contarAsignaciones(idAssessment)).toBe(0);
  });
});
