import express, { type ErrorRequestHandler, type Express } from 'express';
import type { DependenciasInicioSesion } from './modulos/autenticacion/aplicacion/iniciarSesion.js';
import { crearRutasAutenticacion } from './modulos/autenticacion/infraestructura/http/rutasAutenticacion.js';
import { manejadorErrores } from './modulos/autenticacion/infraestructura/http/traductorErrores.js';

export function crearApp(dependencias: DependenciasInicioSesion): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  // Un JSON mal formado se trata como cuerpo ausente: las rutas lo reportan como campos faltantes.
  app.use(((error, _req, _res, next) => {
    if ((error as { type?: unknown }).type === 'entity.parse.failed') {
      next();
      return;
    }
    next(error);
  }) satisfies ErrorRequestHandler);

  app.get('/api/salud', (_req, res) => {
    res.json({ estado: 'ok' });
  });
  app.use('/api/autenticacion', crearRutasAutenticacion(dependencias));

  app.use(manejadorErrores);
  return app;
}
