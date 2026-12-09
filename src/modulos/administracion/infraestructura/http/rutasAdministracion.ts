import { Router } from 'express';
import { crearAssessment, type SolicitudPreguntaCompleta } from '../../aplicacion/crearAssessment.js';
import type {
  RepositorioAsignaciones,
  RepositorioAssessments,
  RepositorioCasosPrueba,
  RepositorioConsultasAdministrador,
  RepositorioPreguntas,
} from '../../aplicacion/puertos.js';
import type { EmisorToken } from '../../../autenticacion/aplicacion/puertos.js';
import { registrarUsuario, type DependenciasRegistro } from '../../../autenticacion/aplicacion/registrarUsuario.js';
import { CamposObligatorios } from '../../../autenticacion/dominio/errores.js';
import { Rol } from '../../../autenticacion/dominio/roles.js';
import { crearMiddlewareAutenticacion } from '../../../autenticacion/infraestructura/http/middlewareAutenticacion.js';
import { exigirRol } from '../../../autenticacion/infraestructura/http/middlewareRol.js';
import { leerBooleano, leerLista, leerNumero, leerTexto, leerValor } from './lecturaCuerpo.js';
import { registrarRutasAsignaciones } from './rutasAsignaciones.js';
import { registrarRutasConsultas } from './rutasConsultas.js';
import { registrarRutasPreguntas } from './rutasPreguntas.js';

export type DependenciasAdministracion = DependenciasRegistro & {
  emisorToken: EmisorToken;
  repositorioAssessments?: RepositorioAssessments;
  repositorioPreguntas?: RepositorioPreguntas;
  repositorioCasosPrueba?: RepositorioCasosPrueba;
  repositorioAsignaciones?: RepositorioAsignaciones;
  repositorioConsultas?: RepositorioConsultasAdministrador;
};

export function crearRutasAdministracion(dependencias: DependenciasAdministracion): Router {
  const router = Router();
  router.post(
    '/candidatos',
    crearMiddlewareAutenticacion({ emisorToken: dependencias.emisorToken }),
    exigirRol(Rol.Administrador),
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
          { repositorioUsuarios: dependencias.repositorioUsuarios, hasheador: dependencias.hasheador },
        );
        res.status(201).json(creado);
      } catch (error) {
        next(error);
      }
    },
  );
  const { repositorioAssessments } = dependencias;
  if (repositorioAssessments !== undefined) {
    router.post(
      '/assessments',
      crearMiddlewareAutenticacion({ emisorToken: dependencias.emisorToken }),
      exigirRol(Rol.Administrador),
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
            { repositorioAssessments },
          );
          res.status(201).json(creado);
        } catch (error) {
          next(error);
        }
      },
    );
  }
  registrarRutasPreguntas(router, dependencias, [
    crearMiddlewareAutenticacion({ emisorToken: dependencias.emisorToken }),
    exigirRol(Rol.Administrador),
  ]);
  registrarRutasAsignaciones(router, dependencias, [
    crearMiddlewareAutenticacion({ emisorToken: dependencias.emisorToken }),
    exigirRol(Rol.Administrador),
  ]);
  registrarRutasConsultas(router, dependencias, [
    crearMiddlewareAutenticacion({ emisorToken: dependencias.emisorToken }),
    exigirRol(Rol.Administrador),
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
