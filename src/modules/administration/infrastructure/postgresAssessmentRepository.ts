import type pg from 'pg';
import { inTransaction } from './transaction.js';
import { exigirSinEnvios, tieneEnvios } from './consultaEnvios.js';
import {
  AssessmentConEnvios,
  AssessmentNoEncontrado,
  CantidadPreguntasInferiorARegistradas,
  CasoPruebaNoEncontrado,
  PreguntaNoEncontrada,
} from '../domain/errors.js';
import type {
  ActualizacionAssessmentCompleto,
  AssessmentCompletoCreado,
  CasoEditable,
  LenguajePregunta,
  PreguntaEditable,
  AssessmentCreado,
  DatosAssessmentEditable,
  NuevoAssessment,
  NuevoAssessmentCompleto,
  AssessmentRepository,
} from '../application/ports.js';

interface FilaAssessment {
  id_evaluacion: string;
  nombre: string;
  descripcion: string;
  tiempo_limite_min: number;
  cantidad_preguntas: number;
  activo: boolean;
}

const aAssessmentCreado = (fila: FilaAssessment): AssessmentCreado => ({
  id: fila.id_evaluacion,
  nombre: fila.nombre,
  descripcion: fila.descripcion,
  tiempoLimiteMin: fila.tiempo_limite_min,
  cantidadPreguntas: fila.cantidad_preguntas,
  activo: fila.activo,
});

export class PostgresAssessmentRepository implements AssessmentRepository {
  constructor(private readonly pool: pg.Pool) {}

  actualizar(idAssessment: string, datos: DatosAssessmentEditable): Promise<AssessmentCreado> {
    return inTransaction(this.pool, async (cliente) => {
      const actual = await cliente.query<FilaAssessment>(
        `SELECT id_evaluacion, nombre, descripcion, tiempo_limite_min, cantidad_preguntas, activo
           FROM evaluaciones WHERE id_evaluacion = $1 FOR UPDATE`,
        [idAssessment],
      );
      const fila = actual.rows[0];
      if (fila === undefined) throw new AssessmentNoEncontrado();

      const cambiaConfiguracion =
        fila.tiempo_limite_min !== datos.tiempoLimiteMin || fila.cantidad_preguntas !== datos.cantidadPreguntas;
      if (cambiaConfiguracion && (await tieneEnvios(cliente, idAssessment))) throw new AssessmentConEnvios('modificar');

      const registradas = await cliente.query<{ total: number }>(
        'SELECT count(*)::int AS total FROM preguntas WHERE id_evaluacion = $1',
        [idAssessment],
      );
      const total = registradas.rows[0]!.total;
      if (datos.cantidadPreguntas < total) throw new CantidadPreguntasInferiorARegistradas(datos.cantidadPreguntas, total);

      const { rows } = await cliente.query<FilaAssessment>(
        `UPDATE evaluaciones SET nombre = $2, descripcion = $3, tiempo_limite_min = $4, cantidad_preguntas = $5
          WHERE id_evaluacion = $1
          RETURNING id_evaluacion, nombre, descripcion, tiempo_limite_min, cantidad_preguntas, activo`,
        [idAssessment, datos.nombre, datos.descripcion, datos.tiempoLimiteMin, datos.cantidadPreguntas],
      );
      return aAssessmentCreado(rows[0]!);
    });
  }

  actualizarCompleto(idAssessment: string, datos: ActualizacionAssessmentCompleto): Promise<void> {
    return inTransaction(this.pool, async (cliente) => {
      const actual = await cliente.query<{ tiempo_limite_min: number }>(
        'SELECT tiempo_limite_min FROM evaluaciones WHERE id_evaluacion = $1 FOR UPDATE',
        [idAssessment],
      );
      if (actual.rows[0] === undefined) throw new AssessmentNoEncontrado();
      const { preguntas } = datos;
      const cambiaTiempo = actual.rows[0].tiempo_limite_min !== datos.tiempoLimiteMin;
      if ((preguntas !== undefined || cambiaTiempo) && (await tieneEnvios(cliente, idAssessment))) {
        throw new AssessmentConEnvios('modificar');
      }
      await cliente.query(
        'UPDATE evaluaciones SET nombre = $2, descripcion = $3, tiempo_limite_min = $4 WHERE id_evaluacion = $1',
        [idAssessment, datos.nombre, datos.descripcion, datos.tiempoLimiteMin],
      );
      if (preguntas === undefined) return;
      await cliente.query('UPDATE evaluaciones SET cantidad_preguntas = $2 WHERE id_evaluacion = $1', [idAssessment, preguntas.length]);
      await reemplazarPreguntas(cliente, idAssessment, preguntas);
    });
  }

  eliminar(idAssessment: string): Promise<void> {
    return inTransaction(this.pool, async (cliente) => {
      const existe = await cliente.query('SELECT 1 FROM evaluaciones WHERE id_evaluacion = $1 FOR UPDATE', [idAssessment]);
      if (existe.rowCount === 0) throw new AssessmentNoEncontrado();
      await exigirSinEnvios(cliente, idAssessment, 'eliminar');
      // Las preguntas, los casos, los lenguajes y las asignaciones se eliminan por ON DELETE CASCADE.
      await cliente.query('DELETE FROM evaluaciones WHERE id_evaluacion = $1', [idAssessment]);
    });
  }

  async cambiarEstado(idAssessment: string, activo: boolean): Promise<AssessmentCreado> {
    const { rows } = await this.pool.query<FilaAssessment>(
      `UPDATE evaluaciones SET activo = $2 WHERE id_evaluacion = $1
       RETURNING id_evaluacion, nombre, descripcion, tiempo_limite_min, cantidad_preguntas, activo`,
      [idAssessment, activo],
    );
    if (rows[0] === undefined) throw new AssessmentNoEncontrado();
    return aAssessmentCreado(rows[0]);
  }

  crearCompleto(assessment: NuevoAssessmentCompleto): Promise<AssessmentCompletoCreado> {
    return inTransaction(this.pool, async (cliente) => {
      const { rows } = await cliente.query<{ id_evaluacion: string; activo: boolean }>(
        `INSERT INTO evaluaciones (nombre, descripcion, tiempo_limite_min, cantidad_preguntas, creado_por)
         VALUES ($1, $2, $3, $4, $5) RETURNING id_evaluacion, activo`,
        [assessment.nombre, assessment.descripcion, assessment.tiempoLimiteMin, assessment.cantidadPreguntas, assessment.creadoPor],
      );
      const { id_evaluacion: id, activo } = rows[0]!;
      const preguntas: Array<{ id: string; orden: number }> = [];
      for (const [indice, pregunta] of assessment.preguntas.entries()) {
        const orden = indice + 1;
        const insertada = await cliente.query<{ id_pregunta: string }>(
          `INSERT INTO preguntas (id_evaluacion, titulo, descripcion, puntaje, orden)
           VALUES ($1, $2, $3, $4, $5) RETURNING id_pregunta`,
          [id, pregunta.titulo, pregunta.descripcion, pregunta.puntaje, orden],
        );
        const idPregunta = insertada.rows[0]!.id_pregunta;
        await insertarLenguajes(cliente, idPregunta, pregunta.lenguajes);
        await insertarCasos(cliente, idPregunta, pregunta.casos);
        preguntas.push({ id: idPregunta, orden });
      }
      return {
        id,
        nombre: assessment.nombre,
        descripcion: assessment.descripcion,
        tiempoLimiteMin: assessment.tiempoLimiteMin,
        cantidadPreguntas: assessment.cantidadPreguntas,
        activo,
        preguntas,
      };
    });
  }

  async crear(assessment: NuevoAssessment): Promise<AssessmentCreado> {
    const resultado = await this.pool.query<{
      id_evaluacion: string;
      nombre: string;
      descripcion: string;
      tiempo_limite_min: number;
      cantidad_preguntas: number;
      activo: boolean;
    }>(
      `INSERT INTO evaluaciones (nombre, descripcion, tiempo_limite_min, cantidad_preguntas, creado_por)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_evaluacion, nombre, descripcion, tiempo_limite_min, cantidad_preguntas, activo`,
      [
        assessment.nombre,
        assessment.descripcion,
        assessment.tiempoLimiteMin,
        assessment.cantidadPreguntas,
        assessment.creadoPor,
      ],
    );
    const fila = resultado.rows[0]!;
    return {
      id: fila.id_evaluacion,
      nombre: fila.nombre,
      descripcion: fila.descripcion,
      tiempoLimiteMin: fila.tiempo_limite_min,
      cantidadPreguntas: fila.cantidad_preguntas,
      activo: fila.activo,
    };
  }
}

// El orden es único por assessment (y por pregunta, para los casos): se desplaza fuera del rango antes de asignar el definitivo.
const DESPLAZAMIENTO_ORDEN = 10000;

async function insertarLenguajes(cliente: pg.PoolClient, idPregunta: string, lenguajes: readonly LenguajePregunta[]): Promise<void> {
  await cliente.query(
    `INSERT INTO pregunta_lenguajes (id_pregunta, id_lenguaje, plantilla_codigo)
     SELECT $1, t.id_lenguaje, t.plantilla_codigo FROM unnest($2::smallint[], $3::text[]) AS t(id_lenguaje, plantilla_codigo)`,
    [idPregunta, lenguajes.map((l) => l.id), lenguajes.map((l) => l.plantillaCodigo)],
  );
}

async function insertarCasos(cliente: pg.PoolClient, idPregunta: string, casos: readonly CasoEditable[]): Promise<void> {
  await cliente.query(
    `INSERT INTO casos_prueba (id_pregunta, entrada, salida_esperada, es_oculto, orden)
     SELECT $1, t.entrada, t.salida_esperada, t.es_oculto, t.orden
       FROM unnest($2::text[], $3::text[], $4::boolean[], $5::int[]) AS t(entrada, salida_esperada, es_oculto, orden)`,
    [
      idPregunta,
      casos.map((c) => c.entrada),
      casos.map((c) => c.salidaEsperada),
      casos.map((c) => c.esOculto),
      casos.map((_c, j) => j + 1),
    ],
  );
}

/** Deja las preguntas del assessment (con sus lenguajes y casos) exactamente como se envían. */
async function reemplazarPreguntas(cliente: pg.PoolClient, idAssessment: string, preguntas: readonly PreguntaEditable[]): Promise<void> {
  const existentes = await cliente.query<{ id_pregunta: string }>('SELECT id_pregunta FROM preguntas WHERE id_evaluacion = $1', [idAssessment]);
  const idsExistentes = new Set(existentes.rows.map((f) => f.id_pregunta));
  if (preguntas.some((p) => p.id !== undefined && !idsExistentes.has(p.id))) throw new PreguntaNoEncontrada();

  const casosExistentes = await cliente.query<{ id_pregunta: string; id_caso: string }>(
    'SELECT id_pregunta, id_caso FROM casos_prueba WHERE id_pregunta = ANY($1::uuid[])',
    [[...idsExistentes]],
  );
  const casosPorPregunta = new Map<string, Set<string>>();
  for (const fila of casosExistentes.rows) {
    casosPorPregunta.set(fila.id_pregunta, (casosPorPregunta.get(fila.id_pregunta) ?? new Set()).add(fila.id_caso));
  }
  for (const pregunta of preguntas) {
    const propios = pregunta.id === undefined ? new Set<string>() : (casosPorPregunta.get(pregunta.id) ?? new Set<string>());
    if (pregunta.casos.some((c) => c.id !== undefined && !propios.has(c.id))) throw new CasoPruebaNoEncontrado();
  }

  const conservadas = preguntas.flatMap((p) => (p.id === undefined ? [] : [p.id]));
  // Los casos, lenguajes y asignaciones de las preguntas eliminadas se eliminan por ON DELETE CASCADE.
  await cliente.query('DELETE FROM preguntas WHERE id_evaluacion = $1 AND id_pregunta <> ALL($2::uuid[])', [idAssessment, conservadas]);
  await cliente.query('UPDATE preguntas SET orden = orden + $2::int WHERE id_evaluacion = $1', [idAssessment, DESPLAZAMIENTO_ORDEN]);

  for (const [indice, pregunta] of preguntas.entries()) {
    const orden = indice + 1;
    if (pregunta.id === undefined) {
      const insertada = await cliente.query<{ id_pregunta: string }>(
        `INSERT INTO preguntas (id_evaluacion, titulo, descripcion, puntaje, orden)
         VALUES ($1, $2, $3, $4, $5) RETURNING id_pregunta`,
        [idAssessment, pregunta.titulo, pregunta.descripcion, pregunta.puntaje, orden],
      );
      const idNueva = insertada.rows[0]!.id_pregunta;
      await insertarLenguajes(cliente, idNueva, pregunta.lenguajes);
      await insertarCasos(cliente, idNueva, pregunta.casos);
      continue;
    }
    await cliente.query('UPDATE preguntas SET titulo = $2, descripcion = $3, puntaje = $4, orden = $5 WHERE id_pregunta = $1', [
      pregunta.id,
      pregunta.titulo,
      pregunta.descripcion,
      pregunta.puntaje,
      orden,
    ]);
    await cliente.query('DELETE FROM pregunta_lenguajes WHERE id_pregunta = $1', [pregunta.id]);
    await insertarLenguajes(cliente, pregunta.id, pregunta.lenguajes);
    await reemplazarCasos(cliente, pregunta.id, pregunta.casos);
  }
}

async function reemplazarCasos(cliente: pg.PoolClient, idPregunta: string, casos: readonly CasoEditable[]): Promise<void> {
  const conservados = casos.flatMap((c) => (c.id === undefined ? [] : [c.id]));
  await cliente.query('DELETE FROM casos_prueba WHERE id_pregunta = $1 AND id_caso <> ALL($2::uuid[])', [idPregunta, conservados]);
  await cliente.query('UPDATE casos_prueba SET orden = orden + $2::int WHERE id_pregunta = $1', [idPregunta, DESPLAZAMIENTO_ORDEN]);
  for (const [indice, caso] of casos.entries()) {
    const orden = indice + 1;
    if (caso.id === undefined) {
      await cliente.query(
        'INSERT INTO casos_prueba (id_pregunta, entrada, salida_esperada, es_oculto, orden) VALUES ($1, $2, $3, $4, $5)',
        [idPregunta, caso.entrada, caso.salidaEsperada, caso.esOculto, orden],
      );
    } else {
      await cliente.query('UPDATE casos_prueba SET entrada = $2, salida_esperada = $3, es_oculto = $4, orden = $5 WHERE id_caso = $1', [
        caso.id,
        caso.entrada,
        caso.salidaEsperada,
        caso.esOculto,
        orden,
      ]);
    }
  }
}
