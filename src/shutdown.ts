export interface ServidorCerrable {
  close(callback: (error?: Error) => void): unknown;
}

export interface PoolCerrable {
  end(): Promise<void>;
}

export interface ShutdownDependencies {
  servidor: ServidorCerrable;
  pool: PoolCerrable;
  /** Cancela el cierre automático periódico antes de cerrar el servidor. */
  detenerCierreAutomatico?: () => void;
}

/** Deja de aceptar conexiones y cierra el pool; el pool se cierra aunque el servidor falle. */
export async function shutdownGracefully({ servidor, pool, detenerCierreAutomatico }: ShutdownDependencies): Promise<void> {
  detenerCierreAutomatico?.();
  try {
    await new Promise<void>((resolver, rechazar) => {
      servidor.close((error) => (error === undefined ? resolver() : rechazar(error)));
    });
  } finally {
    await pool.end();
  }
}
