import { IdentificadorInvalido } from '../../administration/domain/errors.js';
import { esUuid } from '../../administration/domain/identifier.js';
import { EstadoAsignacion } from '../domain/estadoAsignacion.js';
import { AsignacionNoEncontrada, AssessmentNoIniciado, ConfirmacionRequerida } from '../domain/errors.js';
import { fechaLimite } from '../domain/tiempo.js';
import type { PresentacionDependencies, SolicitudAsignacionPropia } from './detalleAssessment.js';
import type { AsignacionCandidato } from './ports.js';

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
  dependencies: PresentacionDependencies,
): Promise<ResultadoFinalizacion> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  const { presentacionRepository, clock } = dependencies;
  const { idAsignacion, idCandidato } = solicitud;
  const asignacion = await presentacionRepository.buscarAsignacion(idAsignacion, idCandidato);
  if (asignacion === null) throw new AsignacionNoEncontrada();
  if (asignacion.idEstado === EstadoAsignacion.Pendiente || asignacion.fechaInicio === null) throw new AssessmentNoIniciado();

  const preguntas = await presentacionRepository.listarPreguntas(idAsignacion, idCandidato);
  const preguntasSinResponder = preguntas.filter((p) => !p.respondida).length;
  let final: AsignacionCandidato = asignacion;
  if (asignacion.idEstado === EstadoAsignacion.EnCurso) {
    if (preguntasSinResponder > 0 && solicitud.confirmar !== true) throw new ConfirmacionRequerida(preguntasSinResponder);
    const limite = fechaLimite(asignacion.fechaInicio, asignacion.tiempoLimiteMin);
    const ahora = clock();
    // El repositorio solo finaliza si sigue En curso; releer da la fecha fin real aunque otra solicitud se haya adelantado.
    await presentacionRepository.finalizar(idAsignacion, idCandidato, ahora < limite ? ahora : limite);
    final = (await presentacionRepository.buscarAsignacion(idAsignacion, idCandidato)) ?? asignacion;
  }
  return {
    estado: 'Finalizada',
    fechaFin: (final.fechaFin ?? fechaLimite(asignacion.fechaInicio, asignacion.tiempoLimiteMin)).toISOString(),
    preguntasSinResponder,
    puntajeAcumulado: preguntas.reduce((suma, p) => suma + p.puntajeObtenido, 0),
  };
}
