import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import { IdentificadorInvalido } from '../dominio/errores.js';
import { esUuid } from '../dominio/identificador.js';
import type { AsignacionCreada, RepositorioAsignaciones } from './puertos.js';

export interface SolicitudAsignacion {
  idAssessment: string;
  idsCandidatos?: readonly unknown[];
}

export async function asignarAssessment(
  solicitud: SolicitudAsignacion,
  dependencias: { repositorioAsignaciones: RepositorioAsignaciones },
): Promise<AsignacionCreada[]> {
  if (!esUuid(solicitud.idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const { idsCandidatos } = solicitud;
  if (idsCandidatos === undefined || idsCandidatos.length === 0) throw new CamposObligatorios(['idsCandidatos']);
  const candidatos: string[] = [];
  for (const id of idsCandidatos) {
    if (typeof id !== 'string' || !esUuid(id)) throw new IdentificadorInvalido('idsCandidatos');
    if (!candidatos.includes(id)) candidatos.push(id);
  }
  return dependencias.repositorioAsignaciones.asignar(solicitud.idAssessment, candidatos);
}
