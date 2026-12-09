import type { RequestHandler, Router } from 'express';
import { CamposObligatorios } from '../../../authentication/domain/errors.js';
import { crearCasoPrueba } from '../../application/crearCasoPrueba.js';
import { crearPregunta } from '../../application/crearPregunta.js';
import { editarCasoPrueba, eliminarCasoPrueba } from '../../application/editarCasoPrueba.js';
import { editarPregunta, eliminarPregunta } from '../../application/editarPregunta.js';
import type { CasoPruebaRepository, PreguntaRepository } from '../../application/ports.js';
import { leerBooleano, leerLista, leerNumero, leerTexto } from './bodyReader.js';

export function registerPreguntasRoutes(
  router: Router,
  dependencies: {
    preguntaRepository?: PreguntaRepository;
    casoPruebaRepository?: CasoPruebaRepository;
  },
  protecciones: readonly RequestHandler[],
): void {
  const { preguntaRepository, casoPruebaRepository } = dependencies;
  if (preguntaRepository !== undefined) {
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
          { preguntaRepository },
        );
        res.status(201).json(creada);
      } catch (error) {
        next(error);
      }
    });
    router.put('/preguntas/:idPregunta', ...protecciones, async (req, res, next) => {
      try {
        const actualizada = await editarPregunta(
          {
            idPregunta: String(req.params['idPregunta']),
            titulo: leerTexto(req.body, 'titulo'),
            descripcion: leerTexto(req.body, 'descripcion'),
            puntaje: leerNumero(req.body, 'puntaje'),
            lenguajes: leerLista(req.body, 'lenguajes'),
          },
          { preguntaRepository },
        );
        res.json(actualizada);
      } catch (error) {
        next(error);
      }
    });
    router.delete('/preguntas/:idPregunta', ...protecciones, async (req, res, next) => {
      try {
        await eliminarPregunta({ idPregunta: String(req.params['idPregunta']) }, { preguntaRepository });
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    });
  }
  if (casoPruebaRepository !== undefined) {
    router.post('/preguntas/:idPregunta/casos-prueba', ...protecciones, async (req, res, next) => {
      try {
        const entrada = leerEntrada(req.body);
        const creado = await crearCasoPrueba(
          {
            idPregunta: String(req.params['idPregunta']),
            entrada,
            salidaEsperada: leerTexto(req.body, 'salidaEsperada'),
            esOculto: leerBooleano(req.body, 'esOculto'),
          },
          { casoPruebaRepository },
        );
        res.status(201).json(creado);
      } catch (error) {
        next(error);
      }
    });
    router.put('/casos-prueba/:idCaso', ...protecciones, async (req, res, next) => {
      try {
        const actualizado = await editarCasoPrueba(
          {
            idCaso: String(req.params['idCaso']),
            entrada: leerEntrada(req.body),
            salidaEsperada: leerTexto(req.body, 'salidaEsperada'),
            esOculto: leerBooleano(req.body, 'esOculto'),
          },
          { casoPruebaRepository },
        );
        res.json(actualizado);
      } catch (error) {
        next(error);
      }
    });
    router.delete('/casos-prueba/:idCaso', ...protecciones, async (req, res, next) => {
      try {
        await eliminarCasoPrueba({ idCaso: String(req.params['idCaso']) }, { casoPruebaRepository });
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    });
  }
}

/** `entrada` es opcional, pero si viene con un valor que no es texto no es válida. */
function leerEntrada(cuerpo: unknown): string | undefined {
  const entrada = leerTexto(cuerpo, 'entrada');
  const presente = typeof cuerpo === 'object' && cuerpo !== null && (cuerpo as Record<string, unknown>)['entrada'] != null;
  if (presente && entrada === undefined) throw new CamposObligatorios(['entrada']);
  return entrada;
}
