import type { RequestHandler, Router } from 'express';
import { asignarAssessment } from '../../application/asignarAssessment.js';
import type { AsignacionRepository } from '../../application/ports.js';
import { leerLista } from './bodyReader.js';

export function registerAsignacionesRoutes(
  router: Router,
  dependencies: { asignacionRepository?: AsignacionRepository },
  protecciones: readonly RequestHandler[],
): void {
  const { asignacionRepository } = dependencies;
  if (asignacionRepository === undefined) return;
  router.post('/assessments/:idAssessment/asignaciones', ...protecciones, async (req, res, next) => {
    try {
      const asignaciones = await asignarAssessment(
        { idAssessment: String(req.params['idAssessment']), idsCandidatos: leerLista(req.body, 'idsCandidatos') },
        { asignacionRepository },
      );
      res.status(201).json({ asignaciones });
    } catch (error) {
      next(error);
    }
  });
}
