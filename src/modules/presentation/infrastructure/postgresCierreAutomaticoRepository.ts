import type pg from 'pg';
import type { CierreAutomaticoRepository } from '../application/ports.js';
import { EstadoAsignacion } from '../domain/estadoAsignacion.js';

export class PostgresCierreAutomaticoRepository implements CierreAutomaticoRepository {
  constructor(private readonly pool: pg.Pool) {}

  async finalizarVencidos(ahora: Date): Promise<number> {
    // Una sola sentencia idempotente: la fila ya cerrada deja de cumplir id_estado = En curso, así que otra instancia no la repite.
    const resultado = await this.pool.query(
      `UPDATE asignaciones a
          SET id_estado = $1,
              fecha_fin = a.fecha_inicio + (e.tiempo_limite_min * interval '1 minute')
         FROM evaluaciones e
        WHERE e.id_evaluacion = a.id_evaluacion
          AND a.id_estado = $2
          AND a.fecha_inicio + (e.tiempo_limite_min * interval '1 minute') <= $3`,
      [EstadoAsignacion.Finalizada, EstadoAsignacion.EnCurso, ahora],
    );
    return resultado.rowCount ?? 0;
  }
}
