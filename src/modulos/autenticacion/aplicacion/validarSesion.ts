import { TokenInvalido } from '../dominio/errores.js';
import type { EmisorToken, SesionToken } from './puertos.js';

export async function validarSesion(
  token: string | undefined,
  dependencias: { emisorToken: EmisorToken },
): Promise<SesionToken> {
  if (token === undefined || token.trim() === '') {
    throw new TokenInvalido();
  }
  return dependencias.emisorToken.verificar(token);
}
