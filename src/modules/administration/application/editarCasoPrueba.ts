import { IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { CasoPruebaCreado, CasoPruebaRepository } from './ports.js';
import { validarDatosCaso, type DatosCasoSolicitados } from './validacionPregunta.js';

export interface SolicitudEdicionCaso extends DatosCasoSolicitados {
  idCaso: string;
}

export async function editarCasoPrueba(
  solicitud: SolicitudEdicionCaso,
  dependencies: { casoPruebaRepository: CasoPruebaRepository },
): Promise<CasoPruebaCreado> {
  if (!esUuid(solicitud.idCaso)) throw new IdentificadorInvalido('idCaso');
  return dependencies.casoPruebaRepository.actualizar(solicitud.idCaso, validarDatosCaso(solicitud));
}

export async function eliminarCasoPrueba(
  solicitud: { idCaso: string },
  dependencies: { casoPruebaRepository: CasoPruebaRepository },
): Promise<void> {
  if (!esUuid(solicitud.idCaso)) throw new IdentificadorInvalido('idCaso');
  await dependencies.casoPruebaRepository.eliminar(solicitud.idCaso);
}
