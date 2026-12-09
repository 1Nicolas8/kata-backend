import type pg from 'pg';
import { AssessmentConEnvios } from '../domain/errors.js';

/** Un assessment «tiene envíos» cuando existe algún envío de cualquiera de sus asignaciones. */
export async function tieneEnvios(cliente: Pick<pg.Pool, 'query'>, idAssessment: string): Promise<boolean> {
  const { rows } = await cliente.query<{ tiene: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM envios v JOIN asignaciones a ON a.id_asignacion = v.id_asignacion
                     WHERE a.id_evaluacion = $1) AS tiene`,
    [idAssessment],
  );
  return rows[0]!.tiene;
}

/** Fragmento SQL (con `e` como alias de `evaluaciones`) equivalente a `tieneEnvios`, para listados. */
export const SQL_TIENE_ENVIOS = `EXISTS (SELECT 1 FROM envios v JOIN asignaciones a ON a.id_asignacion = v.id_asignacion
                                         WHERE a.id_evaluacion = e.id_evaluacion)`;

export async function exigirSinEnvios(cliente: pg.PoolClient, idAssessment: string, operacion: 'modificar' | 'eliminar'): Promise<void> {
  if (await tieneEnvios(cliente, idAssessment)) throw new AssessmentConEnvios(operacion);
}
