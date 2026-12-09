import { CamposObligatorios } from '../../authentication/domain/errors.js';
import {
  CANTIDAD_PREGUNTAS_MAXIMA,
  LONGITUD_MAXIMA_NOMBRE,
  TIEMPO_LIMITE_MAXIMO_MIN,
  esEnteroPositivo,
} from '../domain/assessment.js';
import { NombreAssessmentInvalido, ValoresNumericosInvalidos } from '../domain/errors.js';
import type { DatosAssessmentEditable } from './ports.js';

export interface DatosAssessmentSolicitados {
  nombre?: string;
  descripcion?: string;
  tiempoLimiteMin?: number;
  cantidadPreguntas?: number;
}

/** Mismas reglas de la creación: obligatorios, enteros mayores que cero dentro de sus máximos y nombre acotado. */
export function validarDatosAssessment(datos: DatosAssessmentSolicitados): DatosAssessmentEditable {
  const nombre = datos.nombre?.trim() ?? '';
  const descripcion = datos.descripcion?.trim() ?? '';
  const { tiempoLimiteMin, cantidadPreguntas } = datos;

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
  return { nombre, descripcion, tiempoLimiteMin: tiempoLimiteMin as number, cantidadPreguntas: cantidadPreguntas as number };
}
