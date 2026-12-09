import type pg from 'pg';
import { inTransaction } from './transaction.js';
import { exigirSinEnvios, tieneEnvios } from './consultaEnvios.js';
import { AssessmentConEnvios, AssessmentNoEncontrado, CantidadPreguntasInferiorARegistradas } from '../domain/errors.js';
import type {
  AssessmentCompletoCreado,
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
        await cliente.query(
          `INSERT INTO pregunta_lenguajes (id_pregunta, id_lenguaje, plantilla_codigo)
           SELECT $1, t.id_lenguaje, t.plantilla_codigo FROM unnest($2::smallint[], $3::text[]) AS t(id_lenguaje, plantilla_codigo)`,
          [idPregunta, pregunta.lenguajes.map((l) => l.id), pregunta.lenguajes.map((l) => l.plantillaCodigo)],
        );
        await cliente.query(
          `INSERT INTO casos_prueba (id_pregunta, entrada, salida_esperada, es_oculto, orden)
           SELECT $1, t.entrada, t.salida_esperada, t.es_oculto, t.orden
             FROM unnest($2::text[], $3::text[], $4::boolean[], $5::int[]) AS t(entrada, salida_esperada, es_oculto, orden)`,
          [
            idPregunta,
            pregunta.casos.map((c) => c.entrada),
            pregunta.casos.map((c) => c.salidaEsperada),
            pregunta.casos.map((c) => c.esOculto),
            pregunta.casos.map((_c, j) => j + 1),
          ],
        );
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
