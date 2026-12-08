import { Router } from 'express';
import { crearAssessment } from '../../aplicacion/crearAssessment.js';
import type { RepositorioAssessments } from '../../aplicacion/puertos.js';
import type { EmisorToken } from '../../../autenticacion/aplicacion/puertos.js';
import { registrarUsuario, type DependenciasRegistro } from '../../../autenticacion/aplicacion/registrarUsuario.js';
import { CamposObligatorios } from '../../../autenticacion/dominio/errores.js';
import { Rol } from '../../../autenticacion/dominio/roles.js';
import { crearMiddlewareAutenticacion } from '../../../autenticacion/infraestructura/http/middlewareAutenticacion.js';
import { exigirRol } from '../../../autenticacion/infraestructura/http/middlewareRol.js';

function leerTexto(cuerpo: unknown, campo: string): string | undefined {
  if (typeof cuerpo !== 'object' || cuerpo === null) return undefined;
  const valor = (cuerpo as Record<string, unknown>)[campo];
  return typeof valor === 'string' ? valor : undefined;
}

function leerNumero(cuerpo: unknown, campo: string): number | undefined {
  if (typeof cuerpo !== 'object' || cuerpo === null) return undefined;
  const valor = (cuerpo as Record<string, unknown>)[campo];
  if (valor === undefined || valor === null) return undefined;
  return typeof valor === 'number' ? valor : Number.NaN;
}

export type DependenciasAdministracion = DependenciasRegistro & {
  emisorToken: EmisorToken;
  repositorioAssessments?: RepositorioAssessments;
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
  return router;
}
