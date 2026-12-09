import { IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { AssessmentRepository } from './ports.js';

export async function eliminarAssessment(
  solicitud: { idAssessment: string },
  dependencies: { assessmentRepository: AssessmentRepository },
): Promise<void> {
  if (!esUuid(solicitud.idAssessment)) throw new IdentificadorInvalido('idAssessment');
  await dependencies.assessmentRepository.eliminar(solicitud.idAssessment);
}
