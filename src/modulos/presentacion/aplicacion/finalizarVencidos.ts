import type { Reloj, RepositorioCierreAutomatico } from './puertos.js';

export interface DependenciasCierreAutomatico {
  repositorioCierre: RepositorioCierreAutomatico;
  reloj: Reloj;
}

/** Cierra los assessments En curso cuyo tiempo venció y devuelve cuántos cerró. */
export function finalizarVencidos({ repositorioCierre, reloj }: DependenciasCierreAutomatico): Promise<number> {
  return repositorioCierre.finalizarVencidos(reloj());
}
