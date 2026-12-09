export const INTERVALO_CIERRE_AUTOMATICO_MS = 60_000;

export interface OpcionesCierreAutomatico {
  intervaloMs?: number;
  ejecutar: () => Promise<unknown>;
  alError: (error: unknown) => void;
}

/**
 * Ejecuta `ejecutar` cada `intervaloMs` sin solapar ejecuciones (si una sigue en curso, el tick se omite) y reporta
 * los errores con `alError` sin detenerse. Devuelve la función que cancela las ejecuciones futuras.
 */
export function programarCierreAutomatico({
  intervaloMs = INTERVALO_CIERRE_AUTOMATICO_MS,
  ejecutar,
  alError,
}: OpcionesCierreAutomatico): () => void {
  let enCurso = false;
  const temporizador = setInterval(() => {
    if (enCurso) return;
    enCurso = true;
    // Promise.resolve().then captura tanto el rechazo como un error síncrono de `ejecutar`.
    Promise.resolve()
      .then(ejecutar)
      .catch(alError)
      .finally(() => {
        enCurso = false;
      });
  }, intervaloMs);
  return () => clearInterval(temporizador);
}
