import type pg from 'pg';
import type { DatosPreguntaEditable, NuevaPregunta, PreguntaCreada, PreguntaRepository } from '../application/ports.js';
import { AssessmentNoEncontrado, LimitePreguntasAlcanzado, PreguntaNoEncontrada } from '../domain/errors.js';
import { exigirSinEnvios } from './consultaEnvios.js';
import { inTransaction } from './transaction.js';

export class PostgresPreguntaRepository implements PreguntaRepository {
  constructor(private readonly pool: pg.Pool) {}

  actualizar(idPregunta: string, datos: DatosPreguntaEditable): Promise<PreguntaCreada> {
    return inTransaction(this.pool, async (cliente) => {
      const idAssessment = await bloquearAssessmentDePregunta(cliente, idPregunta);
      await exigirSinEnvios(cliente, idAssessment, 'modificar');
      const { rows } = await cliente.query<{ orden: number }>(
        'UPDATE preguntas SET titulo = $2, descripcion = $3, puntaje = $4 WHERE id_pregunta = $1 RETURNING orden',
        [idPregunta, datos.titulo, datos.descripcion, datos.puntaje],
      );
      await cliente.query('DELETE FROM pregunta_lenguajes WHERE id_pregunta = $1', [idPregunta]);
      await cliente.query(
        `INSERT INTO pregunta_lenguajes (id_pregunta, id_lenguaje, plantilla_codigo)
         SELECT $1, t.id_lenguaje, t.plantilla_codigo FROM unnest($2::smallint[], $3::text[]) AS t(id_lenguaje, plantilla_codigo)`,
        [idPregunta, datos.lenguajes.map((l) => l.id), datos.lenguajes.map((l) => l.plantillaCodigo)],
      );
      return { id: idPregunta, idAssessment, orden: rows[0]!.orden, ...datos };
    });
  }

  eliminar(idPregunta: string): Promise<void> {
    return inTransaction(this.pool, async (cliente) => {
      const idAssessment = await bloquearAssessmentDePregunta(cliente, idPregunta);
      await exigirSinEnvios(cliente, idAssessment, 'modificar');
      const eliminada = await cliente.query<{ orden: number }>('DELETE FROM preguntas WHERE id_pregunta = $1 RETURNING orden', [idPregunta]);
      // El orden es único por assessment: se desplaza fuera del rango y se regresa para no chocar a mitad de la actualización.
      const desplazamiento = 10000;
      await cliente.query('UPDATE preguntas SET orden = orden + $3::int WHERE id_evaluacion = $1 AND orden > $2::int', [
        idAssessment,
        eliminada.rows[0]!.orden,
        desplazamiento,
      ]);
      await cliente.query('UPDATE preguntas SET orden = orden - $2::int - 1 WHERE id_evaluacion = $1 AND orden > $2::int', [
        idAssessment,
        desplazamiento,
      ]);
    });
  }

  crear(pregunta: NuevaPregunta): Promise<PreguntaCreada> {
    return inTransaction(this.pool, async (cliente) => {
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

/** Bloquea el assessment de la pregunta (serializa con otras ediciones) y devuelve su identificador. */
async function bloquearAssessmentDePregunta(cliente: pg.PoolClient, idPregunta: string): Promise<string> {
  const { rows } = await cliente.query<{ id_evaluacion: string }>(
    `SELECT e.id_evaluacion FROM preguntas p JOIN evaluaciones e ON e.id_evaluacion = p.id_evaluacion
      WHERE p.id_pregunta = $1 FOR UPDATE OF e`,
    [idPregunta],
  );
  if (rows[0] === undefined) throw new PreguntaNoEncontrada();
  return rows[0].id_evaluacion;
}
