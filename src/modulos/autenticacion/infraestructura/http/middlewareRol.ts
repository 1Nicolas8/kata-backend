import type { RequestHandler } from 'express';
import { autorizarRol } from '../../dominio/autorizarRol.js';
import { TokenInvalido } from '../../dominio/errores.js';
import type { IdRol } from '../../dominio/roles.js';

export function exigirRol(...rolesPermitidos: IdRol[]): RequestHandler {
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
