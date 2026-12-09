import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import {
  CANTIDAD_PREGUNTAS_MAXIMA,
  LONGITUD_MAXIMA_NOMBRE,
  TIEMPO_LIMITE_MAXIMO_MIN,
  esEnteroPositivo,
} from '../dominio/assessment.js';
import {
  CantidadPreguntasInconsistente,
  NombreAssessmentInvalido,
  PreguntaIncompleta,
  ValoresNumericosInvalidos,
} from '../dominio/errores.js';
import { calcularFaltantes } from '../dominio/completitudAssessment.js';
import { validarDatosCaso, validarDatosPregunta } from './validacionPregunta.js';
import type { AssessmentCompletoCreado, AssessmentCreado, NuevaPreguntaCompleta, RepositorioAssessments } from './puertos.js';

export interface SolicitudAssessment {
  nombre?: string;
  descripcion?: string;
  tiempoLimiteMin?: number;
  cantidadPreguntas?: number;
  preguntas?: readonly SolicitudPreguntaCompleta[];
  creadoPor: string;
}

export interface SolicitudCasoCompleto {
  entrada?: unknown;
  salidaEsperada?: string;
  esOculto?: boolean;
}

export interface SolicitudPreguntaCompleta {
  titulo?: string;
  descripcion?: string;
  puntaje?: number;
  lenguajes?: readonly unknown[];
  casos?: readonly SolicitudCasoCompleto[];
}

export async function crearAssessment(
  solicitud: SolicitudAssessment,
  dependencias: { repositorioAssessments: RepositorioAssessments },
): Promise<AssessmentCreado | AssessmentCompletoCreado> {
  const nombre = solicitud.nombre?.trim() ?? '';
  const descripcion = solicitud.descripcion?.trim() ?? '';
  const { tiempoLimiteMin, cantidadPreguntas, preguntas } = solicitud;
  const completa = preguntas !== undefined;

  const faltantes: string[] = [];
  if (nombre === '') faltantes.push('nombre');
  if (descripcion === '') faltantes.push('descripcion');
  if (tiempoLimiteMin === undefined) faltantes.push('tiempoLimiteMin');
  if (!completa && cantidadPreguntas === undefined) faltantes.push('cantidadPreguntas');
  if (completa && preguntas.length === 0) faltantes.push('preguntas');
  if (faltantes.length > 0) throw new CamposObligatorios(faltantes);

  const invalidos: string[] = [];
  if (!esEnteroPositivo(tiempoLimiteMin, TIEMPO_LIMITE_MAXIMO_MIN)) invalidos.push('tiempoLimiteMin');
  if (cantidadPreguntas !== undefined || !completa) {
    if (!esEnteroPositivo(cantidadPreguntas, CANTIDAD_PREGUNTAS_MAXIMA)) invalidos.push('cantidadPreguntas');
  }
  if (completa && preguntas.length > CANTIDAD_PREGUNTAS_MAXIMA) invalidos.push('preguntas');
  if (invalidos.length > 0) throw new ValoresNumericosInvalidos(invalidos);
  if (nombre.length > LONGITUD_MAXIMA_NOMBRE) throw new NombreAssessmentInvalido(LONGITUD_MAXIMA_NOMBRE);

  if (completa) {
    if (cantidadPreguntas !== undefined && cantidadPreguntas !== preguntas.length) {
      throw new CantidadPreguntasInconsistente(cantidadPreguntas, preguntas.length);
    }
    return dependencias.repositorioAssessments.crearCompleto({
      nombre,
      descripcion,
      tiempoLimiteMin: tiempoLimiteMin as number,
      cantidadPreguntas: preguntas.length,
      creadoPor: solicitud.creadoPor,
      preguntas: validarPreguntas(preguntas),
    });
  }

  return dependencias.repositorioAssessments.crear({
    nombre,
    descripcion,
    tiempoLimiteMin: tiempoLimiteMin as number,
    cantidadPreguntas: cantidadPreguntas as number,
    creadoPor: solicitud.creadoPor,
  });
}

/** Valida todas las preguntas con las reglas existentes y exige RN-002 y al menos un lenguaje, antes de escribir nada. */
function validarPreguntas(preguntas: readonly SolicitudPreguntaCompleta[]): NuevaPreguntaCompleta[] {
  const incompletas: string[] = [];
  const validadas = preguntas.map((pregunta, i) => {
    const datos = validarDatosPregunta(pregunta, { prefijo: `preguntas[${i}].`, lenguajesObligatorios: false });
    const casos = (pregunta.casos ?? []).map((caso, j) => validarDatosCaso(caso, `preguntas[${i}].casos[${j}].`));
    if (datos.lenguajes.length === 0) incompletas.push(`La pregunta ${i + 1} no tiene lenguajes.`);
    return { ...datos, casos };
  });
  const faltantesCasos = calcularFaltantes(
    validadas.length,
    validadas.map((p, i) => ({
      orden: i + 1,
      casosVisibles: p.casos.filter((c) => !c.esOculto).length,
      casosOcultos: p.casos.filter((c) => c.esOculto).length,
    })),
  );
  const faltantes = [...faltantesCasos, ...incompletas].sort(porPregunta);
  if (faltantes.length > 0) throw new PreguntaIncompleta(faltantes);
  return validadas;
}

const numeroDePregunta = (texto: string): number => Number(/^La pregunta (\d+)/.exec(texto)?.[1] ?? 0);
const porPregunta = (a: string, b: string): number => numeroDePregunta(a) - numeroDePregunta(b);
