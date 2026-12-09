import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import { IdentificadorInvalido } from '../dominio/errores.js';
import { esUuid } from '../dominio/identificador.js';
import type { CasoPruebaCreado, RepositorioCasosPrueba } from './puertos.js';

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
  const { salidaEsperada, esOculto } = solicitud;

  const faltantes: string[] = [];
  if (salidaEsperada === undefined || salidaEsperada.trim() === '') faltantes.push('salidaEsperada');
  if (esOculto === undefined) faltantes.push('esOculto');
  if (faltantes.length > 0) throw new CamposObligatorios(faltantes);

  return dependencias.repositorioCasosPrueba.crear({
    idPregunta: solicitud.idPregunta,
    entrada: solicitud.entrada ?? '',
    salidaEsperada: salidaEsperada as string,
    esOculto: esOculto as boolean,
  });
}
