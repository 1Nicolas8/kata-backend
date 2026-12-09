import { EstadoAsignacion, nombreEstado, type NombreEstadoAsignacion } from '../dominio/estadoAsignacion.js';
import { calcularTiempoRestanteSegundos } from '../dominio/tiempo.js';
import type { Reloj, RepositorioPresentacion } from './puertos.js';

export interface ResumenAsignacion {
  id: string;
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  cantidadPreguntas: number;
  estado: NombreEstadoAsignacion;
}

export interface ListadoAsignaciones {
  asignaciones: ResumenAsignacion[];
  mensaje?: string;
}

export async function listarAsignaciones(
  solicitud: { idCandidato: string },
  dependencias: { repositorioPresentacion: RepositorioPresentacion; reloj: Reloj },
): Promise<ListadoAsignaciones> {
  const ahora = dependencias.reloj();
  const filas = await dependencias.repositorioPresentacion.listarAsignaciones(solicitud.idCandidato);
  if (filas.length === 0) return { asignaciones: [], mensaje: 'No tienes evaluaciones asignadas.' };
  return {
    asignaciones: filas.map((fila) => {
      const vencida =
        fila.idEstado === EstadoAsignacion.EnCurso &&
        fila.fechaInicio !== null &&
        calcularTiempoRestanteSegundos(fila.fechaInicio, fila.tiempoLimiteMin, ahora) === 0;
      return {
        id: fila.id,
        nombre: fila.nombre,
        descripcion: fila.descripcion,
        tiempoLimiteMin: fila.tiempoLimiteMin,
        cantidadPreguntas: fila.cantidadPreguntas,
        estado: vencida ? 'Finalizada' : nombreEstado(fila.idEstado),
      };
    }),
  };
}
