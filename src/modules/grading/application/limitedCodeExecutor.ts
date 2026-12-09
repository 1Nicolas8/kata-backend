import type { CodeExecutor, EnvioEjecutable, ResultadoEjecucion } from './codeExecutor.js';

/** Limita las ejecuciones simultáneas del entorno aislado: el resto espera en cola, en orden de llegada. */
export class LimitedCodeExecutor implements CodeExecutor {
  private activas = 0;
  private readonly espera: Array<() => void> = [];

  constructor(
    private readonly executor: CodeExecutor,
    private readonly maximoSimultaneas = 2,
  ) {
    if (!Number.isInteger(maximoSimultaneas) || maximoSimultaneas < 1) {
      throw new Error('El máximo de ejecuciones simultáneas debe ser un entero positivo.');
    }
  }

  async ejecutar(envio: EnvioEjecutable): Promise<ResultadoEjecucion> {
    await this.adquirir();
    try {
      return await this.executor.ejecutar(envio);
    } finally {
      this.liberar();
    }
  }

  private adquirir(): Promise<void> {
    if (this.activas < this.maximoSimultaneas) {
      this.activas += 1;
      return Promise.resolve();
    }
    return new Promise<void>((resolver) => this.espera.push(resolver));
  }

  private liberar(): void {
    const siguiente = this.espera.shift();
    // El cupo pasa directamente al siguiente en la cola: el conteo de activas no baja.
    if (siguiente === undefined) this.activas -= 1;
    else siguiente();
  }
}
