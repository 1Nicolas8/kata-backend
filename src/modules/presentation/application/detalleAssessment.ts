import { nombreLenguaje } from '../../grading/domain/catalogs.js';
import { AssessmentInactivo, IdentificadorInvalido } from '../../administration/domain/errors.js';
import { esUuid } from '../../administration/domain/identifier.js';
import { EstadoAsignacion, nombreEstado, type NombreEstadoAsignacion } from '../domain/estadoAsignacion.js';
import { AsignacionNoEncontrada, AssessmentFinalizado, AssessmentNoIniciado, GrabacionNoAceptada } from '../domain/errors.js';
import { calcularTiempoRestanteSegundos, fechaLimite } from '../domain/tiempo.js';
import type { AsignacionCandidato, Clock, PresentacionRepository } from './ports.js';

export interface DetalleAssessment {
  id: string;
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  estado: NombreEstadoAsignacion;
  fechaInicio: string;
  tiempoRestanteSegundos: number;
  puntajeAcumulado: number;
  grabacionAceptada: boolean;
  preguntas: Array<{
    id: string;
    orden: number;
    titulo: string;
    descripcion: string;
    puntaje: number;
    estado: 'Sin responder' | 'Respondida';
    puntajeObtenido: number;
    lenguajes: Array<{ id: number; nombre: string; plantillaCodigo: string | null }>;
    casosVisibles: Array<{ entrada: string; salidaEsperada: string }>;
  }>;
}

export interface SolicitudAsignacionPropia {
  idAsignacion: string;
  idCandidato: string;
}

export interface PresentacionDependencies {
  presentacionRepository: PresentacionRepository;
  clock: Clock;
}

/**
 * Busca la asignación del candidato y deja el assessment En curso y vigente; si el tiempo se agotó lo finaliza
 * con fecha fin igual al límite. Devuelve la asignación y el tiempo restante en segundos.
 */
export async function cargarAsignacionVigente(
  solicitud: SolicitudAsignacionPropia,
  dependencies: PresentacionDependencies,
): Promise<{ asignacion: AsignacionCandidato; fechaInicio: Date; tiempoRestanteSegundos: number }> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  const { presentacionRepository, clock } = dependencies;
  const asignacion = await presentacionRepository.buscarAsignacion(solicitud.idAsignacion, solicitud.idCandidato);
  if (asignacion === null) throw new AsignacionNoEncontrada();
  if (asignacion.idEstado === EstadoAsignacion.Finalizada) throw new AssessmentFinalizado();
  if (asignacion.idEstado === EstadoAsignacion.Pendiente || asignacion.fechaInicio === null) throw new AssessmentNoIniciado();
  const tiempoRestanteSegundos = calcularTiempoRestanteSegundos(asignacion.fechaInicio, asignacion.tiempoLimiteMin, clock());
  return { asignacion, fechaInicio: asignacion.fechaInicio, tiempoRestanteSegundos };
}

export async function finalizarPorTiempo(
  asignacion: AsignacionCandidato,
  fechaInicio: Date,
  idCandidato: string,
  presentacionRepository: PresentacionRepository,
): Promise<void> {
  await presentacionRepository.finalizar(asignacion.id, idCandidato, fechaLimite(fechaInicio, asignacion.tiempoLimiteMin));
}

async function armarDetalle(
  solicitud: SolicitudAsignacionPropia,
  dependencies: PresentacionDependencies,
): Promise<DetalleAssessment> {
  const { asignacion, fechaInicio, tiempoRestanteSegundos } = await cargarAsignacionVigente(solicitud, dependencies);
  const { presentacionRepository } = dependencies;
  if (tiempoRestanteSegundos === 0) {
    await finalizarPorTiempo(asignacion, fechaInicio, solicitud.idCandidato, presentacionRepository);
    throw new AssessmentFinalizado();
  }
  const preguntas = await presentacionRepository.listarPreguntas(asignacion.id, solicitud.idCandidato);
  return {
    id: asignacion.id,
    nombre: asignacion.nombre,
    descripcion: asignacion.descripcion,
    tiempoLimiteMin: asignacion.tiempoLimiteMin,
    estado: nombreEstado(asignacion.idEstado),
    fechaInicio: fechaInicio.toISOString(),
    tiempoRestanteSegundos,
    grabacionAceptada: asignacion.grabacionAceptada,
    puntajeAcumulado: preguntas.reduce((suma, p) => suma + p.puntajeObtenido, 0),
    preguntas: preguntas.map((p) => ({
      id: p.id,
      orden: p.orden,
      titulo: p.titulo,
      descripcion: p.descripcion,
      puntaje: p.puntaje,
      estado: p.respondida ? 'Respondida' : 'Sin responder',
      puntajeObtenido: p.puntajeObtenido,
      lenguajes: p.lenguajes.map(({ id, plantillaCodigo }) => ({ id, nombre: nombreLenguaje(id), plantillaCodigo })),
      casosVisibles: p.casos.filter((c) => !c.esOculto).map((c) => ({ entrada: c.entrada, salidaEsperada: c.salidaEsperada })),
    })),
  };
}

export function obtenerDetalleAssessment(
  solicitud: SolicitudAsignacionPropia,
  dependencies: PresentacionDependencies,
): Promise<DetalleAssessment> {
  return armarDetalle(solicitud, dependencies);
}

export async function iniciarAssessment(
  solicitud: SolicitudAsignacionPropia & { aceptaGrabacion: boolean | undefined },
  dependencies: PresentacionDependencies,
): Promise<DetalleAssessment> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  if (solicitud.aceptaGrabacion !== true) throw new GrabacionNoAceptada();
  const { presentacionRepository, clock } = dependencies;
  const asignacion = await presentacionRepository.buscarAsignacion(solicitud.idAsignacion, solicitud.idCandidato);
  if (asignacion === null) throw new AsignacionNoEncontrada();
  // El repositorio solo inicia si sigue Pendiente: iniciar de nuevo no reinicia la hora de inicio.
  if (asignacion.idEstado === EstadoAsignacion.Pendiente) {
    if (!asignacion.assessmentActivo) throw new AssessmentInactivo();
    await presentacionRepository.iniciar(solicitud.idAsignacion, solicitud.idCandidato, clock());
  }
  return armarDetalle(solicitud, dependencies);
}
