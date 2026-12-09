import type pg from 'pg';
import type {
  AssessmentDetalleBase,
  AssessmentListado,
  CandidatoListado,
  PreguntaDetalle,
  RepositorioConsultasAdministrador,
} from '../aplicacion/puertos.js';
import { calcularFaltantes } from '../dominio/completitudAssessment.js';
import { Rol } from '../../autenticacion/dominio/roles.js';

export class RepositorioConsultasPostgres implements RepositorioConsultasAdministrador {
  constructor(private readonly pool: pg.Pool) {}

  async listarCandidatos(): Promise<CandidatoListado[]> {
    const { rows } = await this.pool.query<{
      id_usuario: string;
      nombre: string;
      correo: string;
      activo: boolean;
      fecha_creacion: Date;
    }>(
      `SELECT id_usuario, nombre, correo, activo, fecha_creacion
         FROM usuarios
        WHERE id_rol = $1
        ORDER BY fecha_creacion DESC, id_usuario`,
      [Rol.Candidato],
    );
    return rows.map((f) => ({
      id: f.id_usuario,
      nombre: f.nombre,
      correo: f.correo,
      activo: f.activo,
      fechaCreacion: f.fecha_creacion.toISOString(),
    }));
  }

  async listarAssessments(): Promise<AssessmentListado[]> {
    const { rows } = await this.pool.query<{
      id_evaluacion: string;
      nombre: string;
      descripcion: string;
      tiempo_limite_min: number;
      cantidad_preguntas: number;
      preguntas: Array<{ orden: number; visibles: number; ocultos: number }>;
      activo: boolean;
    }>(
      `SELECT e.id_evaluacion, e.nombre, e.descripcion, e.tiempo_limite_min, e.cantidad_preguntas, e.activo,
              COALESCE((SELECT json_agg(json_build_object('orden', p.orden,
                                                          'visibles', (SELECT count(*)::int FROM casos_prueba c WHERE c.id_pregunta = p.id_pregunta AND NOT c.es_oculto),
                                                          'ocultos', (SELECT count(*)::int FROM casos_prueba c WHERE c.id_pregunta = p.id_pregunta AND c.es_oculto))
                                        ORDER BY p.orden)
                          FROM preguntas p WHERE p.id_evaluacion = e.id_evaluacion), '[]'::json) AS preguntas
         FROM evaluaciones e
        ORDER BY e.fecha_creacion DESC, e.id_evaluacion`,
    );
    return rows.map((f) => ({
      id: f.id_evaluacion,
      nombre: f.nombre,
      descripcion: f.descripcion,
      tiempoLimiteMin: f.tiempo_limite_min,
      cantidadPreguntas: f.cantidad_preguntas,
      preguntasRegistradas: f.preguntas.length,
      completo:
        calcularFaltantes(
          f.cantidad_preguntas,
          f.preguntas.map((q) => ({ orden: q.orden, casosVisibles: q.visibles, casosOcultos: q.ocultos })),
        ).length === 0,
      activo: f.activo,
    }));
  }

  async obtenerAssessment(idAssessment: string): Promise<AssessmentDetalleBase | null> {
    const [assessment, preguntas, asignados] = await Promise.all([
      this.pool.query<{
        id_evaluacion: string;
        nombre: string;
        descripcion: string;
        tiempo_limite_min: number;
        cantidad_preguntas: number;
        activo: boolean;
      }>(
        `SELECT id_evaluacion, nombre, descripcion, tiempo_limite_min, cantidad_preguntas, activo
           FROM evaluaciones WHERE id_evaluacion = $1`,
        [idAssessment],
      ),
      this.pool.query<{
        id_pregunta: string;
        orden: number;
        titulo: string;
        descripcion: string;
        puntaje: number;
        lenguajes: PreguntaDetalle['lenguajes'];
        casos: PreguntaDetalle['casos'];
      }>(
        `SELECT p.id_pregunta, p.orden, p.titulo, p.descripcion, p.puntaje,
                COALESCE((SELECT json_agg(json_build_object('id', l.id_lenguaje, 'plantillaCodigo', l.plantilla_codigo)
                                          ORDER BY l.id_lenguaje)
                            FROM pregunta_lenguajes l WHERE l.id_pregunta = p.id_pregunta), '[]'::json) AS lenguajes,
                COALESCE((SELECT json_agg(json_build_object('id', c.id_caso, 'orden', c.orden, 'entrada', c.entrada,
                                                            'salidaEsperada', c.salida_esperada, 'esOculto', c.es_oculto)
                                          ORDER BY c.orden)
                            FROM casos_prueba c WHERE c.id_pregunta = p.id_pregunta), '[]'::json) AS casos
           FROM preguntas p
          WHERE p.id_evaluacion = $1
          ORDER BY p.orden`,
        [idAssessment],
      ),
      this.pool.query<{ id_candidato: string }>(
        'SELECT id_candidato FROM asignaciones WHERE id_evaluacion = $1 ORDER BY fecha_asignacion, id_candidato',
        [idAssessment],
      ),
    ]);
    const fila = assessment.rows[0];
    if (fila === undefined) return null;
    return {
      id: fila.id_evaluacion,
      nombre: fila.nombre,
      descripcion: fila.descripcion,
      tiempoLimiteMin: fila.tiempo_limite_min,
      cantidadPreguntas: fila.cantidad_preguntas,
      activo: fila.activo,
      preguntas: preguntas.rows.map((p) => ({
        id: p.id_pregunta,
        orden: p.orden,
        titulo: p.titulo,
        descripcion: p.descripcion,
        puntaje: p.puntaje,
        lenguajes: p.lenguajes,
        casos: p.casos,
      })),
      asignados: asignados.rows.map((a) => a.id_candidato),
    };
  }
}
