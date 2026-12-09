import { EstadoAsignacion, nombreEstado, type NombreEstadoAsignacion } from '../domain/estadoAsignacion.js';
import { calcularTiempoRestanteSegundos } from '../domain/tiempo.js';
import type { Clock, PresentacionRepository } from './ports.js';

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
  dependencies: { presentacionRepository: PresentacionRepository; clock: Clock },
): Promise<ListadoAsignaciones> {
  const ahora = dependencies.clock();
  const todas = await dependencies.presentacionRepository.listarAsignaciones(solicitud.idCandidato);
  // Un assessment desactivado que el candidato aún no inició no se le muestra.
  const filas = todas.filter((fila) => fila.assessmentActivo || fila.idEstado !== EstadoAsignacion.Pendiente);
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
