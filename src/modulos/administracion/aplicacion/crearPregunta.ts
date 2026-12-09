import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import { Lenguaje } from '../../calificacion/dominio/catalogos.js';
import { esEnteroPositivo } from '../dominio/assessment.js';
import {
  IdentificadorInvalido,
  LenguajeNoPermitido,
  TituloPreguntaInvalido,
  ValoresNumericosInvalidos,
} from '../dominio/errores.js';
import { esUuid } from '../dominio/identificador.js';
import { LONGITUD_MAXIMA_TITULO, PUNTAJE_MAXIMO } from '../dominio/pregunta.js';
import type { PreguntaCreada, RepositorioPreguntas } from './puertos.js';

export interface SolicitudPregunta {
  idAssessment: string;
  titulo?: string;
  descripcion?: string;
  puntaje?: number;
  lenguajes?: readonly unknown[];
}

const lenguajesDelCatalogo: readonly unknown[] = Object.values(Lenguaje);

export async function crearPregunta(
  solicitud: SolicitudPregunta,
  dependencias: { repositorioPreguntas: RepositorioPreguntas },
): Promise<PreguntaCreada> {
  if (!esUuid(solicitud.idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const titulo = solicitud.titulo?.trim() ?? '';
  const descripcion = solicitud.descripcion?.trim() ?? '';
  const { puntaje, lenguajes } = solicitud;

  const faltantes: string[] = [];
  if (titulo === '') faltantes.push('titulo');
  if (descripcion === '') faltantes.push('descripcion');
  if (puntaje === undefined) faltantes.push('puntaje');
  if (lenguajes === undefined || lenguajes.length === 0) faltantes.push('lenguajes');
  if (faltantes.length > 0) throw new CamposObligatorios(faltantes);

  if (!esEnteroPositivo(puntaje, PUNTAJE_MAXIMO)) throw new ValoresNumericosInvalidos(['puntaje']);
  if (titulo.length > LONGITUD_MAXIMA_TITULO) throw new TituloPreguntaInvalido(LONGITUD_MAXIMA_TITULO);
  const seleccionados = lenguajes as readonly unknown[];
  if (!seleccionados.every((l) => lenguajesDelCatalogo.includes(l))) throw new LenguajeNoPermitido();

  return dependencias.repositorioPreguntas.crear({
    idAssessment: solicitud.idAssessment,
    titulo,
    descripcion,
    puntaje: puntaje as number,
    lenguajes: [...new Set(seleccionados as readonly number[])],
  });
}
