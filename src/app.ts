import express, { type ErrorRequestHandler, type Express } from 'express';
import type { CuentaRepository } from './modules/authentication/application/ports.js';
import type { IniciarSesionDependencies } from './modules/authentication/application/iniciarSesion.js';
import { createAutenticacionRoutes } from './modules/authentication/infrastructure/http/autenticacionRoutes.js';
import { createAdministracionRoutes } from './modules/administration/infrastructure/http/administracionRoutes.js';
import type {
  AsignacionRepository,
  AssessmentRepository,
  CasoPruebaRepository,
  AdministradorConsultasRepository,
  PreguntaRepository,
  ResultadosAdministradorRepository,
} from './modules/administration/application/ports.js';
import type { CodeExecutor } from './modules/grading/application/codeExecutor.js';
import type { CierreAutomaticoRepository, Clock, EnvioRepository, PresentacionRepository, ResultadoRepository } from './modules/presentation/application/ports.js';
import { createPresentacionRoutes } from './modules/presentation/infrastructure/http/presentacionRoutes.js';
import type { ConfiguracionGrabacion } from './modules/presentation/domain/grabacion.js';
import { createDocsRoutes } from './docsRoutes.js';
import { errorHandler } from './modules/authentication/infrastructure/http/errorTranslator.js';

export type AppDependencies = IniciarSesionDependencies & {
  assessmentRepository?: AssessmentRepository;
  preguntaRepository?: PreguntaRepository;
  casoPruebaRepository?: CasoPruebaRepository;
  asignacionRepository?: AsignacionRepository;
  consultasRepository?: AdministradorConsultasRepository;
  cuentaRepository?: CuentaRepository;
  presentacionRepository?: PresentacionRepository;
  envioRepository?: EnvioRepository;
  resultadoRepository?: ResultadoRepository;
  resultadosRepository?: ResultadosAdministradorRepository;
  cierreAutomaticoRepository?: CierreAutomaticoRepository;
  executor?: CodeExecutor;
  clock?: Clock;
  docsHabilitados?: boolean;
  configuracionGrabacion?: ConfiguracionGrabacion | null;
};

export function crearApp(dependencies: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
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
  if (dependencies.docsHabilitados !== false) app.use('/api', createDocsRoutes());
  app.use('/api/autenticacion', createAutenticacionRoutes(dependencies));

  app.use('/api/administracion', createAdministracionRoutes(dependencies));

  app.use('/api/presentacion', createPresentacionRoutes(dependencies));

  app.use((_req, res) => {
    res.status(404).json({ codigo: 'RUTA_NO_ENCONTRADA', mensaje: 'La ruta solicitada no existe.' });
  });
  app.use(errorHandler);
  return app;
}
