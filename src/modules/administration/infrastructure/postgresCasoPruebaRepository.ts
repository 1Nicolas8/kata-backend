import type pg from 'pg';
import type { CasoPruebaCreado, NuevoCasoDePregunta, NuevoCasoPrueba, CasoPruebaRepository } from '../application/ports.js';
import { CasoPruebaNoEncontrado, PreguntaNoEncontrada } from '../domain/errors.js';
import { exigirSinEnvios } from './consultaEnvios.js';
import { inTransaction } from './transaction.js';

export class PostgresCasoPruebaRepository implements CasoPruebaRepository {
  constructor(private readonly pool: pg.Pool) {}

  actualizar(idCaso: string, datos: NuevoCasoDePregunta): Promise<CasoPruebaCreado> {
    return inTransaction(this.pool, async (cliente) => {
      await bloquearYExigirSinEnvios(cliente, idCaso);
      const { rows } = await cliente.query<{ id_pregunta: string; orden: number }>(
        `UPDATE casos_prueba SET entrada = $2, salida_esperada = $3, es_oculto = $4
          WHERE id_caso = $1 RETURNING id_pregunta, orden`,
        [idCaso, datos.entrada, datos.salidaEsperada, datos.esOculto],
      );
      return { id: idCaso, idPregunta: rows[0]!.id_pregunta, orden: rows[0]!.orden, ...datos };
    });
  }

  eliminar(idCaso: string): Promise<void> {
    return inTransaction(this.pool, async (cliente) => {
      await bloquearYExigirSinEnvios(cliente, idCaso);
      await cliente.query('DELETE FROM casos_prueba WHERE id_caso = $1', [idCaso]);
    });
  }

  crear(caso: NuevoCasoPrueba): Promise<CasoPruebaCreado> {
    return inTransaction(this.pool, async (cliente) => {
      const pregunta = await cliente.query(
        'SELECT 1 FROM preguntas WHERE id_pregunta = $1 FOR UPDATE',
        [caso.idPregunta],
      );
      if (pregunta.rowCount === 0) throw new PreguntaNoEncontrada();
      const insertado = await cliente.query<{ id_caso: string; orden: number }>(
        `INSERT INTO casos_prueba (id_pregunta, entrada, salida_esperada, es_oculto, orden)
         VALUES ($1, $2, $3, $4,
           (SELECT COALESCE(max(orden), 0) + 1 FROM casos_prueba WHERE id_pregunta = $1))
         RETURNING id_caso, orden`,
        [caso.idPregunta, caso.entrada, caso.salidaEsperada, caso.esOculto],
      );
      const fila = insertado.rows[0]!;
      return { id: fila.id_caso, orden: fila.orden, ...caso };
    });
  }
}

async function bloquearYExigirSinEnvios(cliente: pg.PoolClient, idCaso: string): Promise<void> {
  const { rows } = await cliente.query<{ id_evaluacion: string }>(
    `SELECT e.id_evaluacion
       FROM casos_prueba c JOIN preguntas p ON p.id_pregunta = c.id_pregunta
       JOIN evaluaciones e ON e.id_evaluacion = p.id_evaluacion
      WHERE c.id_caso = $1 FOR UPDATE OF e`,
    [idCaso],
  );
  if (rows[0] === undefined) throw new CasoPruebaNoEncontrado();
  await exigirSinEnvios(cliente, rows[0].id_evaluacion, 'modificar');
}
