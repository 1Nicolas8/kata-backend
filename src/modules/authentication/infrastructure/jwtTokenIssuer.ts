import { errors, jwtVerify, SignJWT } from 'jose';
import type { TokenIssuer, SesionToken } from '../application/ports.js';
import { SesionExpirada, TokenInvalido } from '../domain/errors.js';
import { Rol, type IdRol } from '../domain/roles.js';

export const VIGENCIA_MINUTOS = 60;
export const LONGITUD_MINIMA_LLAVE_BYTES = 32;

export interface JwtTokenIssuerOptions {
  llave: string | Uint8Array;
  clock: () => Date;
}

const rolesValidos: readonly number[] = Object.values(Rol);

export class JwtTokenIssuer implements TokenIssuer {
  private readonly llave: Uint8Array;
  private readonly clock: () => Date;

  constructor(options: JwtTokenIssuerOptions) {
    const llave =
      typeof options.llave === 'string' ? new TextEncoder().encode(options.llave) : options.llave;
    if (llave.byteLength < LONGITUD_MINIMA_LLAVE_BYTES) {
      throw new Error(`La llave de firma debe tener al menos ${LONGITUD_MINIMA_LLAVE_BYTES} bytes.`);
    }
    this.llave = llave;
    this.clock = options.clock;
  }

  emitir(sesion: SesionToken): Promise<string> {
    const emitidoEn = Math.floor(this.clock().getTime() / 1000);
    return new SignJWT({ rol: sesion.rol })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(sesion.sub)
      .setIssuedAt(emitidoEn)
      .setExpirationTime(emitidoEn + VIGENCIA_MINUTOS * 60)
      .sign(this.llave);
  }

  async verificar(token: string): Promise<SesionToken> {
    try {
      const { payload } = await jwtVerify(token, this.llave, {
        algorithms: ['HS256'],
        currentDate: this.clock(),
        requiredClaims: ['exp', 'sub'],
      });
      const { sub, rol } = payload;
      if (typeof sub !== 'string' || typeof rol !== 'number' || !rolesValidos.includes(rol)) {
        throw new TokenInvalido();
      }
      return { sub, rol: rol as IdRol };
    } catch (error) {
      if (error instanceof TokenInvalido) throw error;
      if (error instanceof errors.JWTExpired) throw new SesionExpirada();
      throw new TokenInvalido();
    }
  }
}
