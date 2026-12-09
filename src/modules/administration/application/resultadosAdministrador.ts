import { nombreEstado } from '../../presentation/domain/estadoAsignacion.js';
import { AsignacionNoEncontrada, PreguntaNoEncontradaEnAsignacion } from '../../presentation/domain/errors.js';
import { finalizarVencidos, type CierreAutomaticoDependencies } from '../../presentation/application/finalizarVencidos.js';
import { nombreLenguaje, nombresEstadoEnvio, type IdEstadoEnvio } from '../../grading/domain/catalogs.js';
import { EnvioNoEncontrado, IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type { CasoEnvioDetalle, ResultadoAsignacionFila, ResultadosAdministradorRepository } from './ports.js';

export type ResultadosAdministradorDependencies = CierreAutomaticoDependencies & {
  resultadosRepository: ResultadosAdministradorRepository;
};

export interface ResultadoAsignacion {
  idAsignacion: string;
  candidato: { id: string; nombre: string; correo: string };
  assessment: { id: string; nombre: string };
  estado: string;
  puntajeObtenido: number;
  puntajeMaximo: number;
  tiempoConsumidoSegundos: number;
  fechaFin: string | null;
  grabacion: { aceptadaEn: string | null; url: string | null };
}

export interface ResultadoPreguntaAdministrador {
  id: string;
  titulo: string;
  orden: number;
  puntajeMaximo: number;
  lenguaje: { id: number; nombre: string } | null;
  casosExitosos: number;
  casosTotales: number;
  puntajeObtenido: number;
  cantidadEnvios: number;
  sinEnvios: boolean;
}

export interface EnvioHistorial {
  id: string;
  fechaEnvio: string;
  lenguaje: { id: number; nombre: string };
  estado: string;
  casosExitosos: number;
  casosTotales: number;
  puntajeObtenido: number;
  esCalificado: boolean;
}

export interface EnvioDetalle {
  id: string;
  idAsignacion: string;
  idPregunta: string;
  codigoFuente: string;
  lenguaje: { id: number; nombre: string };
  fechaEnvio: string;
  estado: string;
  salidaCompilacion: string | null;
  casosExitosos: number;
  casosTotales: number;
  puntajeObtenido: number;
  casos: CasoEnvioDetalle[];
}

const lenguaje = (id: number) => ({ id, nombre: nombreLenguaje(id) });
const estadoEnvio = (id: number): string => nombresEstadoEnvio[id as IdEstadoEnvio];

function aResultado(fila: ResultadoAsignacionFila, ahora: Date): ResultadoAsignacion {
  const limite = fila.fechaInicio.getTime() + fila.tiempoLimiteMin * 60_000;
  const fin = fila.fechaFin?.getTime() ?? Math.min(ahora.getTime(), limite);
  return {
    idAsignacion: fila.idAsignacion,
    candidato: fila.candidato,
    assessment: fila.assessment,
    estado: nombreEstado(fila.idEstado),
    puntajeObtenido: fila.puntajeObtenido,
    puntajeMaximo: fila.puntajeMaximo,
    tiempoConsumidoSegundos: Math.max(0, Math.round((fin - fila.fechaInicio.getTime()) / 1000)),
    fechaFin: fila.fechaFin?.toISOString() ?? null,
    grabacion: { aceptadaEn: fila.fechaAceptacionGrabacion?.toISOString() ?? null, url: fila.urlGrabacion },
  };
}

function exigirUuid(valor: string, campo: string): void {
  if (!esUuid(valor)) throw new IdentificadorInvalido(campo);
}

export async function listarResultados(
  filtro: { idAssessment?: string; idCandidato?: string },
  dependencies: ResultadosAdministradorDependencies,
): Promise<ResultadoAsignacion[]> {
  if (filtro.idAssessment !== undefined) exigirUuid(filtro.idAssessment, 'idAssessment');
  if (filtro.idCandidato !== undefined) exigirUuid(filtro.idCandidato, 'idCandidato');
  await finalizarVencidos(dependencies);
  const filas = await dependencies.resultadosRepository.listarResultados({
    ...(filtro.idAssessment === undefined ? {} : { idAssessment: filtro.idAssessment }),
    ...(filtro.idCandidato === undefined ? {} : { idCandidato: filtro.idCandidato }),
  });
  const ahora = dependencies.clock();
  return filas.map((fila) => aResultado(fila, ahora));
}

export async function obtenerDetalleResultado(
  idAsignacion: string,
  dependencies: ResultadosAdministradorDependencies,
): Promise<ResultadoAsignacion & { preguntas: ResultadoPreguntaAdministrador[] }> {
  exigirUuid(idAsignacion, 'idAsignacion');
  await finalizarVencidos(dependencies);
  const detalle = await dependencies.resultadosRepository.buscarResultado(idAsignacion);
  if (detalle === null) throw new AsignacionNoEncontrada();
  return {
    ...aResultado(detalle.cabecera, dependencies.clock()),
    preguntas: detalle.preguntas.map((p) => ({
      id: p.id,
      titulo: p.titulo,
      orden: p.orden,
      puntajeMaximo: p.puntajeMaximo,
      lenguaje: p.idLenguaje === null ? null : lenguaje(p.idLenguaje),
      casosExitosos: p.casosExitosos,
      casosTotales: p.casosTotales,
      puntajeObtenido: p.puntajeObtenido,
      cantidadEnvios: p.cantidadEnvios,
      sinEnvios: p.cantidadEnvios === 0,
    })),
  };
}

export async function listarEnviosPregunta(
  solicitud: { idAsignacion: string; idPregunta: string },
  { resultadosRepository }: Pick<ResultadosAdministradorDependencies, 'resultadosRepository'>,
): Promise<EnvioHistorial[]> {
  exigirUuid(solicitud.idAsignacion, 'idAsignacion');
  exigirUuid(solicitud.idPregunta, 'idPregunta');
  const detalle = await resultadosRepository.buscarResultado(solicitud.idAsignacion);
  if (detalle === null) throw new AsignacionNoEncontrada();
  if (!detalle.preguntas.some((p) => p.id === solicitud.idPregunta)) throw new PreguntaNoEncontradaEnAsignacion();
  const envios = await resultadosRepository.listarEnvios(solicitud.idAsignacion, solicitud.idPregunta);
  return envios.map((e) => ({
    id: e.id,
    fechaEnvio: e.fechaEnvio.toISOString(),
    lenguaje: lenguaje(e.idLenguaje),
    estado: estadoEnvio(e.idEstado),
    casosExitosos: e.casosExitosos,
    casosTotales: e.casosTotales,
    puntajeObtenido: e.puntajeObtenido,
    esCalificado: e.esCalificado,
  }));
}

export async function obtenerEnvio(
  idEnvio: string,
  { resultadosRepository }: Pick<ResultadosAdministradorDependencies, 'resultadosRepository'>,
): Promise<EnvioDetalle> {
  exigirUuid(idEnvio, 'idEnvio');
  const envio = await resultadosRepository.buscarEnvio(idEnvio);
  if (envio === null) throw new EnvioNoEncontrado();
  return {
    id: envio.id,
    idAsignacion: envio.idAsignacion,
    idPregunta: envio.idPregunta,
    codigoFuente: envio.codigoFuente,
    lenguaje: lenguaje(envio.idLenguaje),
    fechaEnvio: envio.fechaEnvio.toISOString(),
    estado: estadoEnvio(envio.idEstado),
    salidaCompilacion: envio.salidaCompilacion,
    casosExitosos: envio.casosExitosos,
    casosTotales: envio.casosTotales,
    puntajeObtenido: envio.puntajeObtenido,
    casos: envio.casos,
  };
}
