import { IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { AssessmentCreado, AssessmentRepository } from './ports.js';
import { validarDatosAssessment, type DatosAssessmentSolicitados } from './validacionAssessment.js';

export interface SolicitudEdicionAssessment extends DatosAssessmentSolicitados {
  idAssessment: string;
}

export async function editarAssessment(
  solicitud: SolicitudEdicionAssessment,
  dependencies: { assessmentRepository: AssessmentRepository },
): Promise<AssessmentCreado> {
  if (!esUuid(solicitud.idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const datos = validarDatosAssessment(solicitud);
  return dependencies.assessmentRepository.actualizar(solicitud.idAssessment, datos);
}
