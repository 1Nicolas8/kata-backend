import { type Request, Router } from 'express';
import type { CuentaRepository, TokenIssuer } from '../../../authentication/application/ports.js';
import { Rol } from '../../../authentication/domain/roles.js';
import { createAuthenticationMiddleware } from '../../../authentication/infrastructure/http/authenticationMiddleware.js';
import { createActiveAccountMiddleware } from '../../../authentication/infrastructure/http/activeAccountMiddleware.js';
import { requireRole } from '../../../authentication/infrastructure/http/roleMiddleware.js';
import { iniciarAssessment, obtenerDetalleAssessment } from '../../application/detalleAssessment.js';
import { leerBooleano, leerNumero, leerTexto } from '../../../administration/infrastructure/http/bodyReader.js';
import { ejecutarCodigo, type CodigoDependencies } from '../../application/ejecutarCodigo.js';
import { finalizarAssessment } from '../../application/finalizarAssessment.js';
import { guardarUrlGrabacion, obtenerConfiguracionGrabacion } from '../../application/grabacion.js';
import type { ConfiguracionGrabacion } from '../../domain/grabacion.js';
import { enviarRespuesta } from '../../application/enviarRespuesta.js';
import { obtenerResultados } from '../../application/obtenerResultados.js';
import { listarAsignaciones } from '../../application/listarAsignaciones.js';
import type { CodeExecutor } from '../../../grading/application/codeExecutor.js';
import type { Clock, EnvioRepository, PresentacionRepository, ResultadoRepository } from '../../application/ports.js';

export interface PresentacionRoutesDependencies {
  tokenIssuer: TokenIssuer;
  cuentaRepository?: CuentaRepository;
  presentacionRepository?: PresentacionRepository;
  envioRepository?: EnvioRepository;
  resultadoRepository?: ResultadoRepository;
  executor?: CodeExecutor;
  clock?: Clock;
  configuracionGrabacion?: ConfiguracionGrabacion | null;
}

export function createPresentacionRoutes(dependencies: PresentacionRoutesDependencies): Router {
  const router = Router();
  const { presentacionRepository } = dependencies;
  if (presentacionRepository === undefined) return router;
  const clock: Clock = dependencies.clock ?? (() => new Date());
  const casoUso = { presentacionRepository, clock };
  const protecciones = [
    createAuthenticationMiddleware({ tokenIssuer: dependencies.tokenIssuer }),
    ...(dependencies.cuentaRepository === undefined
      ? []
      : [createActiveAccountMiddleware({ cuentaRepository: dependencies.cuentaRepository })]),
    requireRole(Rol.Candidato),
  ];

  router.get('/configuracion-grabacion', ...protecciones, (_req, res) => {
    res.json(obtenerConfiguracionGrabacion(dependencies.configuracionGrabacion));
  });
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
        await iniciarAssessment(
          {
            idAsignacion: String(req.params['idAsignacion']),
            idCandidato: req.sesion!.sub,
            aceptaGrabacion: leerBooleano(req.body, 'aceptaGrabacion'),
          },
          casoUso,
        ),
      );
    } catch (error) {
      next(error);
    }
  });
  router.put('/asignaciones/:idAsignacion/grabacion', ...protecciones, async (req, res, next) => {
    try {
      await guardarUrlGrabacion(
        {
          idAsignacion: String(req.params['idAsignacion']),
          idCandidato: req.sesion!.sub,
          url: leerTexto(req.body, 'url'),
        },
        { presentacionRepository, configuracionGrabacion: dependencies.configuracionGrabacion },
      );
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  router.post('/asignaciones/:idAsignacion/finalizar', ...protecciones, async (req, res, next) => {
    try {
      res.json(
        await finalizarAssessment(
          {
            idAsignacion: String(req.params['idAsignacion']),
            idCandidato: req.sesion!.sub,
            confirmar: leerBooleano(req.body, 'confirmar'),
          },
          casoUso,
        ),
      );
    } catch (error) {
      next(error);
    }
  });
  const { resultadoRepository } = dependencies;
  if (resultadoRepository !== undefined) {
    router.get('/asignaciones/:idAsignacion/resultados', ...protecciones, async (req, res, next) => {
      try {
        res.json(
          await obtenerResultados(
            { idAsignacion: String(req.params['idAsignacion']), idCandidato: req.sesion!.sub },
            { presentacionRepository, resultadoRepository, clock },
          ),
        );
      } catch (error) {
        next(error);
      }
    });
  }
  const { envioRepository, executor } = dependencies;
  if (envioRepository !== undefined && executor !== undefined) {
    const codigoDependencies: CodigoDependencies = { presentacionRepository, envioRepository, executor, clock };
    const solicitudCodigo = (req: Request) => ({
      idAsignacion: String(req.params['idAsignacion']),
      idPregunta: String(req.params['idPregunta']),
      idCandidato: req.sesion!.sub,
      idLenguaje: leerNumero(req.body, 'idLenguaje'),
      codigo: leerTexto(req.body, 'codigo'),
    });
    router.post('/asignaciones/:idAsignacion/preguntas/:idPregunta/ejecutar', ...protecciones, async (req, res, next) => {
      try {
        res.json(await ejecutarCodigo(solicitudCodigo(req), codigoDependencies));
      } catch (error) {
        next(error);
      }
    });
    router.post('/asignaciones/:idAsignacion/preguntas/:idPregunta/enviar', ...protecciones, async (req, res, next) => {
      try {
        res.json(await enviarRespuesta(solicitudCodigo(req), codigoDependencies));
      } catch (error) {
        next(error);
      }
    });
  }
  return router;
}
