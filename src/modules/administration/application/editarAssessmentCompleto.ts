import { CamposObligatorios } from '../../authentication/domain/errors.js';
import {
  CANTIDAD_PREGUNTAS_MAXIMA,
  LONGITUD_MAXIMA_NOMBRE,
  TIEMPO_LIMITE_MAXIMO_MIN,
  esEnteroPositivo,
} from '../domain/assessment.js';
import { calcularFaltantes } from '../domain/completitudAssessment.js';
import {
  AssessmentNoEncontrado,
  IdentificadorInvalido,
  NombreAssessmentInvalido,
  ValoresNumericosInvalidos,
} from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import { validarPreguntas, type SolicitudCasoCompleto, type SolicitudPreguntaCompleta } from './crearAssessment.js';
import type {
  ActualizacionAssessmentCompleto,
  AdministradorConsultasRepository,
  AssessmentDetalle,
  AssessmentRepository,
  PreguntaEditable,
} from './ports.js';

export interface SolicitudCasoEditable extends SolicitudCasoCompleto {
  id?: string;
}

export interface SolicitudPreguntaEditable extends SolicitudPreguntaCompleta {
  id?: string;
  casos?: readonly SolicitudCasoEditable[];
}

export interface SolicitudEdicionCompleta {
  idAssessment: string;
  nombre?: string;
  descripcion?: string;
  tiempoLimiteMin?: number;
  preguntas?: readonly SolicitudPreguntaEditable[];
}

export async function editarAssessmentCompleto(
  solicitud: SolicitudEdicionCompleta,
  dependencies: { assessmentRepository: AssessmentRepository; consultasRepository: AdministradorConsultasRepository },
): Promise<AssessmentDetalle> {
  const { idAssessment } = solicitud;
  if (!esUuid(idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const datos = validarSolicitud(solicitud);
  await dependencies.assessmentRepository.actualizarCompleto(idAssessment, datos);

  const detalle = await dependencies.consultasRepository.obtenerAssessment(idAssessment);
  if (detalle === null) throw new AssessmentNoEncontrado();
  const faltantes = calcularFaltantes(
    detalle.cantidadPreguntas,
    detalle.preguntas.map((p) => ({
      orden: p.orden,
      casosVisibles: p.casos.filter((c) => !c.esOculto).length,
      casosOcultos: p.casos.filter((c) => c.esOculto).length,
    })),
  );
  return { ...detalle, faltantes };
}

function validarSolicitud(solicitud: SolicitudEdicionCompleta): ActualizacionAssessmentCompleto {
  const nombre = solicitud.nombre?.trim() ?? '';
  const descripcion = solicitud.descripcion?.trim() ?? '';
  const { tiempoLimiteMin, preguntas } = solicitud;

  const faltantes: string[] = [];
  if (nombre === '') faltantes.push('nombre');
  if (descripcion === '') faltantes.push('descripcion');
  if (tiempoLimiteMin === undefined) faltantes.push('tiempoLimiteMin');
  if (preguntas?.length === 0) faltantes.push('preguntas');
  if (faltantes.length > 0) throw new CamposObligatorios(faltantes);

  const invalidos: string[] = [];
  if (!esEnteroPositivo(tiempoLimiteMin, TIEMPO_LIMITE_MAXIMO_MIN)) invalidos.push('tiempoLimiteMin');
  if (preguntas !== undefined && preguntas.length > CANTIDAD_PREGUNTAS_MAXIMA) invalidos.push('preguntas');
  if (invalidos.length > 0) throw new ValoresNumericosInvalidos(invalidos);
  if (nombre.length > LONGITUD_MAXIMA_NOMBRE) throw new NombreAssessmentInvalido(LONGITUD_MAXIMA_NOMBRE);

  const base = { nombre, descripcion, tiempoLimiteMin: tiempoLimiteMin as number };
  if (preguntas === undefined) return base;
  validarIdentificadores(preguntas);
  const validadas = validarPreguntas(preguntas);
  return { ...base, preguntas: validadas.map((pregunta, i): PreguntaEditable => conIdentificadores(pregunta, preguntas[i]!)) };
}

function conIdentificadores(pregunta: ReturnType<typeof validarPreguntas>[number], origen: SolicitudPreguntaEditable): PreguntaEditable {
  const casos = pregunta.casos.map((caso, j) => {
    const id = origen.casos?.[j]?.id;
    return id === undefined ? caso : { id, ...caso };
  });
  return origen.id === undefined ? { ...pregunta, casos } : { id: origen.id, ...pregunta, casos };
}

/** Los ids enviados deben ser UUID y no repetirse (entre preguntas, ni entre los casos de una pregunta). */
function validarIdentificadores(preguntas: readonly SolicitudPreguntaEditable[]): void {
  const vistas = new Set<string>();
  preguntas.forEach((pregunta, i) => {
    verificar(pregunta.id, `preguntas[${i}].id`, vistas);
    const vistos = new Set<string>();
    pregunta.casos?.forEach((caso, j) => verificar(caso.id, `preguntas[${i}].casos[${j}].id`, vistos));
  });
}

function verificar(id: string | undefined, campo: string, vistos: Set<string>): void {
  if (id === undefined) return;
  if (typeof id !== 'string' || !esUuid(id) || vistos.has(id)) throw new IdentificadorInvalido(campo);
  vistos.add(id);
}
