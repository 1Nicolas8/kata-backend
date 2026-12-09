import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import { Lenguaje } from '../../calificacion/dominio/catalogos.js';
import { esEnteroPositivo } from '../dominio/assessment.js';
import {
  LenguajeNoPermitido,
  PlantillaDemasiadoLarga,
  PlantillaInvalida,
  TituloPreguntaInvalido,
  ValoresNumericosInvalidos,
} from '../dominio/errores.js';
import { LONGITUD_MAXIMA_PLANTILLA, LONGITUD_MAXIMA_TITULO, PUNTAJE_MAXIMO } from '../dominio/pregunta.js';
import type { LenguajePregunta, NuevoCasoDePregunta } from './puertos.js';

export interface DatosPreguntaSolicitados {
  titulo?: string;
  descripcion?: string;
  puntaje?: number;
  lenguajes?: readonly unknown[];
}

export interface DatosPreguntaValidados {
  titulo: string;
  descripcion: string;
  puntaje: number;
  lenguajes: LenguajePregunta[];
}

export interface DatosCasoSolicitados {
  entrada?: unknown;
  salidaEsperada?: string;
  esOculto?: boolean;
}

const lenguajesDelCatalogo: readonly unknown[] = Object.values(Lenguaje);

function leerIdLenguaje(elemento: unknown): unknown {
  if (typeof elemento !== 'object' || elemento === null || Array.isArray(elemento)) return undefined;
  return (elemento as Record<string, unknown>)['id'];
}

function normalizarLenguajes(lenguajes: readonly unknown[]): LenguajePregunta[] {
  const ids = lenguajes.map(leerIdLenguaje);
  if (!ids.every((id) => lenguajesDelCatalogo.includes(id))) throw new LenguajeNoPermitido();
  const resultado = new Map<number, LenguajePregunta>();
  lenguajes.forEach((elemento, i) => {
    const plantilla = (elemento as Record<string, unknown>)['plantillaCodigo'];
    if (plantilla !== undefined && plantilla !== null) {
      if (typeof plantilla !== 'string') throw new PlantillaInvalida();
      if (plantilla.length > LONGITUD_MAXIMA_PLANTILLA) throw new PlantillaDemasiadoLarga(LONGITUD_MAXIMA_PLANTILLA);
    }
    const id = ids[i] as number;
    if (!resultado.has(id)) resultado.set(id, { id, plantillaCodigo: (plantilla as string | null | undefined) ?? null });
  });
  return [...resultado.values()];
}

/**
 * Reglas de dominio de una pregunta, compartidas por la creación individual y la creación completa.
 * `prefijo` antepone la posición de la pregunta a los campos faltantes; con `lenguajesObligatorios`
 * en falso, una lista de lenguajes vacía no se reporta aquí.
 */
export function validarDatosPregunta(
  datos: DatosPreguntaSolicitados,
  opciones: { prefijo?: string; lenguajesObligatorios?: boolean } = {},
): DatosPreguntaValidados {
  const { prefijo = '', lenguajesObligatorios = true } = opciones;
  const titulo = datos.titulo?.trim() ?? '';
  const descripcion = datos.descripcion?.trim() ?? '';
  const { puntaje, lenguajes } = datos;

  const faltantes: string[] = [];
  if (titulo === '') faltantes.push(`${prefijo}titulo`);
  if (descripcion === '') faltantes.push(`${prefijo}descripcion`);
  if (puntaje === undefined) faltantes.push(`${prefijo}puntaje`);
  if (lenguajesObligatorios && (lenguajes === undefined || lenguajes.length === 0)) faltantes.push(`${prefijo}lenguajes`);
  if (faltantes.length > 0) throw new CamposObligatorios(faltantes);

  if (!esEnteroPositivo(puntaje, PUNTAJE_MAXIMO)) throw new ValoresNumericosInvalidos([`${prefijo}puntaje`]);
  if (titulo.length > LONGITUD_MAXIMA_TITULO) throw new TituloPreguntaInvalido(LONGITUD_MAXIMA_TITULO);
  return { titulo, descripcion, puntaje: puntaje as number, lenguajes: normalizarLenguajes(lenguajes ?? []) };
}

/** Reglas de dominio de un caso de prueba, compartidas por el registro individual y la creación completa. */
export function validarDatosCaso(datos: DatosCasoSolicitados, prefijo = ''): NuevoCasoDePregunta {
  const { entrada, salidaEsperada, esOculto } = datos;
  const faltantes: string[] = [];
  if (entrada !== undefined && entrada !== null && typeof entrada !== 'string') faltantes.push(`${prefijo}entrada`);
  if (salidaEsperada === undefined || salidaEsperada.trim() === '') faltantes.push(`${prefijo}salidaEsperada`);
  if (esOculto === undefined) faltantes.push(`${prefijo}esOculto`);
  if (faltantes.length > 0) throw new CamposObligatorios(faltantes);
  return { entrada: (entrada as string | null | undefined) ?? '', salidaEsperada: salidaEsperada as string, esOculto: esOculto as boolean };
}
