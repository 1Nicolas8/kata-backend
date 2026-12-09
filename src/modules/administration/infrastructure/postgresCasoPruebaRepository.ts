import type pg from 'pg';
import type { CasoPruebaCreado, NuevoCasoPrueba, CasoPruebaRepository } from '../application/ports.js';
import { PreguntaNoEncontrada } from '../domain/errors.js';
import { inTransaction } from './transaction.js';

export class PostgresCasoPruebaRepository implements CasoPruebaRepository {
  constructor(private readonly pool: pg.Pool) {}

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
