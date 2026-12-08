import { EstadoEnvio, type IdEstadoEnvio, IdLenguaje } from '../dominio/catalogos.js';
import type { CasoPrueba, EjecutorCodigo } from './ejecutorCodigo.js';

export interface SolicitudEnvio {
  codigo: string;
  lenguaje: IdLenguaje;
  casosPrueba: CasoPrueba[];
  puntajePregunta: number;
}

export interface ResultadoEnvio {
  estadoEnvio: IdEstadoEnvio;
  porcentajeCasosExitosos: number;
  puntaje: number;
  mensajeError?: string;
}

export async function calificarEnvio(
  solicitud: SolicitudEnvio,
  ejecutor: EjecutorCodigo,
): Promise<ResultadoEnvio> {
  const resultado = await ejecutor.ejecutar({
    codigo: solicitud.codigo,
    lenguaje: solicitud.lenguaje,
    casos: solicitud.casosPrueba,
  });
  if (resultado.tipo === 'errorCompilacion') {
    return {
      estadoEnvio: EstadoEnvio.ErrorCompilacion,
      porcentajeCasosExitosos: 0,
      puntaje: 0,
      mensajeError: resultado.mensaje,
    };
  }
  throw new Error('No implementado');
}
