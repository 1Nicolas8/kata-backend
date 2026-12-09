import type pg from 'pg';
import type { CasoPruebaCreado, NuevoCasoPrueba, RepositorioCasosPrueba } from '../aplicacion/puertos.js';
import { PreguntaNoEncontrada } from '../dominio/errores.js';
import { enTransaccion } from './transaccion.js';

export class RepositorioCasosPruebaPostgres implements RepositorioCasosPrueba {
  constructor(private readonly pool: pg.Pool) {}

  crear(caso: NuevoCasoPrueba): Promise<CasoPruebaCreado> {
    return enTransaccion(this.pool, async (cliente) => {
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
