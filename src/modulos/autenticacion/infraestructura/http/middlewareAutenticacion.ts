import type { RequestHandler } from 'express';
import { validarSesion } from '../../aplicacion/validarSesion.js';
import type { EmisorToken, SesionToken } from '../../aplicacion/puertos.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      sesion?: SesionToken;
    }
  }
}

const PATRON_BEARER = /^Bearer (\S+)$/i;

export function crearMiddlewareAutenticacion(dependencias: { emisorToken: EmisorToken }): RequestHandler {
  return async (req, _res, next) => {
    try {
      const token = PATRON_BEARER.exec(req.headers.authorization ?? '')?.[1];
      req.sesion = await validarSesion(token, dependencias);
      next();
    } catch (error) {
      next(error);
    }
  };
}
