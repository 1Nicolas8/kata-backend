import type { RequestHandler, Router } from 'express';
import { listarAssessments, listarCandidatos, obtenerDetalleAssessment } from '../../aplicacion/consultasAdministrador.js';
import type { RepositorioConsultasAdministrador } from '../../aplicacion/puertos.js';

export function registrarRutasConsultas(
  router: Router,
  dependencias: { repositorioConsultas?: RepositorioConsultasAdministrador },
  protecciones: readonly RequestHandler[],
): void {
  const { repositorioConsultas } = dependencias;
  if (repositorioConsultas === undefined) return;
  router.get('/candidatos', ...protecciones, async (_req, res, next) => {
    try {
      res.json({ candidatos: await listarCandidatos({ repositorioConsultas }) });
    } catch (error) {
      next(error);
    }
  });
  router.get('/assessments', ...protecciones, async (_req, res, next) => {
    try {
      res.json({ assessments: await listarAssessments({ repositorioConsultas }) });
    } catch (error) {
      next(error);
    }
  });
  router.get('/assessments/:idAssessment', ...protecciones, async (req, res, next) => {
    try {
      res.json(await obtenerDetalleAssessment(String(req.params['idAssessment']), { repositorioConsultas }));
    } catch (error) {
      next(error);
    }
  });
}
