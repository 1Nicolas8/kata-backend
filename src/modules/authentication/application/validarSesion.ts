import { TokenInvalido } from '../domain/errors.js';
import type { TokenIssuer, SesionToken } from './ports.js';

export async function validarSesion(
  token: string | undefined,
  dependencies: { tokenIssuer: TokenIssuer },
): Promise<SesionToken> {
  if (token === undefined || token.trim() === '') {
    throw new TokenInvalido();
  }
  return dependencies.tokenIssuer.verificar(token);
}
