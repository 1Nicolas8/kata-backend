import type { RequestHandler, Router } from 'express';
import { CamposObligatorios } from '../../../autenticacion/dominio/errores.js';
import { crearCasoPrueba } from '../../aplicacion/crearCasoPrueba.js';
import { crearPregunta } from '../../aplicacion/crearPregunta.js';
import type { RepositorioCasosPrueba, RepositorioPreguntas } from '../../aplicacion/puertos.js';
import { leerBooleano, leerLista, leerNumero, leerTexto } from './lecturaCuerpo.js';

export function registrarRutasPreguntas(
  router: Router,
  dependencias: {
    repositorioPreguntas?: RepositorioPreguntas;
    repositorioCasosPrueba?: RepositorioCasosPrueba;
  },
  protecciones: readonly RequestHandler[],
): void {
  const { repositorioPreguntas, repositorioCasosPrueba } = dependencias;
  if (repositorioPreguntas !== undefined) {
    router.post('/assessments/:idAssessment/preguntas', ...protecciones, async (req, res, next) => {
      try {
        const creada = await crearPregunta(
          {
            idAssessment: String(req.params['idAssessment']),
            titulo: leerTexto(req.body, 'titulo'),
            descripcion: leerTexto(req.body, 'descripcion'),
            puntaje: leerNumero(req.body, 'puntaje'),
            lenguajes: leerLista(req.body, 'lenguajes'),
          },
          { repositorioPreguntas },
        );
        res.status(201).json(creada);
      } catch (error) {
        next(error);
      }
    });
  }
  if (repositorioCasosPrueba !== undefined) {
    router.post('/preguntas/:idPregunta/casos-prueba', ...protecciones, async (req, res, next) => {
      try {
        const entrada = leerTexto(req.body, 'entrada');
        const entradaPresente =
          typeof req.body === 'object' && req.body !== null && (req.body as Record<string, unknown>)['entrada'] != null;
        if (entradaPresente && entrada === undefined) throw new CamposObligatorios(['entrada']);
        const creado = await crearCasoPrueba(
          {
            idPregunta: String(req.params['idPregunta']),
            entrada,
            salidaEsperada: leerTexto(req.body, 'salidaEsperada'),
            esOculto: leerBooleano(req.body, 'esOculto'),
          },
          { repositorioCasosPrueba },
        );
        res.status(201).json(creado);
      } catch (error) {
        next(error);
      }
    });
  }
}
