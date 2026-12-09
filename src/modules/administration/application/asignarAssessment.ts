import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { AsignacionCreada, AsignacionRepository } from './ports.js';

export interface SolicitudAsignacion {
  idAssessment: string;
  idsCandidatos?: readonly unknown[];
}

export async function asignarAssessment(
  solicitud: SolicitudAsignacion,
  dependencies: { asignacionRepository: AsignacionRepository },
): Promise<AsignacionCreada[]> {
  if (!esUuid(solicitud.idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const { idsCandidatos } = solicitud;
  if (idsCandidatos === undefined || idsCandidatos.length === 0) throw new CamposObligatorios(['idsCandidatos']);
  const candidatos: string[] = [];
  for (const id of idsCandidatos) {
    if (typeof id !== 'string' || !esUuid(id)) throw new IdentificadorInvalido('idsCandidatos');
    if (!candidatos.includes(id)) candidatos.push(id);
  }
  return dependencies.asignacionRepository.asignar(solicitud.idAssessment, candidatos);
}
