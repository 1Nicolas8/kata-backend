import type { RequestHandler, Router } from 'express';
import type { CuentaRepository } from '../../../authentication/application/ports.js';
import { cambiarEstadoCandidato } from '../../application/cambiarEstadoCandidato.js';
import { leerBooleano } from './bodyReader.js';
import { listarAssessments, listarCandidatos, obtenerDetalleAssessment } from '../../application/consultasAdministrador.js';
import type { AdministradorConsultasRepository } from '../../application/ports.js';

export function registerConsultasRoutes(
  router: Router,
  dependencies: { consultasRepository?: AdministradorConsultasRepository; cuentaRepository?: CuentaRepository },
  protecciones: readonly RequestHandler[],
): void {
  const { consultasRepository, cuentaRepository } = dependencies;
  if (cuentaRepository !== undefined) {
    router.patch('/candidatos/:idCandidato/estado', ...protecciones, async (req, res, next) => {
      try {
        res.json(
          await cambiarEstadoCandidato(
            { idCandidato: String(req.params['idCandidato']), activo: leerBooleano(req.body, 'activo') },
            { cuentaRepository },
          ),
        );
      } catch (error) {
        next(error);
      }
    });
  }
  if (consultasRepository === undefined) return;
  router.get('/candidatos', ...protecciones, async (req, res, next) => {
    try {
      const busqueda = typeof req.query['busqueda'] === 'string' ? req.query['busqueda'] : undefined;
      res.json({ candidatos: await listarCandidatos({ busqueda }, { consultasRepository }) });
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
