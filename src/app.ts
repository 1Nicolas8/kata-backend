import express, { type ErrorRequestHandler, type Express } from 'express';
import type { DependenciasInicioSesion } from './modulos/autenticacion/aplicacion/iniciarSesion.js';
import { crearRutasAutenticacion } from './modulos/autenticacion/infraestructura/http/rutasAutenticacion.js';
import { crearRutasAdministracion } from './modulos/administracion/infraestructura/http/rutasAdministracion.js';
import type {
  RepositorioAsignaciones,
  RepositorioAssessments,
  RepositorioCasosPrueba,
  RepositorioConsultasAdministrador,
  RepositorioPreguntas,
} from './modulos/administracion/aplicacion/puertos.js';
import type { EjecutorCodigo } from './modulos/calificacion/aplicacion/ejecutorCodigo.js';
import type { Reloj, RepositorioEnvios, RepositorioPresentacion, RepositorioResultados } from './modulos/presentacion/aplicacion/puertos.js';
import { crearRutasPresentacion } from './modulos/presentacion/infraestructura/http/rutasPresentacion.js';
import { manejadorErrores } from './modulos/autenticacion/infraestructura/http/traductorErrores.js';

export type DependenciasApp = DependenciasInicioSesion & {
  repositorioAssessments?: RepositorioAssessments;
  repositorioPreguntas?: RepositorioPreguntas;
  repositorioCasosPrueba?: RepositorioCasosPrueba;
  repositorioAsignaciones?: RepositorioAsignaciones;
  repositorioConsultas?: RepositorioConsultasAdministrador;
  repositorioPresentacion?: RepositorioPresentacion;
  repositorioEnvios?: RepositorioEnvios;
  repositorioResultados?: RepositorioResultados;
  ejecutor?: EjecutorCodigo;
  reloj?: Reloj;
};

export function crearApp(dependencias: DependenciasApp): Express {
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

  app.use('/api/administracion', crearRutasAdministracion(dependencias));

  app.use('/api/presentacion', crearRutasPresentacion(dependencias));

  app.use((_req, res) => {
    res.status(404).json({ codigo: 'RUTA_NO_ENCONTRADA', mensaje: 'La ruta solicitada no existe.' });
  });
  app.use(manejadorErrores);
  return app;
}
