import type pg from 'pg';
import type { AssessmentCreado, NuevoAssessment, RepositorioAssessments } from '../aplicacion/puertos.js';

export class RepositorioAssessmentsPostgres implements RepositorioAssessments {
  constructor(private readonly pool: pg.Pool) {}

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
