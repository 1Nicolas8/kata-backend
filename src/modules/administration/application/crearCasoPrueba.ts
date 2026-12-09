import { IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { CasoPruebaCreado, CasoPruebaRepository } from './ports.js';
import { validarDatosCaso } from './validacionPregunta.js';

export interface SolicitudCasoPrueba {
  idPregunta: string;
  entrada?: string;
  salidaEsperada?: string;
  esOculto?: boolean;
}

export async function crearCasoPrueba(
  solicitud: SolicitudCasoPrueba,
  dependencies: { casoPruebaRepository: CasoPruebaRepository },
): Promise<CasoPruebaCreado> {
  if (!esUuid(solicitud.idPregunta)) throw new IdentificadorInvalido('idPregunta');
  const caso = validarDatosCaso(solicitud);
  return dependencies.casoPruebaRepository.crear({ idPregunta: solicitud.idPregunta, ...caso });
}
