import type { RequestHandler } from 'express';
import { autorizarRol } from '../../domain/autorizarRol.js';
import { TokenInvalido } from '../../domain/errors.js';
import type { IdRol } from '../../domain/roles.js';

export function requireRole(...rolesPermitidos: IdRol[]): RequestHandler {
  return (req, _res, next) => {
    try {
      if (req.sesion === undefined) throw new TokenInvalido();
      autorizarRol(req.sesion.rol, rolesPermitidos);
      next();
    } catch (error) {
      next(error);
    }
  };
}
