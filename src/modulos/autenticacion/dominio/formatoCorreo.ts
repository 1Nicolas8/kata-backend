const LONGITUD_MAXIMA = 254;

function tieneEspacios(texto: string): boolean {
  for (const caracter of texto) {
    if (caracter.trim() === '') return true;
  }
  return false;
}

/** Validación lineal: sin expresiones regulares, para evitar backtracking con entradas hostiles. */
export function esCorreoValido(correo: string): boolean {
  if (correo.length > LONGITUD_MAXIMA) return false;
  const posicionArroba = correo.indexOf('@');
  if (posicionArroba <= 0 || posicionArroba !== correo.lastIndexOf('@')) return false;
  const dominio = correo.slice(posicionArroba + 1);
  const ultimoPunto = dominio.lastIndexOf('.');
  if (ultimoPunto <= 0 || ultimoPunto === dominio.length - 1) return false;
  return !tieneEspacios(correo);
}
