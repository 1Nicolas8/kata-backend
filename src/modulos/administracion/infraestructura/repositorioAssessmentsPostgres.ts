import type pg from 'pg';
import { enTransaccion } from './transaccion.js';
import type {
  AssessmentCompletoCreado,
  AssessmentCreado,
  NuevoAssessment,
  NuevoAssessmentCompleto,
  RepositorioAssessments,
} from '../aplicacion/puertos.js';

export class RepositorioAssessmentsPostgres implements RepositorioAssessments {
  constructor(private readonly pool: pg.Pool) {}

  crearCompleto(assessment: NuevoAssessmentCompleto): Promise<AssessmentCompletoCreado> {
    return enTransaccion(this.pool, async (cliente) => {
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
