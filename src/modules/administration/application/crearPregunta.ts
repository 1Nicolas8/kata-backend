import { IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { PreguntaCreada, PreguntaRepository } from './ports.js';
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
  dependencies: { preguntaRepository: PreguntaRepository },
): Promise<PreguntaCreada> {
  if (!esUuid(solicitud.idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const datos = validarDatosPregunta(solicitud);
  return dependencies.preguntaRepository.crear({ idAssessment: solicitud.idAssessment, ...datos });
}
