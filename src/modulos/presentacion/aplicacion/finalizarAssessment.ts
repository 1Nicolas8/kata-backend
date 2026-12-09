import { IdentificadorInvalido } from '../../administracion/dominio/errores.js';
import { esUuid } from '../../administracion/dominio/identificador.js';
import { EstadoAsignacion } from '../dominio/estadoAsignacion.js';
import { AsignacionNoEncontrada, AssessmentNoIniciado, ConfirmacionRequerida } from '../dominio/errores.js';
import { fechaLimite } from '../dominio/tiempo.js';
import type { DependenciasPresentacion, SolicitudAsignacionPropia } from './detalleAssessment.js';
import type { AsignacionCandidato } from './puertos.js';

export interface SolicitudFinalizacion extends SolicitudAsignacionPropia {
  confirmar: boolean | undefined;
}

export interface ResultadoFinalizacion {
  estado: 'Finalizada';
  fechaFin: string;
  preguntasSinResponder: number;
  puntajeAcumulado: number;
}

/**
 * Finaliza el assessment del candidato. Si quedan preguntas sin responder exige confirmación; las no respondidas
 * aportan puntaje cero. Es idempotente: finalizar un assessment ya finalizado devuelve su fecha fin original.
 */
export async function finalizarAssessment(
  solicitud: SolicitudFinalizacion,
  dependencias: DependenciasPresentacion,
): Promise<ResultadoFinalizacion> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  const { repositorioPresentacion, reloj } = dependencias;
  const { idAsignacion, idCandidato } = solicitud;
  const asignacion = await repositorioPresentacion.buscarAsignacion(idAsignacion, idCandidato);
  if (asignacion === null) throw new AsignacionNoEncontrada();
  if (asignacion.idEstado === EstadoAsignacion.Pendiente || asignacion.fechaInicio === null) throw new AssessmentNoIniciado();

  const preguntas = await repositorioPresentacion.listarPreguntas(idAsignacion, idCandidato);
  const preguntasSinResponder = preguntas.filter((p) => !p.respondida).length;
  let final: AsignacionCandidato = asignacion;
  if (asignacion.idEstado === EstadoAsignacion.EnCurso) {
    if (preguntasSinResponder > 0 && solicitud.confirmar !== true) throw new ConfirmacionRequerida(preguntasSinResponder);
    const limite = fechaLimite(asignacion.fechaInicio, asignacion.tiempoLimiteMin);
    const ahora = reloj();
    // El repositorio solo finaliza si sigue En curso; releer da la fecha fin real aunque otra solicitud se haya adelantado.
    await repositorioPresentacion.finalizar(idAsignacion, idCandidato, ahora < limite ? ahora : limite);
    final = (await repositorioPresentacion.buscarAsignacion(idAsignacion, idCandidato)) ?? asignacion;
  }
  return {
    estado: 'Finalizada',
    fechaFin: (final.fechaFin ?? fechaLimite(asignacion.fechaInicio, asignacion.tiempoLimiteMin)).toISOString(),
    preguntasSinResponder,
    puntajeAcumulado: preguntas.reduce((suma, p) => suma + p.puntajeObtenido, 0),
  };
}
