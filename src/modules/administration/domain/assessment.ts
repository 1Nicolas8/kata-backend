export const LONGITUD_MAXIMA_NOMBRE = 150;

export function esEnteroPositivo(valor: number | undefined, maximo = Number.MAX_SAFE_INTEGER): boolean {
  return valor !== undefined && Number.isInteger(valor) && valor > 0 && valor <= maximo;
}

export const TIEMPO_LIMITE_MAXIMO_MIN = 600;
export const CANTIDAD_PREGUNTAS_MAXIMA = 50;
