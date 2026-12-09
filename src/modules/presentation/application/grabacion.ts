import { IdentificadorInvalido } from '../../administration/domain/errors.js';
import { esUuid } from '../../administration/domain/identifier.js';
import { EstadoAsignacion } from '../domain/estadoAsignacion.js';
import { AsignacionNoEncontrada, AssessmentFinalizado, AssessmentNoIniciado, GrabacionNoAceptada, UrlGrabacionInvalida } from '../domain/errors.js';
import { esUrlGrabacionValida, type ConfiguracionGrabacion } from '../domain/grabacion.js';
import type { PresentacionRepository } from './ports.js';

export type ConfiguracionGrabacionPublica = { habilitada: false } | { habilitada: true; host: string; token: string };

export function obtenerConfiguracionGrabacion(configuracion: ConfiguracionGrabacion | null | undefined): ConfiguracionGrabacionPublica {
  if (configuracion === null || configuracion === undefined) return { habilitada: false };
  return { habilitada: true, host: configuracion.host, token: configuracion.token };
}

export interface GrabacionDependencies {
  presentacionRepository: PresentacionRepository;
  configuracionGrabacion: ConfiguracionGrabacion | null | undefined;
}

export async function guardarUrlGrabacion(
  solicitud: { idAsignacion: string; idCandidato: string; url: string | undefined },
  { presentacionRepository, configuracionGrabacion }: GrabacionDependencies,
): Promise<void> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  const { url } = solicitud;
  if (url === undefined || !configuracionGrabacion || !esUrlGrabacionValida(url, configuracionGrabacion.host)) {
    throw new UrlGrabacionInvalida();
  }
  const asignacion = await presentacionRepository.buscarAsignacion(solicitud.idAsignacion, solicitud.idCandidato);
  if (asignacion === null) throw new AsignacionNoEncontrada();
  if (asignacion.idEstado === EstadoAsignacion.Finalizada) throw new AssessmentFinalizado();
  if (asignacion.idEstado === EstadoAsignacion.Pendiente) throw new AssessmentNoIniciado();
  if (!asignacion.grabacionAceptada) throw new GrabacionNoAceptada();
  await presentacionRepository.guardarUrlGrabacion(solicitud.idAsignacion, solicitud.idCandidato, url);
}
