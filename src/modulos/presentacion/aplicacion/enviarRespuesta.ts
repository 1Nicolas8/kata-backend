import { calificarEnvio } from '../../calificacion/aplicacion/calificarEnvio.js';
import { EstadoEnvio, nombresEstadoEnvio } from '../../calificacion/dominio/catalogos.js';
import { type CasoVisibleCandidato, type DependenciasCodigo, type SolicitudCodigo, validarAccionDeCodigo } from './ejecutarCodigo.js';
import { calcularTiempoRestanteSegundos } from '../dominio/tiempo.js';
import { PreguntaSinCasos } from '../dominio/errores.js';
import type { ResultadoCasoARegistrar } from './puertos.js';

export interface ResultadoEnvioCandidato {
  idEnvio: string;
  estado: string;
  mensajeError?: string;
  porcentajeCasosExitosos: number;
  puntaje: number;
  preguntaCorrecta: boolean;
  casosEjecutados: number;
  casosExitosos: number;
  casosFallidos: number;
  casosVisibles: CasoVisibleCandidato[];
  casosOcultos: { total: number; exitosos: number };
  puntajeAcumulado: number;
  tiempoRestanteSegundos: number;
}

/** Califica contra todos los casos, registra el envío (siempre uno nuevo, RN-003/RN-011) y informa lo que el candidato puede ver. */
export async function enviarRespuesta(
  solicitud: SolicitudCodigo,
  dependencias: DependenciasCodigo,
): Promise<ResultadoEnvioCandidato> {
  const { pregunta, idLenguaje, codigo, fechaInicio, tiempoLimiteMin } = await validarAccionDeCodigo(solicitud, dependencias);
  if (pregunta.casos.length === 0) throw new PreguntaSinCasos();
  const resultado = await calificarEnvio(
    { codigo, lenguaje: idLenguaje, casosPrueba: [...pregunta.casos], puntajePregunta: pregunta.puntaje },
    dependencias.ejecutor,
  );
  const compilo = resultado.estadoEnvio !== EstadoEnvio.ErrorCompilacion;
  const resultados: ResultadoCasoARegistrar[] = compilo
    ? resultado.resultadosCasos.map((r, i) => ({
        idCaso: pregunta.casos[i]!.id,
        exitoso: r.exitoso,
        salidaObtenida: r.salidaObtenida,
        error: r.error ?? null,
        tiempoMs: r.tiempoMs,
      }))
    : [];
  const idEnvio = await dependencias.repositorioEnvios.registrarEnvio({
    idAsignacion: solicitud.idAsignacion,
    idPregunta: pregunta.id,
    idLenguaje,
    idEstado: resultado.estadoEnvio,
    codigoFuente: codigo,
    salidaCompilacion: resultado.mensajeError ?? null,
    casosExitosos: resultado.casosExitosos,
    casosTotales: pregunta.casos.length,
    puntajeObtenido: resultado.puntaje,
    resultados,
  });
  const preguntas = await dependencias.repositorioPresentacion.listarPreguntas(solicitud.idAsignacion, solicitud.idCandidato);
  return {
    idEnvio,
    estado: nombresEstadoEnvio[resultado.estadoEnvio],
    ...(resultado.mensajeError === undefined ? {} : { mensajeError: resultado.mensajeError }),
    porcentajeCasosExitosos: resultado.porcentajeCasosExitosos,
    puntaje: resultado.puntaje,
    preguntaCorrecta: resultado.preguntaCorrecta,
    casosEjecutados: resultado.casosEjecutados,
    casosExitosos: resultado.casosExitosos,
    casosFallidos: resultado.casosFallidos,
    casosVisibles: resultado.casosVisibles,
    casosOcultos: resultado.casosOcultos,
    puntajeAcumulado: preguntas.reduce((suma, p) => suma + p.puntajeObtenido, 0),
    tiempoRestanteSegundos: calcularTiempoRestanteSegundos(fechaInicio, tiempoLimiteMin, dependencias.reloj()),
  };
}
