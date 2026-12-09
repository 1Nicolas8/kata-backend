import { Router } from 'express';
import { crearAssessment, type SolicitudPreguntaCompleta } from '../../application/crearAssessment.js';
import type {
  AsignacionRepository,
  AssessmentRepository,
  CasoPruebaRepository,
  AdministradorConsultasRepository,
  PreguntaRepository,
} from '../../application/ports.js';
import type { TokenIssuer } from '../../../authentication/application/ports.js';
import { registrarUsuario, type RegistroDependencies } from '../../../authentication/application/registrarUsuario.js';
import { CamposObligatorios } from '../../../authentication/domain/errors.js';
import { Rol } from '../../../authentication/domain/roles.js';
import { createAuthenticationMiddleware } from '../../../authentication/infrastructure/http/authenticationMiddleware.js';
import { requireRole } from '../../../authentication/infrastructure/http/roleMiddleware.js';
import { leerBooleano, leerLista, leerNumero, leerTexto, leerValor } from './bodyReader.js';
import { registerAsignacionesRoutes } from './asignacionesRoutes.js';
import { registerConsultasRoutes } from './consultasRoutes.js';
import { registerPreguntasRoutes } from './preguntasRoutes.js';

export type AdministracionDependencies = RegistroDependencies & {
  tokenIssuer: TokenIssuer;
  assessmentRepository?: AssessmentRepository;
  preguntaRepository?: PreguntaRepository;
  casoPruebaRepository?: CasoPruebaRepository;
  asignacionRepository?: AsignacionRepository;
  consultasRepository?: AdministradorConsultasRepository;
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
  return router;
}

/** Lee `preguntas` del cuerpo: ausente o null es la forma anterior; cualquier otro valor que no sea lista no es válido. */
function leerPreguntas(cuerpo: unknown): readonly SolicitudPreguntaCompleta[] | undefined {
  const crudo = leerValor(cuerpo, 'preguntas');
  if (crudo === undefined || crudo === null) return undefined;
  const lista = leerLista(cuerpo, 'preguntas');
  if (lista === undefined) throw new CamposObligatorios(['preguntas']);
  return lista.map((pregunta) => ({
    titulo: leerTexto(pregunta, 'titulo'),
    descripcion: leerTexto(pregunta, 'descripcion'),
    puntaje: leerNumero(pregunta, 'puntaje'),
    lenguajes: leerLista(pregunta, 'lenguajes'),
    casos: leerLista(pregunta, 'casos')?.map((caso) => ({
      entrada: leerValor(caso, 'entrada'),
      salidaEsperada: leerTexto(caso, 'salidaEsperada'),
      esOculto: leerBooleano(caso, 'esOculto'),
    })),
  }));
}
