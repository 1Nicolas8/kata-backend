import type pg from 'pg';
import { enTransaccion } from '../../administracion/infraestructura/transaccion.js';
import type { EnvioARegistrar, PreguntaEjecutable, RepositorioEnvios } from '../aplicacion/puertos.js';

export class RepositorioEnviosPostgres implements RepositorioEnvios {
  constructor(private readonly pool: pg.Pool) {}

  async buscarPreguntaEjecutable(idAsignacion: string, idCandidato: string, idPregunta: string): Promise<PreguntaEjecutable | null> {
    const { rows } = await this.pool.query<{
      id_pregunta: string;
      puntaje: number;
      lenguajes: number[];
      casos: Array<{ id: string; entrada: string; salidaEsperada: string; esOculto: boolean }>;
    }>(
      `SELECT p.id_pregunta, p.puntaje,
              COALESCE((SELECT array_agg(pl.id_lenguaje ORDER BY pl.id_lenguaje) FROM pregunta_lenguajes pl
                         WHERE pl.id_pregunta = p.id_pregunta), '{}') AS lenguajes,
              COALESCE((SELECT json_agg(json_build_object('id', c.id_caso, 'entrada', c.entrada,
                                                           'salidaEsperada', c.salida_esperada, 'esOculto', c.es_oculto)
                                        ORDER BY c.orden)
                          FROM casos_prueba c WHERE c.id_pregunta = p.id_pregunta), '[]'::json) AS casos
         FROM asignaciones a
         JOIN preguntas p ON p.id_evaluacion = a.id_evaluacion
        WHERE a.id_asignacion = $1 AND a.id_candidato = $2 AND p.id_pregunta = $3`,
      [idAsignacion, idCandidato, idPregunta],
    );
    const fila = rows[0];
    if (fila === undefined) return null;
    return { id: fila.id_pregunta, puntaje: fila.puntaje, lenguajesPermitidos: fila.lenguajes, casos: fila.casos };
  }

  registrarEnvio(envio: EnvioARegistrar): Promise<string> {
    return enTransaccion(this.pool, async (cliente) => {
      const { rows } = await cliente.query<{ id_envio: string }>(
        `INSERT INTO envios (id_asignacion, id_pregunta, id_lenguaje, id_estado, codigo_fuente, salida_compilacion,
                             casos_exitosos, casos_totales, puntaje_obtenido)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id_envio`,
        [
          envio.idAsignacion,
          envio.idPregunta,
          envio.idLenguaje,
          envio.idEstado,
          envio.codigoFuente,
          envio.salidaCompilacion,
          envio.casosExitosos,
          envio.casosTotales,
          envio.puntajeObtenido,
        ],
      );
      const idEnvio = rows[0]!.id_envio;
      if (envio.resultados.length > 0) {
        await cliente.query(
          `INSERT INTO resultados_casos (id_envio, id_caso, exitoso, salida_obtenida, error, tiempo_ms)
           SELECT $1, * FROM unnest($2::uuid[], $3::boolean[], $4::text[], $5::text[], $6::int[])`,
          [
            idEnvio,
            envio.resultados.map((r) => r.idCaso),
            envio.resultados.map((r) => r.exitoso),
            envio.resultados.map((r) => r.salidaObtenida),
            envio.resultados.map((r) => r.error),
            envio.resultados.map((r) => r.tiempoMs),
          ],
        );
      }
      return idEnvio;
    });
  }
}
