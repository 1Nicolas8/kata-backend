export interface ServidorCerrable {
  close(callback: (error?: Error) => void): unknown;
}

export interface PoolCerrable {
  end(): Promise<void>;
}

export interface DependenciasApagado {
  servidor: ServidorCerrable;
  pool: PoolCerrable;
}

/** Deja de aceptar conexiones y cierra el pool; el pool se cierra aunque el servidor falle. */
export async function apagarOrdenadamente({ servidor, pool }: DependenciasApagado): Promise<void> {
  try {
    await new Promise<void>((resolver, rechazar) => {
      servidor.close((error) => (error === undefined ? resolver() : rechazar(error)));
    });
  } finally {
    await pool.end();
  }
}
