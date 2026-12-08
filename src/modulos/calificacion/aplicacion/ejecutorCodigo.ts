import type { IdLenguaje } from '../dominio/catalogos.js';

export interface CasoPrueba {
  entrada: string;
  salidaEsperada: string;
}

export type ResultadoEjecucion =
  | { tipo: 'ejecutado'; salidaObtenida: string }
  | { tipo: 'errorCompilacion'; mensaje: string };

export interface EjecutorCodigo {
  ejecutar(codigo: string, lenguaje: IdLenguaje, casoPrueba: CasoPrueba): Promise<ResultadoEjecucion>;
}
