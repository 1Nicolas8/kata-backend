import type pg from 'pg';
import type { AsignacionCreada, RepositorioAsignaciones } from '../aplicacion/puertos.js';
import { calcularFaltantes } from '../dominio/completitudAssessment.js';
import {
  AsignacionDuplicada,
  AssessmentIncompleto,
  AssessmentNoEncontrado,
  CandidatoNoEncontrado,
} from '../dominio/errores.js';
import { Rol } from '../../autenticacion/dominio/roles.js';
import { enTransaccion } from './transaccion.js';

const VIOLACION_UNICIDAD = '23505';
const ESTADO_PENDIENTE = 1;

export class RepositorioAsignacionesPostgres implements RepositorioAsignaciones {
  constructor(private readonly pool: pg.Pool) {}

  asignar(idAssessment: string, idsCandidatos: readonly string[]): Promise<AsignacionCreada[]> {
    return enTransaccion(this.pool, async (cliente) => {
      const assessment = await cliente.query<{ cantidad_preguntas: number }>(
        'SELECT cantidad_preguntas FROM evaluaciones WHERE id_evaluacion = $1 FOR UPDATE',
        [idAssessment],
      );
      if (assessment.rowCount === 0) throw new AssessmentNoEncontrado();

      const candidatos = await cliente.query(
        'SELECT 1 FROM usuarios WHERE id_usuario = ANY($1::uuid[]) AND id_rol = $2',
        [[...idsCandidatos], Rol.Candidato],
      );
      if (candidatos.rowCount !== idsCandidatos.length) throw new CandidatoNoEncontrado();

      const preguntas = await cliente.query<{ orden: number; visibles: number; ocultos: number }>(
        `SELECT p.orden,
                count(c.id_caso) FILTER (WHERE NOT c.es_oculto)::int AS visibles,
                count(c.id_caso) FILTER (WHERE c.es_oculto)::int AS ocultos
           FROM preguntas p
           LEFT JOIN casos_prueba c ON c.id_pregunta = p.id_pregunta
          WHERE p.id_evaluacion = $1
          GROUP BY p.id_pregunta, p.orden`,
        [idAssessment],
      );
      const faltantes = calcularFaltantes(
        assessment.rows[0]!.cantidad_preguntas,
        preguntas.rows.map((f) => ({ orden: f.orden, casosVisibles: f.visibles, casosOcultos: f.ocultos })),
      );
      if (faltantes.length > 0) throw new AssessmentIncompleto(faltantes);

      try {
        const insertadas = await cliente.query<{ id_asignacion: string; id_candidato: string }>(
          `INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado)
           SELECT $1, c, $3 FROM unnest($2::uuid[]) WITH ORDINALITY AS t(c, n) ORDER BY n
           RETURNING id_asignacion, id_candidato`,
          [idAssessment, [...idsCandidatos], ESTADO_PENDIENTE],
        );
        return insertadas.rows.map((f) => ({
          id: f.id_asignacion,
          idAssessment,
          idCandidato: f.id_candidato,
          estado: 'Pendiente' as const,
        }));
      } catch (error) {
        if ((error as { code?: string }).code === VIOLACION_UNICIDAD) throw new AsignacionDuplicada();
        throw error;
      }
    });
  }
}
