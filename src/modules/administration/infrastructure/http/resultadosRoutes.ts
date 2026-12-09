import type { RequestHandler, Router } from 'express';
import type { Clock, CierreAutomaticoRepository } from '../../../presentation/application/ports.js';
import type { ResultadosAdministradorRepository } from '../../application/ports.js';
import {
  listarEnviosPregunta,
  listarResultados,
  obtenerDetalleResultado,
  obtenerEnvio,
} from '../../application/resultadosAdministrador.js';

export function registerResultadosRoutes(
  router: Router,
  dependencies: {
    resultadosRepository?: ResultadosAdministradorRepository;
    cierreAutomaticoRepository?: CierreAutomaticoRepository;
    clock?: Clock;
  },
  protecciones: readonly RequestHandler[],
): void {
  const { resultadosRepository, cierreAutomaticoRepository } = dependencies;
  if (resultadosRepository === undefined || cierreAutomaticoRepository === undefined) return;
  const clock: Clock = dependencies.clock ?? (() => new Date());
  const casosUso = { resultadosRepository, cierreAutomaticoRepository, clock };
  const texto = (valor: unknown): string | undefined => (typeof valor === 'string' ? valor : undefined);

  router.get('/resultados', ...protecciones, async (req, res, next) => {
    try {
      const idAssessment = texto(req.query['idAssessment']);
      const idCandidato = texto(req.query['idCandidato']);
      const resultados = await listarResultados(
        { ...(idAssessment === undefined ? {} : { idAssessment }), ...(idCandidato === undefined ? {} : { idCandidato }) },
        casosUso,
      );
      res.json({ resultados });
    } catch (error) {
      next(error);
    }
  });
  router.get('/resultados/:idAsignacion', ...protecciones, async (req, res, next) => {
    try {
      res.json(await obtenerDetalleResultado(String(req.params['idAsignacion']), casosUso));
    } catch (error) {
      next(error);
    }
  });
  router.get('/resultados/:idAsignacion/preguntas/:idPregunta/envios', ...protecciones, async (req, res, next) => {
    try {
      const envios = await listarEnviosPregunta(
        { idAsignacion: String(req.params['idAsignacion']), idPregunta: String(req.params['idPregunta']) },
        casosUso,
      );
      res.json({ envios });
    } catch (error) {
      next(error);
    }
  });
  router.get('/envios/:idEnvio', ...protecciones, async (req, res, next) => {
    try {
      res.json(await obtenerEnvio(String(req.params['idEnvio']), casosUso));
    } catch (error) {
      next(error);
    }
  });
}
