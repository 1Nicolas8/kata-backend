import type pg from 'pg';
import type {
  AsignacionCandidato,
  CasoPreguntaAsignada,
  PreguntaAsignada,
  PresentacionRepository,
} from '../application/ports.js';
import { inTransaction } from '../../administration/infrastructure/transaction.js';
import { EstadoAsignacion } from '../domain/estadoAsignacion.js';

interface FilaAsignacion {
  id_asignacion: string;
  id_estado: number;
  fecha_inicio: Date | null;
  fecha_fin: Date | null;
  nombre: string;
  descripcion: string;
  tiempo_limite_min: number;
  cantidad_preguntas: number;
  activo: boolean;
  fecha_aceptacion_grabacion: Date | null;
}

const COLUMNAS_ASIGNACION = `a.id_asignacion, a.id_estado, a.fecha_inicio, a.fecha_fin, e.nombre, e.descripcion,
       e.tiempo_limite_min, e.cantidad_preguntas, e.activo, a.fecha_aceptacion_grabacion`;

function aAsignacion(fila: FilaAsignacion): AsignacionCandidato {
  return {
    id: fila.id_asignacion,
    idEstado: fila.id_estado,
    fechaInicio: fila.fecha_inicio,
    fechaFin: fila.fecha_fin,
    nombre: fila.nombre,
    descripcion: fila.descripcion,
    tiempoLimiteMin: fila.tiempo_limite_min,
    cantidadPreguntas: fila.cantidad_preguntas,
    assessmentActivo: fila.activo,
    grabacionAceptada: fila.fecha_aceptacion_grabacion !== null,
  };
}

export class PostgresPresentacionRepository implements PresentacionRepository {
  constructor(private readonly pool: pg.Pool) {}

  async listarAsignaciones(idCandidato: string): Promise<AsignacionCandidato[]> {
    const { rows } = await this.pool.query<FilaAsignacion>(
      `SELECT ${COLUMNAS_ASIGNACION}
         FROM asignaciones a JOIN evaluaciones e ON e.id_evaluacion = a.id_evaluacion
        WHERE a.id_candidato = $1
        ORDER BY a.fecha_asignacion, a.id_asignacion`,
      [idCandidato],
    );
    return rows.map(aAsignacion);
  }

  async buscarAsignacion(idAsignacion: string, idCandidato: string): Promise<AsignacionCandidato | null> {
    const { rows } = await this.pool.query<FilaAsignacion>(
      `SELECT ${COLUMNAS_ASIGNACION}
         FROM asignaciones a JOIN evaluaciones e ON e.id_evaluacion = a.id_evaluacion
        WHERE a.id_asignacion = $1 AND a.id_candidato = $2`,
      [idAsignacion, idCandidato],
    );
    return rows[0] === undefined ? null : aAsignacion(rows[0]);
  }

  async listarPreguntas(idAsignacion: string, idCandidato: string): Promise<PreguntaAsignada[]> {
    const { rows } = await this.pool.query<{
      id_pregunta: string;
      orden: number;
      titulo: string;
      descripcion: string;
      puntaje: number;
      respondida: boolean;
      puntaje_obtenido: string;
      lenguajes: Array<{ id: number; plantillaCodigo: string | null }>;
      casos: Array<{ entrada: string; salidaEsperada: string; esOculto: boolean }>;
    }>(
      `SELECT p.id_pregunta, p.orden, p.titulo, p.descripcion, p.puntaje,
              u.id_envio IS NOT NULL AS respondida,
              COALESCE(u.puntaje_obtenido, 0) AS puntaje_obtenido,
              COALESCE((SELECT json_agg(json_build_object('id', l.id_lenguaje, 'plantillaCodigo', l.plantilla_codigo)
                                          ORDER BY l.id_lenguaje)
                          FROM pregunta_lenguajes l WHERE l.id_pregunta = p.id_pregunta), '[]'::json) AS lenguajes,
              COALESCE((SELECT json_agg(json_build_object('entrada', c.entrada, 'salidaEsperada', c.salida_esperada,
                                                           'esOculto', c.es_oculto) ORDER BY c.orden)
                          FROM casos_prueba c WHERE c.id_pregunta = p.id_pregunta AND NOT c.es_oculto), '[]'::json) AS casos
         FROM asignaciones a
         JOIN preguntas p ON p.id_evaluacion = a.id_evaluacion
         LEFT JOIN LATERAL (
              SELECT v.id_envio, v.puntaje_obtenido FROM envios v
               WHERE v.id_asignacion = a.id_asignacion AND v.id_pregunta = p.id_pregunta
               ORDER BY v.fecha_envio DESC, v.id_envio DESC LIMIT 1) u ON true
        WHERE a.id_asignacion = $1 AND a.id_candidato = $2
        ORDER BY p.orden`,
      [idAsignacion, idCandidato],
    );
    return rows.map((f) => ({
      id: f.id_pregunta,
      orden: f.orden,
      titulo: f.titulo,
      descripcion: f.descripcion,
      puntaje: f.puntaje,
      respondida: f.respondida,
      puntajeObtenido: Number(f.puntaje_obtenido),
      lenguajes: f.lenguajes,
      casos: f.casos as CasoPreguntaAsignada[],
    }));
  }

  iniciar(idAsignacion: string, idCandidato: string, ahora: Date): Promise<void> {
    return inTransaction(this.pool, async (cliente) => {
      // El bloqueo de fila serializa los inicios simultáneos: solo el primero ve la asignación Pendiente.
      const { rows } = await cliente.query<{ id_estado: number }>(
        'SELECT id_estado FROM asignaciones WHERE id_asignacion = $1 AND id_candidato = $2 FOR UPDATE',
        [idAsignacion, idCandidato],
      );
      if (rows[0]?.id_estado !== EstadoAsignacion.Pendiente) return;
      // La aceptación del aviso de grabación se registra con la misma hora y en la misma transacción que el inicio.
      await cliente.query(
        'UPDATE asignaciones SET id_estado = $3, fecha_inicio = $4, fecha_aceptacion_grabacion = $4 WHERE id_asignacion = $1 AND id_candidato = $2',
        [
          idAsignacion,
          idCandidato,
          EstadoAsignacion.EnCurso,
          ahora,
        ],
      );
    });
  }

  async guardarUrlGrabacion(idAsignacion: string, idCandidato: string, url: string): Promise<void> {
    await this.pool.query(
      `UPDATE asignaciones SET url_grabacion = $3
        WHERE id_asignacion = $1 AND id_candidato = $2 AND id_estado = $4 AND fecha_aceptacion_grabacion IS NOT NULL`,
      [idAsignacion, idCandidato, url, EstadoAsignacion.EnCurso],
    );
  }

  async finalizar(idAsignacion: string, idCandidato: string, fechaFin: Date): Promise<void> {
    await this.pool.query(
      `UPDATE asignaciones SET id_estado = $3, fecha_fin = $4
        WHERE id_asignacion = $1 AND id_candidato = $2 AND id_estado = $5`,
      [idAsignacion, idCandidato, EstadoAsignacion.Finalizada, fechaFin, EstadoAsignacion.EnCurso],
    );
  }
}
