import { IdentificadorInvalido } from '../dominio/errores.js';
import { esUuid } from '../dominio/identificador.js';
import type { PreguntaCreada, RepositorioPreguntas } from './puertos.js';
import { validarDatosPregunta } from './validacionPregunta.js';

export interface SolicitudPregunta {
  idAssessment: string;
  titulo?: string;
  descripcion?: string;
  puntaje?: number;
  /** Lista de `{ id, plantillaCodigo? }`; se valida en el dominio. */
  lenguajes?: readonly unknown[];
}

export async function crearPregunta(
  solicitud: SolicitudPregunta,
  dependencias: { repositorioPreguntas: RepositorioPreguntas },
): Promise<PreguntaCreada> {
  if (!esUuid(solicitud.idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const datos = validarDatosPregunta(solicitud);
  return dependencias.repositorioPreguntas.crear({ idAssessment: solicitud.idAssessment, ...datos });
}
