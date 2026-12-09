import { TiempoAgotado } from '../domain/errors.js';
import {
  cargarAsignacionVigente,
  finalizarPorTiempo,
  type PresentacionDependencies,
  type SolicitudAsignacionPropia,
} from './detalleAssessment.js';

/** Rechaza ejecutar o enviar código cuando el assessment no está En curso o su tiempo se agotó; si procede, devuelve los datos del cronómetro. */
export async function validarAccionEnTiempo(
  solicitud: SolicitudAsignacionPropia,
  dependencies: PresentacionDependencies,
): Promise<{ fechaInicio: Date; tiempoLimiteMin: number }> {
  const { asignacion, fechaInicio, tiempoRestanteSegundos } = await cargarAsignacionVigente(solicitud, dependencies);
  if (tiempoRestanteSegundos > 0) return { fechaInicio, tiempoLimiteMin: asignacion.tiempoLimiteMin };
  await finalizarPorTiempo(asignacion, fechaInicio, solicitud.idCandidato, dependencies.presentacionRepository);
  throw new TiempoAgotado();
}
