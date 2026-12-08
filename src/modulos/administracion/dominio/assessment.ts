export const LONGITUD_MAXIMA_NOMBRE = 150;

export function esEnteroPositivo(valor: number | undefined): boolean {
  return valor !== undefined && Number.isInteger(valor) && valor > 0;
}
