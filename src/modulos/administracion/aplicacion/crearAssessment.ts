import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import {
  CANTIDAD_PREGUNTAS_MAXIMA,
  LONGITUD_MAXIMA_NOMBRE,
  TIEMPO_LIMITE_MAXIMO_MIN,
  esEnteroPositivo,
} from '../dominio/assessment.js';
import { NombreAssessmentInvalido, ValoresNumericosInvalidos } from '../dominio/errores.js';
import type { AssessmentCreado, RepositorioAssessments } from './puertos.js';

export interface SolicitudAssessment {
  nombre?: string;
  descripcion?: string;
  tiempoLimiteMin?: number;
  cantidadPreguntas?: number;
  creadoPor: string;
}

export async function crearAssessment(
  solicitud: SolicitudAssessment,
  dependencias: { repositorioAssessments: RepositorioAssessments },
): Promise<AssessmentCreado> {
  const nombre = solicitud.nombre?.trim() ?? '';
  const descripcion = solicitud.descripcion?.trim() ?? '';
  const { tiempoLimiteMin, cantidadPreguntas } = solicitud;

  const faltantes: string[] = [];
  if (nombre === '') faltantes.push('nombre');
  if (descripcion === '') faltantes.push('descripcion');
  if (tiempoLimiteMin === undefined) faltantes.push('tiempoLimiteMin');
  if (cantidadPreguntas === undefined) faltantes.push('cantidadPreguntas');
  if (faltantes.length > 0) throw new CamposObligatorios(faltantes);

  const invalidos: string[] = [];
  if (!esEnteroPositivo(tiempoLimiteMin, TIEMPO_LIMITE_MAXIMO_MIN)) invalidos.push('tiempoLimiteMin');
  if (!esEnteroPositivo(cantidadPreguntas, CANTIDAD_PREGUNTAS_MAXIMA)) invalidos.push('cantidadPreguntas');
  if (invalidos.length > 0) throw new ValoresNumericosInvalidos(invalidos);
  if (nombre.length > LONGITUD_MAXIMA_NOMBRE) throw new NombreAssessmentInvalido(LONGITUD_MAXIMA_NOMBRE);

  return dependencias.repositorioAssessments.crear({
    nombre,
    descripcion,
    tiempoLimiteMin: tiempoLimiteMin as number,
    cantidadPreguntas: cantidadPreguntas as number,
    creadoPor: solicitud.creadoPor,
  });
}
