import { Router } from 'express';
import type { EmisorToken } from '../../../autenticacion/aplicacion/puertos.js';
import { Rol } from '../../../autenticacion/dominio/roles.js';
import { crearMiddlewareAutenticacion } from '../../../autenticacion/infraestructura/http/middlewareAutenticacion.js';
import { exigirRol } from '../../../autenticacion/infraestructura/http/middlewareRol.js';
import { iniciarAssessment, obtenerDetalleAssessment } from '../../aplicacion/detalleAssessment.js';
import { listarAsignaciones } from '../../aplicacion/listarAsignaciones.js';
import type { Reloj, RepositorioPresentacion } from '../../aplicacion/puertos.js';

export interface DependenciasRutasPresentacion {
  emisorToken: EmisorToken;
  repositorioPresentacion?: RepositorioPresentacion;
  reloj?: Reloj;
}

export function crearRutasPresentacion(dependencias: DependenciasRutasPresentacion): Router {
  const router = Router();
  const { repositorioPresentacion } = dependencias;
  if (repositorioPresentacion === undefined) return router;
  const reloj: Reloj = dependencias.reloj ?? (() => new Date());
  const casoUso = { repositorioPresentacion, reloj };
  const protecciones = [
    crearMiddlewareAutenticacion({ emisorToken: dependencias.emisorToken }),
    exigirRol(Rol.Candidato),
  ];

  router.get('/asignaciones', ...protecciones, async (req, res, next) => {
    try {
      res.json(await listarAsignaciones({ idCandidato: req.sesion!.sub }, casoUso));
    } catch (error) {
      next(error);
    }
  });
  router.get('/asignaciones/:idAsignacion', ...protecciones, async (req, res, next) => {
    try {
      res.json(
        await obtenerDetalleAssessment({ idAsignacion: String(req.params['idAsignacion']), idCandidato: req.sesion!.sub }, casoUso),
      );
    } catch (error) {
      next(error);
    }
  });
  router.post('/asignaciones/:idAsignacion/iniciar', ...protecciones, async (req, res, next) => {
    try {
      res.json(
        await iniciarAssessment({ idAsignacion: String(req.params['idAsignacion']), idCandidato: req.sesion!.sub }, casoUso),
      );
    } catch (error) {
      next(error);
    }
  });
  return router;
}
