import { IdentificadorInvalido } from '../../administracion/dominio/errores.js';
import { esUuid } from '../../administracion/dominio/identificador.js';
import { AsignacionNoEncontrada, AssessmentNoFinalizado } from '../dominio/errores.js';
import { EstadoAsignacion } from '../dominio/estadoAsignacion.js';
import { calcularTiempoRestanteSegundos, fechaLimite } from '../dominio/tiempo.js';
import type { Reloj, RepositorioPresentacion, RepositorioResultados } from './puertos.js';
import { finalizarPorTiempo, type SolicitudAsignacionPropia } from './detalleAssessment.js';

export interface DetalleResultadoPregunta {
  id: string;
  orden: number;
  titulo: string;
  estado: 'Sin responder' | 'Respondida';
  correcta: boolean;
  casosExitosos: number;
  casosTotales: number;
  porcentajeCasosExitosos: number;
  puntaje: number;
  puntajeObtenido: number;
}

export interface ResultadosAssessment {
  id: string;
  nombre: string;
  estado: 'Finalizada';
  fechaInicio: string;
  fechaFin: string;
  tiempoConsumidoSegundos: number;
  puntajeObtenido: number;
  puntajeMaximo: number;
  preguntasCorrectas: number;
  preguntasIncorrectas: number;
  preguntas: DetalleResultadoPregunta[];
}

export interface DependenciasResultados {
  repositorioPresentacion: RepositorioPresentacion;
  repositorioResultados: RepositorioResultados;
  reloj: Reloj;
}

const redondear = (valor: number): number => Math.round(valor * 100) / 100;

/**
 * Resultados del assessment finalizado del candidato. Cada pregunta se evalúa con su último envío (RN-003, RN-005);
 * las no respondidas cuentan con puntaje cero y como incorrectas. Solo expone conteos de casos, nunca su contenido.
 */
export async function obtenerResultados(
  solicitud: SolicitudAsignacionPropia,
  dependencias: DependenciasResultados,
): Promise<ResultadosAssessment> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  const { repositorioPresentacion, repositorioResultados, reloj } = dependencias;
  let asignacion = await repositorioPresentacion.buscarAsignacion(solicitud.idAsignacion, solicitud.idCandidato);
  if (asignacion === null) throw new AsignacionNoEncontrada();
  // Finalización perezosa: si venció y el cierre automático aún no la procesó, se finaliza con fecha fin igual al límite.
  if (
    asignacion.idEstado === EstadoAsignacion.EnCurso &&
    asignacion.fechaInicio !== null &&
    calcularTiempoRestanteSegundos(asignacion.fechaInicio, asignacion.tiempoLimiteMin, reloj()) === 0
  ) {
    await finalizarPorTiempo(asignacion, asignacion.fechaInicio, solicitud.idCandidato, repositorioPresentacion);
    asignacion = {
      ...asignacion,
      idEstado: EstadoAsignacion.Finalizada,
      fechaFin: fechaLimite(asignacion.fechaInicio, asignacion.tiempoLimiteMin),
    };
  }
  if (asignacion.idEstado !== EstadoAsignacion.Finalizada || asignacion.fechaInicio === null) throw new AssessmentNoFinalizado();

  const filas = await repositorioResultados.listarResultadosPreguntas(solicitud.idAsignacion, solicitud.idCandidato);
  const preguntas: DetalleResultadoPregunta[] = [...filas]
    .sort((a, b) => a.orden - b.orden)
    .map((f) => ({
      id: f.id,
      orden: f.orden,
      titulo: f.titulo,
      estado: f.respondida ? 'Respondida' : 'Sin responder',
      correcta: f.respondida && f.casosTotales > 0 && f.casosExitosos === f.casosTotales,
      casosExitosos: f.casosExitosos,
      casosTotales: f.casosTotales,
      porcentajeCasosExitosos: f.casosTotales === 0 ? 0 : redondear((f.casosExitosos / f.casosTotales) * 100),
      puntaje: f.puntaje,
      puntajeObtenido: f.puntajeObtenido,
    }));
  const fechaFin = asignacion.fechaFin ?? fechaLimite(asignacion.fechaInicio, asignacion.tiempoLimiteMin);
  const correctas = preguntas.filter((p) => p.correcta).length;
  return {
    id: asignacion.id,
    nombre: asignacion.nombre,
    estado: 'Finalizada',
    fechaInicio: asignacion.fechaInicio.toISOString(),
    fechaFin: fechaFin.toISOString(),
    tiempoConsumidoSegundos: Math.max(0, Math.round((fechaFin.getTime() - asignacion.fechaInicio.getTime()) / 1000)),
    puntajeObtenido: redondear(preguntas.reduce((suma, p) => suma + p.puntajeObtenido, 0)),
    puntajeMaximo: preguntas.reduce((suma, p) => suma + p.puntaje, 0),
    preguntasCorrectas: correctas,
    preguntasIncorrectas: preguntas.length - correctas,
    preguntas,
  };
}
