import { TiempoAgotado } from '../dominio/errores.js';
import {
  cargarAsignacionVigente,
  finalizarPorTiempo,
  type DependenciasPresentacion,
  type SolicitudAsignacionPropia,
} from './detalleAssessment.js';

/** Rechaza ejecutar o enviar código cuando el assessment no está En curso o su tiempo se agotó. */
export async function validarAccionEnTiempo(
  solicitud: SolicitudAsignacionPropia,
  dependencias: DependenciasPresentacion,
): Promise<void> {
  const { asignacion, fechaInicio, tiempoRestanteSegundos } = await cargarAsignacionVigente(solicitud, dependencias);
  if (tiempoRestanteSegundos > 0) return;
  await finalizarPorTiempo(asignacion, fechaInicio, solicitud.idCandidato, dependencias.repositorioPresentacion);
  throw new TiempoAgotado();
}
