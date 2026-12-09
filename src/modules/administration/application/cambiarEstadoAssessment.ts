import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { AssessmentCreado, AssessmentRepository } from './ports.js';

export async function cambiarEstadoAssessment(
  solicitud: { idAssessment: string; activo?: boolean },
  dependencies: { assessmentRepository: AssessmentRepository },
): Promise<AssessmentCreado> {
  if (!esUuid(solicitud.idAssessment)) throw new IdentificadorInvalido('idAssessment');
  if (typeof solicitud.activo !== 'boolean') throw new CamposObligatorios(['activo']);
  return dependencies.assessmentRepository.cambiarEstado(solicitud.idAssessment, solicitud.activo);
}
