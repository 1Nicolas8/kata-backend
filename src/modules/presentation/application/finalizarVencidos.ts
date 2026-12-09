import type { Clock, CierreAutomaticoRepository } from './ports.js';

export interface CierreAutomaticoDependencies {
  cierreAutomaticoRepository: CierreAutomaticoRepository;
  clock: Clock;
}

/** Cierra los assessments En curso cuyo tiempo venció y devuelve cuántos cerró. */
export function finalizarVencidos({ cierreAutomaticoRepository, clock }: CierreAutomaticoDependencies): Promise<number> {
  return cierreAutomaticoRepository.finalizarVencidos(clock());
}
