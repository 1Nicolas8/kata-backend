import { IdentificadorInvalido } from '../dominio/errores.js';
import { esUuid } from '../dominio/identificador.js';
import type { CasoPruebaCreado, RepositorioCasosPrueba } from './puertos.js';
import { validarDatosCaso } from './validacionPregunta.js';

export interface SolicitudCasoPrueba {
  idPregunta: string;
  entrada?: string;
  salidaEsperada?: string;
  esOculto?: boolean;
}

export async function crearCasoPrueba(
  solicitud: SolicitudCasoPrueba,
  dependencias: { repositorioCasosPrueba: RepositorioCasosPrueba },
): Promise<CasoPruebaCreado> {
  if (!esUuid(solicitud.idPregunta)) throw new IdentificadorInvalido('idPregunta');
  const caso = validarDatosCaso(solicitud);
  return dependencias.repositorioCasosPrueba.crear({ idPregunta: solicitud.idPregunta, ...caso });
}
