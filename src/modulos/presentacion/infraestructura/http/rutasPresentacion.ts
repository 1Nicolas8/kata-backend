import { type Request, Router } from 'express';
import type { EmisorToken } from '../../../autenticacion/aplicacion/puertos.js';
import { Rol } from '../../../autenticacion/dominio/roles.js';
import { crearMiddlewareAutenticacion } from '../../../autenticacion/infraestructura/http/middlewareAutenticacion.js';
import { exigirRol } from '../../../autenticacion/infraestructura/http/middlewareRol.js';
import { iniciarAssessment, obtenerDetalleAssessment } from '../../aplicacion/detalleAssessment.js';
import { leerBooleano, leerNumero, leerTexto } from '../../../administracion/infraestructura/http/lecturaCuerpo.js';
import { ejecutarCodigo, type DependenciasCodigo } from '../../aplicacion/ejecutarCodigo.js';
import { finalizarAssessment } from '../../aplicacion/finalizarAssessment.js';
import { enviarRespuesta } from '../../aplicacion/enviarRespuesta.js';
import { obtenerResultados } from '../../aplicacion/obtenerResultados.js';
import { listarAsignaciones } from '../../aplicacion/listarAsignaciones.js';
import type { EjecutorCodigo } from '../../../calificacion/aplicacion/ejecutorCodigo.js';
import type { Reloj, RepositorioEnvios, RepositorioPresentacion, RepositorioResultados } from '../../aplicacion/puertos.js';

export interface DependenciasRutasPresentacion {
  emisorToken: EmisorToken;
  repositorioPresentacion?: RepositorioPresentacion;
  repositorioEnvios?: RepositorioEnvios;
  repositorioResultados?: RepositorioResultados;
  ejecutor?: EjecutorCodigo;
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
  const { repositorioResultados } = dependencias;
  if (repositorioResultados !== undefined) {
    router.get('/asignaciones/:idAsignacion/resultados', ...protecciones, async (req, res, next) => {
      try {
        res.json(
          await obtenerResultados(
            { idAsignacion: String(req.params['idAsignacion']), idCandidato: req.sesion!.sub },
            { repositorioPresentacion, repositorioResultados, reloj },
          ),
        );
      } catch (error) {
        next(error);
      }
    });
  }
  const { repositorioEnvios, ejecutor } = dependencias;
  if (repositorioEnvios !== undefined && ejecutor !== undefined) {
    const dependenciasCodigo: DependenciasCodigo = { repositorioPresentacion, repositorioEnvios, ejecutor, reloj };
    const solicitudCodigo = (req: Request) => ({
      idAsignacion: String(req.params['idAsignacion']),
      idPregunta: String(req.params['idPregunta']),
      idCandidato: req.sesion!.sub,
      idLenguaje: leerNumero(req.body, 'idLenguaje'),
      codigo: leerTexto(req.body, 'codigo'),
    });
    router.post('/asignaciones/:idAsignacion/preguntas/:idPregunta/ejecutar', ...protecciones, async (req, res, next) => {
      try {
        res.json(await ejecutarCodigo(solicitudCodigo(req), dependenciasCodigo));
      } catch (error) {
        next(error);
      }
    });
    router.post('/asignaciones/:idAsignacion/preguntas/:idPregunta/enviar', ...protecciones, async (req, res, next) => {
      try {
        res.json(await enviarRespuesta(solicitudCodigo(req), dependenciasCodigo));
      } catch (error) {
        next(error);
      }
    });
  }
  return router;
}
