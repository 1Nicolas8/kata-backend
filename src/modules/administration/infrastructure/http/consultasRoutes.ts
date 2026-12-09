import type { RequestHandler, Router } from 'express';
import { listarAssessments, listarCandidatos, obtenerDetalleAssessment } from '../../application/consultasAdministrador.js';
import type { AdministradorConsultasRepository } from '../../application/ports.js';

export function registerConsultasRoutes(
  router: Router,
  dependencies: { consultasRepository?: AdministradorConsultasRepository },
  protecciones: readonly RequestHandler[],
): void {
  const { consultasRepository } = dependencies;
  if (consultasRepository === undefined) return;
  router.get('/candidatos', ...protecciones, async (_req, res, next) => {
    try {
      res.json({ candidatos: await listarCandidatos({ consultasRepository }) });
    } catch (error) {
      next(error);
    }
  });
  router.get('/assessments', ...protecciones, async (_req, res, next) => {
    try {
      res.json({ assessments: await listarAssessments({ consultasRepository }) });
    } catch (error) {
      next(error);
    }
  });
  router.get('/assessments/:idAssessment', ...protecciones, async (req, res, next) => {
    try {
      res.json(await obtenerDetalleAssessment(String(req.params['idAssessment']), { consultasRepository }));
    } catch (error) {
      next(error);
    }
  });
}
