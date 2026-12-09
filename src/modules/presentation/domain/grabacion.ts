export const MAXIMO_CARACTERES_URL_GRABACION = 500;

/** Configuración pública que el frontend necesita para grabar con PostHog. */
export interface ConfiguracionGrabacion {
  host: string;
  token: string;
}

function analizarUrl(texto: string): URL | null {
  try {
    return new URL(texto);
  } catch {
    return null;
  }
}

const tieneCredenciales = (url: URL): boolean => url.username !== '' || url.password !== '';

/** Devuelve el origen de un host https sin credenciales, ruta, consulta ni fragmento; `null` si no es válido. */
export function normalizarOrigenGrabacion(host: string): string | null {
  const url = analizarUrl(host.trim());
  if (url === null || url.protocol !== 'https:' || tieneCredenciales(url)) return null;
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return null;
  return url.origin;
}

/** La URL de la grabación debe ser https, de a lo sumo 500 caracteres, sin credenciales y del origen indicado. */
export function esUrlGrabacionValida(url: string, origen: string): boolean {
  if (url.length > MAXIMO_CARACTERES_URL_GRABACION) return false;
  const analizada = analizarUrl(url);
  return analizada !== null && analizada.protocol === 'https:' && !tieneCredenciales(analizada) && analizada.origin === origen;
}
