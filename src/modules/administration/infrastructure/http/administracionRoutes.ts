import { Router } from 'express';
import { cambiarEstadoAssessment } from '../../application/cambiarEstadoAssessment.js';
import { crearAssessment, type SolicitudPreguntaCompleta } from '../../application/crearAssessment.js';
import { editarAssessment } from '../../application/editarAssessment.js';
import { editarAssessmentCompleto, type SolicitudPreguntaEditable } from '../../application/editarAssessmentCompleto.js';
import { eliminarAssessment } from '../../application/eliminarAssessment.js';
import type {
  AsignacionRepository,
  AssessmentRepository,
  CasoPruebaRepository,
  AdministradorConsultasRepository,
  PreguntaRepository,
  ResultadosAdministradorRepository,
} from '../../application/ports.js';
import type { CuentaRepository, TokenIssuer } from '../../../authentication/application/ports.js';
import { registrarUsuario, type RegistroDependencies } from '../../../authentication/application/registrarUsuario.js';
import { CamposObligatorios } from '../../../authentication/domain/errors.js';
import { Rol } from '../../../authentication/domain/roles.js';
import { createAuthenticationMiddleware } from '../../../authentication/infrastructure/http/authenticationMiddleware.js';
import { requireRole } from '../../../authentication/infrastructure/http/roleMiddleware.js';
import { leerBooleano, leerLista, leerNumero, leerTexto, leerValor } from './bodyReader.js';
import { registerAsignacionesRoutes } from './asignacionesRoutes.js';
import { registerConsultasRoutes } from './consultasRoutes.js';
import { registerPreguntasRoutes } from './preguntasRoutes.js';
import { registerResultadosRoutes } from './resultadosRoutes.js';
import type { CierreAutomaticoRepository, Clock } from '../../../presentation/application/ports.js';

export type AdministracionDependencies = RegistroDependencies & {
  tokenIssuer: TokenIssuer;
  assessmentRepository?: AssessmentRepository;
  preguntaRepository?: PreguntaRepository;
  casoPruebaRepository?: CasoPruebaRepository;
  asignacionRepository?: AsignacionRepository;
  consultasRepository?: AdministradorConsultasRepository;
  cuentaRepository?: CuentaRepository;
  resultadosRepository?: ResultadosAdministradorRepository;
  cierreAutomaticoRepository?: CierreAutomaticoRepository;
  clock?: Clock;
};

export function createAdministracionRoutes(dependencies: AdministracionDependencies): Router {
  const router = Router();
  router.post(
    '/candidatos',
    createAuthenticationMiddleware({ tokenIssuer: dependencies.tokenIssuer }),
    requireRole(Rol.Administrador),
    async (req, res, next) => {
      try {
        const nombre = leerTexto(req.body, 'nombre');
        const correo = leerTexto(req.body, 'correo');
        const clave = leerTexto(req.body, 'clave');
        if (nombre === undefined || correo === undefined || clave === undefined) {
          throw new CamposObligatorios([
            ...(nombre === undefined ? ['nombre'] : []),
            ...(correo === undefined ? ['correo'] : []),
            ...(clave === undefined ? ['clave'] : []),
          ]);
        }
        const creado = await registrarUsuario(
          { nombre, correo, clave, rol: Rol.Candidato },
          { usuarioRepository: dependencies.usuarioRepository, passwordHasher: dependencies.passwordHasher },
        );
        res.status(201).json(creado);
      } catch (error) {
        next(error);
      }
    },
  );
  const { assessmentRepository } = dependencies;
  if (assessmentRepository !== undefined) {
    router.post(
      '/assessments',
      createAuthenticationMiddleware({ tokenIssuer: dependencies.tokenIssuer }),
      requireRole(Rol.Administrador),
      async (req, res, next) => {
        try {
          const creado = await crearAssessment(
            {
              nombre: leerTexto(req.body, 'nombre'),
              descripcion: leerTexto(req.body, 'descripcion'),
              tiempoLimiteMin: leerNumero(req.body, 'tiempoLimiteMin'),
              cantidadPreguntas: leerNumero(req.body, 'cantidadPreguntas'),
              preguntas: leerPreguntas(req.body),
              creadoPor: req.sesion!.sub,
            },
            { assessmentRepository },
          );
          res.status(201).json(creado);
        } catch (error) {
          next(error);
        }
      },
    );
  }
  if (assessmentRepository !== undefined) {
    const protecciones = [
      createAuthenticationMiddleware({ tokenIssuer: dependencies.tokenIssuer }),
      requireRole(Rol.Administrador),
    ];
    router.put('/assessments/:idAssessment', ...protecciones, async (req, res, next) => {
      try {
        const actualizado = await editarAssessment(
          {
            idAssessment: String(req.params['idAssessment']),
            nombre: leerTexto(req.body, 'nombre'),
            descripcion: leerTexto(req.body, 'descripcion'),
            tiempoLimiteMin: leerNumero(req.body, 'tiempoLimiteMin'),
            cantidadPreguntas: leerNumero(req.body, 'cantidadPreguntas'),
          },
          { assessmentRepository },
        );
        res.json(actualizado);
      } catch (error) {
        next(error);
      }
    });
    const { consultasRepository } = dependencies;
    if (consultasRepository !== undefined) {
      router.put('/assessments/:idAssessment/completo', ...protecciones, async (req, res, next) => {
        try {
          const actualizado = await editarAssessmentCompleto(
            {
              idAssessment: String(req.params['idAssessment']),
              nombre: leerTexto(req.body, 'nombre'),
              descripcion: leerTexto(req.body, 'descripcion'),
              tiempoLimiteMin: leerNumero(req.body, 'tiempoLimiteMin'),
              preguntas: leerPreguntas(req.body, true),
            },
            { assessmentRepository, consultasRepository },
          );
          res.json(actualizado);
        } catch (error) {
          next(error);
        }
      });
    }
    router.delete('/assessments/:idAssessment', ...protecciones, async (req, res, next) => {
      try {
        await eliminarAssessment({ idAssessment: String(req.params['idAssessment']) }, { assessmentRepository });
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    });
    router.patch('/assessments/:idAssessment/estado', ...protecciones, async (req, res, next) => {
      try {
        const actualizado = await cambiarEstadoAssessment(
          { idAssessment: String(req.params['idAssessment']), activo: leerBooleano(req.body, 'activo') },
          { assessmentRepository },
        );
        res.json(actualizado);
      } catch (error) {
        next(error);
      }
    });
  }
  registerPreguntasRoutes(router, dependencies, [
    createAuthenticationMiddleware({ tokenIssuer: dependencies.tokenIssuer }),
    requireRole(Rol.Administrador),
  ]);
  registerAsignacionesRoutes(router, dependencies, [
    createAuthenticationMiddleware({ tokenIssuer: dependencies.tokenIssuer }),
    requireRole(Rol.Administrador),
  ]);
  registerConsultasRoutes(router, dependencies, [
    createAuthenticationMiddleware({ tokenIssuer: dependencies.tokenIssuer }),
    requireRole(Rol.Administrador),
  ]);
  registerResultadosRoutes(router, dependencies, [
    createAuthenticationMiddleware({ tokenIssuer: dependencies.tokenIssuer }),
    requireRole(Rol.Administrador),
  ]);
  return router;
}

/** Lee `preguntas` del cuerpo: ausente o null es la forma anterior; cualquier otro valor que no sea lista no es válido. */
function leerPreguntas(cuerpo: unknown, conIdentificadores: true): readonly SolicitudPreguntaEditable[] | undefined;
function leerPreguntas(cuerpo: unknown): readonly SolicitudPreguntaCompleta[] | undefined;
function leerPreguntas(cuerpo: unknown, conIdentificadores = false): readonly SolicitudPreguntaEditable[] | undefined {
  const crudo = leerValor(cuerpo, 'preguntas');
  if (crudo === undefined || crudo === null) return undefined;
  const lista = leerLista(cuerpo, 'preguntas');
  if (lista === undefined) throw new CamposObligatorios(['preguntas']);
  return lista.map((pregunta) => ({
    ...(conIdentificadores ? leerIdentificador(pregunta) : {}),
    titulo: leerTexto(pregunta, 'titulo'),
    descripcion: leerTexto(pregunta, 'descripcion'),
    puntaje: leerNumero(pregunta, 'puntaje'),
    lenguajes: leerLista(pregunta, 'lenguajes'),
    casos: leerLista(pregunta, 'casos')?.map((caso) => ({
      ...(conIdentificadores ? leerIdentificador(caso) : {}),
      entrada: leerValor(caso, 'entrada'),
      salidaEsperada: leerTexto(caso, 'salidaEsperada'),
      esOculto: leerBooleano(caso, 'esOculto'),
    })),
  }));
}

/** El `id` opcional de una pregunta o un caso; si no es texto se conserva tal cual para rechazarlo como identificador inválido. */
function leerIdentificador(elemento: unknown): { id?: string } {
  const id = leerValor(elemento, 'id');
  return id === undefined || id === null ? {} : { id: id as string };
}
