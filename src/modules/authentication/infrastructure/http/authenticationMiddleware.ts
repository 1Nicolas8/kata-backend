import type { RequestHandler } from 'express';
import { validarSesion } from '../../application/validarSesion.js';
import type { TokenIssuer, SesionToken } from '../../application/ports.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      sesion?: SesionToken;
    }
  }
}

const PATRON_BEARER = /^Bearer (\S+)$/i;

export function createAuthenticationMiddleware(dependencies: { tokenIssuer: TokenIssuer }): RequestHandler {
  return async (req, _res, next) => {
    try {
      const token = PATRON_BEARER.exec(req.headers.authorization ?? '')?.[1];
      req.sesion = await validarSesion(token, dependencies);
      next();
    } catch (error) {
      next(error);
    }
  };
}
