import { IdentificadorInvalido } from '../../administration/domain/errors.js';
import { esUuid } from '../../administration/domain/identifier.js';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import type { CodeExecutor } from '../../grading/application/codeExecutor.js';
import { calificarEnvio } from '../../grading/application/calificarEnvio.js';
import { EstadoEnvio, type IdLenguaje, nombresEstadoEnvio } from '../../grading/domain/catalogs.js';
import {
  CodigoDemasiadoLargo,
  CodigoVacio,
  LenguajeNoPermitidoEnPregunta,
  PreguntaNoEncontradaEnAsignacion,
  PreguntaSinCasos,
} from '../domain/errors.js';
import type { PreguntaEjecutable, Clock, EnvioRepository, PresentacionRepository } from './ports.js';
import { calcularTiempoRestanteSegundos } from '../domain/tiempo.js';
import { validarAccionEnTiempo } from './validarAccionEnTiempo.js';

export const MAXIMO_CARACTERES_CODIGO = 100_000;

export interface CodigoDependencies {
  presentacionRepository: PresentacionRepository;
  envioRepository: EnvioRepository;
  executor: CodeExecutor;
  clock: Clock;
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
export async function validarAccionDeCodigo(solicitud: SolicitudCodigo, dependencies: CodigoDependencies): Promise<AccionValidada> {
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
    { presentacionRepository: dependencies.presentacionRepository, clock: dependencies.clock },
  );
  const pregunta = await dependencies.envioRepository.buscarPreguntaEjecutable(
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
  dependencies: CodigoDependencies,
): Promise<ResultadoEjecucionCandidato> {
  const { pregunta, idLenguaje, codigo, fechaInicio, tiempoLimiteMin } = await validarAccionDeCodigo(solicitud, dependencies);
  const tiempoRestante = () => calcularTiempoRestanteSegundos(fechaInicio, tiempoLimiteMin, dependencies.clock());
  const casosVisibles = pregunta.casos.filter((c) => !c.esOculto);
  if (casosVisibles.length === 0) throw new PreguntaSinCasos();
  const resultado = await calificarEnvio(
    {
      codigo,
      lenguaje: idLenguaje,
      casosPrueba: casosVisibles,
      puntajePregunta: pregunta.puntaje,
    },
    dependencies.executor,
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
