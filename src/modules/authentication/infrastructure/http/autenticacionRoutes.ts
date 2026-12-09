import { Router } from 'express';
import { iniciarSesion, type IniciarSesionDependencies } from '../../application/iniciarSesion.js';
import { CamposObligatorios } from '../../domain/errors.js';

function leerTexto(cuerpo: unknown, campo: string): string | undefined {
  if (typeof cuerpo !== 'object' || cuerpo === null) return undefined;
  const valor = (cuerpo as Record<string, unknown>)[campo];
  return typeof valor === 'string' ? valor : undefined;
}

export function createAutenticacionRoutes(dependencies: IniciarSesionDependencies): Router {
  const router = Router();
  router.post('/inicio-sesion', async (req, res, next) => {
    try {
      const correo = leerTexto(req.body, 'correo');
      const clave = leerTexto(req.body, 'clave');
      if (correo === undefined || clave === undefined) {
        const faltantes = [
          ...(correo === undefined ? ['correo'] : []),
          ...(clave === undefined ? ['clave'] : []),
        ];
        throw new CamposObligatorios(faltantes);
      }
      res.status(200).json(await iniciarSesion({ correo, clave }, dependencies));
    } catch (error) {
      next(error);
    }
  });
  return router;
}
