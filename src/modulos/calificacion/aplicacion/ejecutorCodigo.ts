import type { IdLenguaje } from '../dominio/catalogos.js';

export interface CasoPrueba {
  entrada: string;
  salidaEsperada: string;
}

export type TerminacionCaso = 'normal' | 'errorEjecucion' | 'tiempoExcedido' | 'memoriaExcedida';

export interface ResultadoCaso {
  salidaObtenida: string;
  error?: string;
  tiempoMs: number;
  terminacion: TerminacionCaso;
}

export interface EnvioEjecutable {
  codigo: string;
  lenguaje: IdLenguaje;
  casos: CasoPrueba[];
}

export type ResultadoEjecucion =
  | { tipo: 'ejecutado'; casos: ResultadoCaso[] }
  | { tipo: 'errorCompilacion'; mensaje: string };

export interface EjecutorCodigo {
  ejecutar(envio: EnvioEjecutable): Promise<ResultadoEjecucion>;
}
