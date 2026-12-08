import type { IdEstadoEnvio, IdLenguaje } from '../dominio/catalogos.js';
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
  throw new Error('No implementado');
}
