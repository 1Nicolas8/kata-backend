import { IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { PreguntaCreada, PreguntaRepository } from './ports.js';
import { validarDatosPregunta, type DatosPreguntaSolicitados } from './validacionPregunta.js';

export interface SolicitudEdicionPregunta extends DatosPreguntaSolicitados {
  idPregunta: string;
}

export async function editarPregunta(
  solicitud: SolicitudEdicionPregunta,
  dependencies: { preguntaRepository: PreguntaRepository },
): Promise<PreguntaCreada> {
  if (!esUuid(solicitud.idPregunta)) throw new IdentificadorInvalido('idPregunta');
  const datos = validarDatosPregunta(solicitud);
  return dependencies.preguntaRepository.actualizar(solicitud.idPregunta, datos);
}

export async function eliminarPregunta(
  solicitud: { idPregunta: string },
  dependencies: { preguntaRepository: PreguntaRepository },
): Promise<void> {
  if (!esUuid(solicitud.idPregunta)) throw new IdentificadorInvalido('idPregunta');
  await dependencies.preguntaRepository.eliminar(solicitud.idPregunta);
}
