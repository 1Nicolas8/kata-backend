import type pg from 'pg';
import type {
  CasoEnvioDetalle,
  EnvioDetalleFila,
  EnvioHistorialFila,
  FiltroResultados,
  ResultadoAsignacionFila,
  ResultadoDetalleFila,
  ResultadoPreguntaFila,
  ResultadosAdministradorRepository,
} from '../application/ports.js';
import { EstadoAsignacion } from '../../presentation/domain/estadoAsignacion.js';

interface FilaCabecera {
  id_asignacion: string;
  id_usuario: string;
  nombre: string;
  correo: string;
  id_evaluacion: string;
  nombre_evaluacion: string;
  id_estado: number;
  fecha_inicio: Date;
  fecha_fin: Date | null;
  tiempo_limite_min: number;
  puntaje_obtenido: number;
  puntaje_maximo: number;
  fecha_aceptacion_grabacion: Date | null;
  url_grabacion: string | null;
}

// Último envío de la pregunta en la asignación: el que se califica (RN-003).
const ULTIMO_ENVIO = `(SELECT v.id_envio FROM envios v
                        WHERE v.id_asignacion = a.id_asignacion AND v.id_pregunta = p.id_pregunta
                        ORDER BY v.fecha_envio DESC, v.id_envio DESC LIMIT 1)`;

export class PostgresResultadosAdministradorRepository implements ResultadosAdministradorRepository {
  constructor(private readonly pool: pg.Pool) {}

  listarResultados(filtro: FiltroResultados): Promise<ResultadoAsignacionFila[]> {
    return this.consultarCabeceras({ idAssessment: filtro.idAssessment, idCandidato: filtro.idCandidato });
  }

  async buscarResultado(idAsignacion: string): Promise<ResultadoDetalleFila | null> {
    const [cabecera] = await this.consultarCabeceras({ idAsignacion });
    if (cabecera === undefined) return null;
    const { rows } = await this.pool.query<{
      id_pregunta: string;
      titulo: string;
      orden: number;
      puntaje: number;
      id_lenguaje: number | null;
      casos_exitosos: number;
      casos_totales: number;
      puntaje_obtenido: number;
      cantidad_envios: number;
    }>(
      `SELECT p.id_pregunta, p.titulo, p.orden, p.puntaje,
              u.id_lenguaje,
              COALESCE(u.casos_exitosos, 0)::int AS casos_exitosos,
              COALESCE(u.casos_totales, (SELECT count(*) FROM casos_prueba c WHERE c.id_pregunta = p.id_pregunta), 0)::int AS casos_totales,
              COALESCE(u.puntaje_obtenido, 0)::float8 AS puntaje_obtenido,
              (SELECT count(*)::int FROM envios n WHERE n.id_asignacion = a.id_asignacion AND n.id_pregunta = p.id_pregunta) AS cantidad_envios
         FROM asignaciones a
         JOIN preguntas p ON p.id_evaluacion = a.id_evaluacion
         LEFT JOIN envios u ON u.id_envio = ${ULTIMO_ENVIO}
        WHERE a.id_asignacion = $1
        ORDER BY p.orden`,
      [idAsignacion],
    );
    const preguntas: ResultadoPreguntaFila[] = rows.map((f) => ({
      id: f.id_pregunta,
      titulo: f.titulo,
      orden: f.orden,
      puntajeMaximo: f.puntaje,
      idLenguaje: f.id_lenguaje,
      casosExitosos: f.casos_exitosos,
      casosTotales: f.casos_totales,
      puntajeObtenido: f.puntaje_obtenido,
      cantidadEnvios: f.cantidad_envios,
    }));
    return { cabecera, preguntas };
  }

  async listarEnvios(idAsignacion: string, idPregunta: string): Promise<EnvioHistorialFila[]> {
    const { rows } = await this.pool.query<{
      id_envio: string;
      fecha_envio: Date;
      id_lenguaje: number;
      id_estado: number;
      casos_exitosos: number;
      casos_totales: number;
      puntaje_obtenido: number;
      es_calificado: boolean;
    }>(
      `SELECT v.id_envio, v.fecha_envio, v.id_lenguaje, v.id_estado, v.casos_exitosos::int, v.casos_totales::int,
              v.puntaje_obtenido::float8 AS puntaje_obtenido,
              v.id_envio = (SELECT w.id_envio FROM envios w
                             WHERE w.id_asignacion = v.id_asignacion AND w.id_pregunta = v.id_pregunta
                             ORDER BY w.fecha_envio DESC, w.id_envio DESC LIMIT 1) AS es_calificado
         FROM envios v
        WHERE v.id_asignacion = $1 AND v.id_pregunta = $2
        ORDER BY v.fecha_envio DESC, v.id_envio DESC`,
      [idAsignacion, idPregunta],
    );
    return rows.map((f) => ({
      id: f.id_envio,
      fechaEnvio: f.fecha_envio,
      idLenguaje: f.id_lenguaje,
      idEstado: f.id_estado,
      casosExitosos: f.casos_exitosos,
      casosTotales: f.casos_totales,
      puntajeObtenido: f.puntaje_obtenido,
      esCalificado: f.es_calificado,
    }));
  }

  async buscarEnvio(idEnvio: string): Promise<EnvioDetalleFila | null> {
    const envio = await this.pool.query<{
      id_envio: string;
      id_asignacion: string;
      id_pregunta: string;
      codigo_fuente: string;
      id_lenguaje: number;
      id_estado: number;
      fecha_envio: Date;
      salida_compilacion: string | null;
      casos_exitosos: number;
      casos_totales: number;
      puntaje_obtenido: number;
    }>(
      `SELECT id_envio, id_asignacion, id_pregunta, codigo_fuente, id_lenguaje, id_estado, fecha_envio, salida_compilacion,
              casos_exitosos::int, casos_totales::int, puntaje_obtenido::float8 AS puntaje_obtenido
         FROM envios WHERE id_envio = $1`,
      [idEnvio],
    );
    const f = envio.rows[0];
    if (f === undefined) return null;
    const casos = await this.pool.query<{
      entrada: string;
      salida_esperada: string;
      salida_obtenida: string | null;
      exitoso: boolean;
      error: string | null;
      tiempo_ms: number | null;
      es_oculto: boolean;
    }>(
      `SELECT c.entrada, c.salida_esperada, r.salida_obtenida, r.exitoso, r.error, r.tiempo_ms, c.es_oculto
         FROM resultados_casos r
         JOIN casos_prueba c ON c.id_caso = r.id_caso
        WHERE r.id_envio = $1
        ORDER BY c.orden`,
      [idEnvio],
    );
    const detalleCasos: CasoEnvioDetalle[] = casos.rows.map((r) => ({
      entrada: r.entrada,
      salidaEsperada: r.salida_esperada,
      salidaObtenida: r.salida_obtenida,
      exitoso: r.exitoso,
      error: r.error,
      tiempoMs: r.tiempo_ms,
      esOculto: r.es_oculto,
    }));
    return {
      id: f.id_envio,
      idAsignacion: f.id_asignacion,
      idPregunta: f.id_pregunta,
      codigoFuente: f.codigo_fuente,
      idLenguaje: f.id_lenguaje,
      idEstado: f.id_estado,
      fechaEnvio: f.fecha_envio,
      salidaCompilacion: f.salida_compilacion,
      casosExitosos: f.casos_exitosos,
      casosTotales: f.casos_totales,
      puntajeObtenido: f.puntaje_obtenido,
      casos: detalleCasos,
    };
  }

  private async consultarCabeceras(filtro: {
    idAsignacion?: string | undefined;
    idAssessment?: string | undefined;
    idCandidato?: string | undefined;
  }): Promise<ResultadoAsignacionFila[]> {
    const { rows } = await this.pool.query<FilaCabecera>(
      `SELECT a.id_asignacion, u.id_usuario, u.nombre, u.correo, e.id_evaluacion, e.nombre AS nombre_evaluacion,
              a.id_estado, a.fecha_inicio, a.fecha_fin, e.tiempo_limite_min,
              a.fecha_aceptacion_grabacion, a.url_grabacion,
              COALESCE((SELECT round(sum(x.puntaje_obtenido), 2)::float8
                          FROM preguntas p
                          JOIN envios x ON x.id_envio = ${ULTIMO_ENVIO}
                         WHERE p.id_evaluacion = e.id_evaluacion), 0) AS puntaje_obtenido,
              COALESCE((SELECT sum(p.puntaje)::float8 FROM preguntas p WHERE p.id_evaluacion = e.id_evaluacion), 0) AS puntaje_maximo
         FROM asignaciones a
         JOIN usuarios u ON u.id_usuario = a.id_candidato
         JOIN evaluaciones e ON e.id_evaluacion = a.id_evaluacion
        WHERE a.id_estado = ANY($1::smallint[])
          AND a.fecha_inicio IS NOT NULL
          AND ($2::uuid IS NULL OR a.id_asignacion = $2)
          AND ($3::uuid IS NULL OR e.id_evaluacion = $3)
          AND ($4::uuid IS NULL OR a.id_candidato = $4)
        ORDER BY a.fecha_inicio DESC, a.id_asignacion`,
      [
        [EstadoAsignacion.EnCurso, EstadoAsignacion.Finalizada],
        filtro.idAsignacion ?? null,
        filtro.idAssessment ?? null,
        filtro.idCandidato ?? null,
      ],
    );
    return rows.map((f) => ({
      idAsignacion: f.id_asignacion,
      candidato: { id: f.id_usuario, nombre: f.nombre, correo: f.correo },
      assessment: { id: f.id_evaluacion, nombre: f.nombre_evaluacion },
      idEstado: f.id_estado,
      fechaInicio: f.fecha_inicio,
      fechaFin: f.fecha_fin,
      tiempoLimiteMin: f.tiempo_limite_min,
      puntajeObtenido: f.puntaje_obtenido,
      puntajeMaximo: f.puntaje_maximo,
      fechaAceptacionGrabacion: f.fecha_aceptacion_grabacion,
      urlGrabacion: f.url_grabacion,
    }));
  }
}
