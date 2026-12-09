import { IdentificadorInvalido } from '../../administracion/dominio/errores.js';
import { esUuid } from '../../administracion/dominio/identificador.js';
import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import type { EjecutorCodigo } from '../../calificacion/aplicacion/ejecutorCodigo.js';
import { calificarEnvio } from '../../calificacion/aplicacion/calificarEnvio.js';
import { EstadoEnvio, type IdLenguaje, nombresEstadoEnvio } from '../../calificacion/dominio/catalogos.js';
import {
  CodigoDemasiadoLargo,
  CodigoVacio,
  LenguajeNoPermitidoEnPregunta,
  PreguntaNoEncontradaEnAsignacion,
  PreguntaSinCasos,
} from '../dominio/errores.js';
import type { PreguntaEjecutable, Reloj, RepositorioEnvios, RepositorioPresentacion } from './puertos.js';
import { calcularTiempoRestanteSegundos } from '../dominio/tiempo.js';
import { validarAccionEnTiempo } from './validarAccionEnTiempo.js';

export const MAXIMO_CARACTERES_CODIGO = 100_000;

export interface DependenciasCodigo {
  repositorioPresentacion: RepositorioPresentacion;
  repositorioEnvios: RepositorioEnvios;
  ejecutor: EjecutorCodigo;
  reloj: Reloj;
}

export interface SolicitudCodigo {
  idAsignacion: string;
  idCandidato: string;
  idPregunta: string;
  idLenguaje: number | undefined;
  codigo: string | undefined;
}

export interface CasoVisibleCandidato {
  entrada: string;
  salidaEsperada: string;
  salidaObtenida: string;
  exitoso: boolean;
  error?: string;
}

export interface ResultadoEjecucionCandidato {
  compilacionExitosa: boolean;
  estado: string;
  mensajeError?: string;
  casos: CasoVisibleCandidato[];
  tiempoRestanteSegundos: number;
}

export interface AccionValidada {
  fechaInicio: Date;
  tiempoLimiteMin: number;
  pregunta: PreguntaEjecutable;
  idLenguaje: IdLenguaje;
  codigo: string;
}

/** Valida la entrada, la propiedad, el tiempo, la pertenencia de la pregunta y el lenguaje, antes de ejecutar nada. */
export async function validarAccionDeCodigo(solicitud: SolicitudCodigo, dependencias: DependenciasCodigo): Promise<AccionValidada> {
  if (!esUuid(solicitud.idAsignacion)) throw new IdentificadorInvalido('idAsignacion');
  if (!esUuid(solicitud.idPregunta)) throw new IdentificadorInvalido('idPregunta');
  const { codigo, idLenguaje } = solicitud;
  const faltantes: string[] = [];
  if (codigo === undefined) faltantes.push('codigo');
  if (idLenguaje === undefined || !Number.isInteger(idLenguaje)) faltantes.push('idLenguaje');
  if (codigo === undefined || idLenguaje === undefined || faltantes.length > 0) throw new CamposObligatorios(faltantes);
  if (codigo.trim() === '') throw new CodigoVacio();
  if (codigo.length > MAXIMO_CARACTERES_CODIGO) throw new CodigoDemasiadoLargo(MAXIMO_CARACTERES_CODIGO);

  const { fechaInicio, tiempoLimiteMin } = await validarAccionEnTiempo(
    { idAsignacion: solicitud.idAsignacion, idCandidato: solicitud.idCandidato },
    { repositorioPresentacion: dependencias.repositorioPresentacion, reloj: dependencias.reloj },
  );
  const pregunta = await dependencias.repositorioEnvios.buscarPreguntaEjecutable(
    solicitud.idAsignacion,
    solicitud.idCandidato,
    solicitud.idPregunta,
  );
  if (pregunta === null) throw new PreguntaNoEncontradaEnAsignacion();
  if (!pregunta.lenguajesPermitidos.includes(idLenguaje)) throw new LenguajeNoPermitidoEnPregunta();
  return { pregunta, idLenguaje: idLenguaje as IdLenguaje, codigo, fechaInicio, tiempoLimiteMin };
}

/** Ejecuta el código contra los casos visibles de la pregunta; no persiste ni afecta el puntaje. */
export async function ejecutarCodigo(
  solicitud: SolicitudCodigo,
  dependencias: DependenciasCodigo,
): Promise<ResultadoEjecucionCandidato> {
  const { pregunta, idLenguaje, codigo, fechaInicio, tiempoLimiteMin } = await validarAccionDeCodigo(solicitud, dependencias);
  const tiempoRestante = () => calcularTiempoRestanteSegundos(fechaInicio, tiempoLimiteMin, dependencias.reloj());
  const casosVisibles = pregunta.casos.filter((c) => !c.esOculto);
  if (casosVisibles.length === 0) throw new PreguntaSinCasos();
  const resultado = await calificarEnvio(
    {
      codigo,
      lenguaje: idLenguaje,
      casosPrueba: casosVisibles,
      puntajePregunta: pregunta.puntaje,
    },
    dependencias.ejecutor,
  );
  if (resultado.estadoEnvio === EstadoEnvio.ErrorCompilacion) {
    return {
      compilacionExitosa: false,
      estado: nombresEstadoEnvio[resultado.estadoEnvio],
      ...(resultado.mensajeError === undefined ? {} : { mensajeError: resultado.mensajeError }),
      casos: [],
      tiempoRestanteSegundos: tiempoRestante(),
    };
  }
  return { compilacionExitosa: true, estado: nombresEstadoEnvio[resultado.estadoEnvio], casos: resultado.casosVisibles, tiempoRestanteSegundos: tiempoRestante() };
}
