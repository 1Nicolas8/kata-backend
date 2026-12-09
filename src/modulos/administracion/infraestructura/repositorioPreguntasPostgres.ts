import type pg from 'pg';
import type { NuevaPregunta, PreguntaCreada, RepositorioPreguntas } from '../aplicacion/puertos.js';
import { AssessmentNoEncontrado, LimitePreguntasAlcanzado } from '../dominio/errores.js';
import { enTransaccion } from './transaccion.js';

export class RepositorioPreguntasPostgres implements RepositorioPreguntas {
  constructor(private readonly pool: pg.Pool) {}

  crear(pregunta: NuevaPregunta): Promise<PreguntaCreada> {
    return enTransaccion(this.pool, async (cliente) => {
      const assessment = await cliente.query<{ cantidad_preguntas: number }>(
        'SELECT cantidad_preguntas FROM evaluaciones WHERE id_evaluacion = $1 FOR UPDATE',
        [pregunta.idAssessment],
      );
      if (assessment.rowCount === 0) throw new AssessmentNoEncontrado();
      const cantidadDefinida = assessment.rows[0]!.cantidad_preguntas;

      const existentes = await cliente.query<{ total: number; maximo: number }>(
        'SELECT count(*)::int AS total, COALESCE(max(orden), 0)::int AS maximo FROM preguntas WHERE id_evaluacion = $1',
        [pregunta.idAssessment],
      );
      const { total, maximo } = existentes.rows[0]!;
      if (total >= cantidadDefinida) throw new LimitePreguntasAlcanzado(cantidadDefinida);

      const orden = maximo + 1;
      const insertada = await cliente.query<{ id_pregunta: string }>(
        `INSERT INTO preguntas (id_evaluacion, titulo, descripcion, puntaje, orden)
         VALUES ($1, $2, $3, $4, $5) RETURNING id_pregunta`,
        [pregunta.idAssessment, pregunta.titulo, pregunta.descripcion, pregunta.puntaje, orden],
      );
      const id = insertada.rows[0]!.id_pregunta;
      await cliente.query(
        `INSERT INTO pregunta_lenguajes (id_pregunta, id_lenguaje, plantilla_codigo)
         SELECT $1, t.id_lenguaje, t.plantilla_codigo FROM unnest($2::smallint[], $3::text[]) AS t(id_lenguaje, plantilla_codigo)`,
        [id, pregunta.lenguajes.map((l) => l.id), pregunta.lenguajes.map((l) => l.plantillaCodigo)],
      );
      return { id, orden, ...pregunta };
    });
  }
}
