import type { CandidatoEstado, CuentaRepository } from '../../authentication/application/ports.js';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { CandidatoIndividualNoEncontrado, IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';

export async function cambiarEstadoCandidato(
  solicitud: { idCandidato: string; activo?: boolean },
  dependencies: { cuentaRepository: CuentaRepository },
): Promise<CandidatoEstado> {
  if (!esUuid(solicitud.idCandidato)) throw new IdentificadorInvalido('idCandidato');
  if (typeof solicitud.activo !== 'boolean') throw new CamposObligatorios(['activo']);
  const candidato = await dependencies.cuentaRepository.cambiarEstadoCandidato(solicitud.idCandidato, solicitud.activo);
  if (candidato === null) throw new CandidatoIndividualNoEncontrado();
  return candidato;
}
