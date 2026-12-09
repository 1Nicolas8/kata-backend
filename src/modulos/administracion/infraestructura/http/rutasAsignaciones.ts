import type { RequestHandler, Router } from 'express';
import { asignarAssessment } from '../../aplicacion/asignarAssessment.js';
import type { RepositorioAsignaciones } from '../../aplicacion/puertos.js';
import { leerLista } from './lecturaCuerpo.js';

export function registrarRutasAsignaciones(
  router: Router,
  dependencias: { repositorioAsignaciones?: RepositorioAsignaciones },
  protecciones: readonly RequestHandler[],
): void {
  const { repositorioAsignaciones } = dependencias;
  if (repositorioAsignaciones === undefined) return;
  router.post('/assessments/:idAssessment/asignaciones', ...protecciones, async (req, res, next) => {
    try {
      const asignaciones = await asignarAssessment(
        { idAssessment: String(req.params['idAssessment']), idsCandidatos: leerLista(req.body, 'idsCandidatos') },
        { repositorioAsignaciones },
      );
      res.status(201).json({ asignaciones });
    } catch (error) {
      next(error);
    }
  });
}
