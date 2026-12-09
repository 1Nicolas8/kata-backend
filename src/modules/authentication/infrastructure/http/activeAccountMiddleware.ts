import type { RequestHandler } from 'express';
import type { CuentaRepository } from '../../application/ports.js';
import { CuentaInactiva } from '../../domain/errors.js';

/** Va después de la autenticación: un token emitido antes de desactivar la cuenta deja de servir. */
export function createActiveAccountMiddleware(dependencies: { cuentaRepository: CuentaRepository }): RequestHandler {
  return async (req, _res, next) => {
    try {
      if (!(await dependencies.cuentaRepository.estaActiva(req.sesion!.sub))) throw new CuentaInactiva();
      next();
    } catch (error) {
      next(error);
    }
  };
}
