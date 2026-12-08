import type { IdLenguaje } from '../dominio/catalogos.js';
import type {
  EjecutorCodigo,
  EnvioEjecutable,
  ResultadoEjecucion,
} from '../aplicacion/ejecutorCodigo.js';

export interface LimitesLenguaje {
  memoriaMb: number;
  procesos: number;
}

export interface OpcionesEjecutorDocker {
  tiempoMaximoPorCasoMs: number;
  limitesPorLenguaje: Record<IdLenguaje, LimitesLenguaje>;
}

export class EjecutorDocker implements EjecutorCodigo {
  constructor(private readonly opciones: OpcionesEjecutorDocker) {}

  async ejecutar(_envio: EnvioEjecutable): Promise<ResultadoEjecucion> {
    throw new Error('No implementado');
  }
}
