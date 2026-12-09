import { nombreLenguaje } from '../../calificacion/dominio/catalogos.js';
import { IdentificadorInvalido } from '../../administracion/dominio/errores.js';
import { esUuid } from '../../administracion/dominio/identificador.js';
import { EstadoAsignacion, nombreEstado, type NombreEstadoAsignacion } from '../dominio/estadoAsignacion.js';
import { AsignacionNoEncontrada, AssessmentFinalizado, AssessmentNoIniciado } from '../dominio/errores.js';
import { calcularTiempoRestanteSegundos, fechaLimite } from '../dominio/tiempo.js';
import type { AsignacionCandidato, Reloj, RepositorioPresentacion } from './puertos.js';

export interface DetalleAssessment {
  id: string;
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  estado: NombreEstadoAsignacion;
  fechaInicio: string;
  tiempoRestanteSegundos: number;
  puntajeAcumulado: number;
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

export interface DependenciasPresentacion {
  repositorioPresentacion: RepositorioPresentacion;
  reloj: Reloj;
}

/**
 * Busca la asignación del candidato y deja el assessment En curso y vigente; si el tiempo se agotó lo finaliza
 * con fecha fin igual al límite. Devuelve la asignación y el tiempo restante en segundos.
 */
export async function cargarAsignacionVigente(
  solicitud: SolicitudAsignacionPropia,
  dependencias: DependenciasPresentacion,
): Promise<{ asignacion: AsignacionCandidato; fechaInicio: Date; tiempoRestanteSegundos: number }> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  const { repositorioPresentacion, reloj } = dependencias;
  const asignacion = await repositorioPresentacion.buscarAsignacion(solicitud.idAsignacion, solicitud.idCandidato);
  if (asignacion === null) throw new AsignacionNoEncontrada();
  if (asignacion.idEstado === EstadoAsignacion.Finalizada) throw new AssessmentFinalizado();
  if (asignacion.idEstado === EstadoAsignacion.Pendiente || asignacion.fechaInicio === null) throw new AssessmentNoIniciado();
  const tiempoRestanteSegundos = calcularTiempoRestanteSegundos(asignacion.fechaInicio, asignacion.tiempoLimiteMin, reloj());
  return { asignacion, fechaInicio: asignacion.fechaInicio, tiempoRestanteSegundos };
}

export async function finalizarPorTiempo(
  asignacion: AsignacionCandidato,
  fechaInicio: Date,
  idCandidato: string,
  repositorioPresentacion: RepositorioPresentacion,
): Promise<void> {
  await repositorioPresentacion.finalizar(asignacion.id, idCandidato, fechaLimite(fechaInicio, asignacion.tiempoLimiteMin));
}

async function armarDetalle(
  solicitud: SolicitudAsignacionPropia,
  dependencias: DependenciasPresentacion,
): Promise<DetalleAssessment> {
  const { asignacion, fechaInicio, tiempoRestanteSegundos } = await cargarAsignacionVigente(solicitud, dependencias);
  const { repositorioPresentacion } = dependencias;
  if (tiempoRestanteSegundos === 0) {
    await finalizarPorTiempo(asignacion, fechaInicio, solicitud.idCandidato, repositorioPresentacion);
    throw new AssessmentFinalizado();
  }
  const preguntas = await repositorioPresentacion.listarPreguntas(asignacion.id, solicitud.idCandidato);
  return {
    id: asignacion.id,
    nombre: asignacion.nombre,
    descripcion: asignacion.descripcion,
    tiempoLimiteMin: asignacion.tiempoLimiteMin,
    estado: nombreEstado(asignacion.idEstado),
    fechaInicio: fechaInicio.toISOString(),
    tiempoRestanteSegundos,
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
  dependencias: DependenciasPresentacion,
): Promise<DetalleAssessment> {
  return armarDetalle(solicitud, dependencias);
}

export async function iniciarAssessment(
  solicitud: SolicitudAsignacionPropia,
  dependencias: DependenciasPresentacion,
): Promise<DetalleAssessment> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  const { repositorioPresentacion, reloj } = dependencias;
  const asignacion = await repositorioPresentacion.buscarAsignacion(solicitud.idAsignacion, solicitud.idCandidato);
  if (asignacion === null) throw new AsignacionNoEncontrada();
  // El repositorio solo inicia si sigue Pendiente: iniciar de nuevo no reinicia la hora de inicio.
  if (asignacion.idEstado === EstadoAsignacion.Pendiente) {
    await repositorioPresentacion.iniciar(solicitud.idAsignacion, solicitud.idCandidato, reloj());
  }
  return armarDetalle(solicitud, dependencias);
}
