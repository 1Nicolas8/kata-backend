export const LONGITUD_MINIMA_CLAVE = 8;

export function validarClave(clave: string): boolean {
  return clave.length >= LONGITUD_MINIMA_CLAVE;
}
