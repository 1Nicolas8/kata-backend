import type pg from 'pg';
import type { RepositorioResultados, ResultadoPregunta } from '../aplicacion/puertos.js';

interface FilaResultado {
  id_pregunta: string;
  orden: number;
  titulo: string;
  puntaje: number;
  respondida: boolean;
  casos_exitosos: number;
  casos_totales: number;
  puntaje_obtenido: string;
}

export class RepositorioResultadosPostgres implements RepositorioResultados {
  constructor(private readonly pool: pg.Pool) {}

  async listarResultadosPreguntas(idAsignacion: string, idCandidato: string): Promise<ResultadoPregunta[]> {
    // Una sola sentencia: el último envío de cada pregunta con LATERAL y el total de casos con una subconsulta agregada.
    const { rows } = await this.pool.query<FilaResultado>(
      `SELECT p.id_pregunta, p.orden, p.titulo, p.puntaje,
              u.id_envio IS NOT NULL AS respondida,
              COALESCE(u.casos_exitosos, 0)::int AS casos_exitosos,
              COALESCE(u.casos_totales, t.total, 0)::int AS casos_totales,
              COALESCE(u.puntaje_obtenido, 0) AS puntaje_obtenido
         FROM asignaciones a
         JOIN preguntas p ON p.id_evaluacion = a.id_evaluacion
         LEFT JOIN LATERAL (
              SELECT v.id_envio, v.casos_exitosos, v.casos_totales, v.puntaje_obtenido FROM envios v
               WHERE v.id_asignacion = a.id_asignacion AND v.id_pregunta = p.id_pregunta
               ORDER BY v.fecha_envio DESC, v.id_envio DESC LIMIT 1) u ON true
         LEFT JOIN LATERAL (
              SELECT count(*) AS total FROM casos_prueba c WHERE c.id_pregunta = p.id_pregunta) t ON true
        WHERE a.id_asignacion = $1 AND a.id_candidato = $2
        ORDER BY p.orden`,
      [idAsignacion, idCandidato],
    );
    return rows.map((f) => ({
      id: f.id_pregunta,
      orden: f.orden,
      titulo: f.titulo,
      puntaje: f.puntaje,
      respondida: f.respondida,
      casosExitosos: f.casos_exitosos,
      casosTotales: f.casos_totales,
      puntajeObtenido: Number(f.puntaje_obtenido),
    }));
  }
}
