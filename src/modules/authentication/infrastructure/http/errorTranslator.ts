import type { ErrorRequestHandler } from 'express';
import {
  AsignacionDuplicada,
  AssessmentConEnvios,
  AssessmentIncompleto,
  AssessmentInactivo,
  AssessmentNoEncontrado,
  CandidatoNoEncontrado,
  EnvioNoEncontrado,
  CantidadPreguntasInconsistente,
  CantidadPreguntasInferiorARegistradas,
  CasoPruebaNoEncontrado,
  IdentificadorInvalido,
  LenguajeNoPermitido,
  LimitePreguntasAlcanzado,
  NombreAssessmentInvalido,
  PlantillaDemasiadoLarga,
  PlantillaInvalida,
  PreguntaIncompleta,
  PreguntaNoEncontrada,
  TituloPreguntaInvalido,
  ValoresNumericosInvalidos,
} from '../../../administration/domain/errors.js';
import {
  AsignacionNoEncontrada,
  AssessmentFinalizado,
  AssessmentNoFinalizado,
  AssessmentNoIniciado,
  CodigoDemasiadoLargo,
  CodigoVacio,
  ConfirmacionRequerida,
  GrabacionNoAceptada,
  LenguajeNoPermitidoEnPregunta,
  PreguntaNoEncontradaEnAsignacion,
  PreguntaSinCasos,
  TiempoAgotado,
  UrlGrabacionInvalida,
} from '../../../presentation/domain/errors.js';
import {
  AccesoDenegado,
  CamposObligatorios,
  ClaveInvalida,
  CorreoInvalido,
  CorreoYaRegistrado,
  CredencialesInvalidas,
  CuentaInactiva,
  SesionExpirada,
  TokenInvalido,
} from '../../domain/errors.js';

export interface ErrorResponse {
  estado: number;
  cuerpo: { codigo: string; mensaje: string; campos?: string[]; faltantes?: string[]; preguntasSinResponder?: number };
}

function respuesta(estado: number, codigo: string, error: Error): ErrorResponse {
  return { estado, cuerpo: { codigo, mensaje: error.message } };
}

function esErrorDeCuerpo(error: unknown, tipo: string): boolean {
  return typeof error === 'object' && error !== null && (error as { type?: unknown }).type === tipo;
}

export function translateError(error: unknown): ErrorResponse {
  if (error instanceof CamposObligatorios) {
    return {
      estado: 400,
      cuerpo: { codigo: 'CAMPOS_OBLIGATORIOS', mensaje: error.message, campos: [...error.camposFaltantes] },
    };
  }
  if (error instanceof ValoresNumericosInvalidos) {
    return {
      estado: 400,
      cuerpo: { codigo: 'VALORES_NUMERICOS_INVALIDOS', mensaje: error.message, campos: [...error.campos] },
    };
  }
  if (error instanceof NombreAssessmentInvalido) return respuesta(400, 'NOMBRE_INVALIDO', error);
  if (error instanceof TituloPreguntaInvalido) return respuesta(400, 'TITULO_INVALIDO', error);
  if (error instanceof PlantillaDemasiadoLarga) return respuesta(400, 'PLANTILLA_DEMASIADO_LARGA', error);
  if (error instanceof PlantillaInvalida) return respuesta(400, 'PLANTILLA_INVALIDA', error);
  if (error instanceof CantidadPreguntasInconsistente) return respuesta(400, 'CANTIDAD_PREGUNTAS_INCONSISTENTE', error);
  if (error instanceof PreguntaIncompleta) {
    return {
      estado: 400,
      cuerpo: { codigo: 'PREGUNTA_INCOMPLETA', mensaje: error.message, faltantes: [...error.faltantes] },
    };
  }
  if (error instanceof CantidadPreguntasInferiorARegistradas) {
    return respuesta(400, 'CANTIDAD_PREGUNTAS_INFERIOR_A_REGISTRADAS', error);
  }
  if (error instanceof LenguajeNoPermitido) return respuesta(400, 'LENGUAJE_NO_PERMITIDO', error);
  if (error instanceof IdentificadorInvalido) return respuesta(400, 'IDENTIFICADOR_INVALIDO', error);
  if (error instanceof AssessmentNoEncontrado) return respuesta(404, 'ASSESSMENT_NO_ENCONTRADO', error);
  if (error instanceof PreguntaNoEncontrada) return respuesta(404, 'PREGUNTA_NO_ENCONTRADA', error);
  if (error instanceof CasoPruebaNoEncontrado) return respuesta(404, 'CASO_PRUEBA_NO_ENCONTRADO', error);
  if (error instanceof EnvioNoEncontrado) return respuesta(404, 'ENVIO_NO_ENCONTRADO', error);
  if (error instanceof CandidatoNoEncontrado) return respuesta(404, 'CANDIDATO_NO_ENCONTRADO', error);
  if (error instanceof AssessmentConEnvios) return respuesta(409, 'ASSESSMENT_CON_ENVIOS', error);
  if (error instanceof AssessmentInactivo) return respuesta(409, 'ASSESSMENT_INACTIVO', error);
  if (error instanceof AsignacionDuplicada) return respuesta(409, 'ASIGNACION_DUPLICADA', error);
  if (error instanceof AssessmentIncompleto) {
    return {
      estado: 409,
      cuerpo: { codigo: 'ASSESSMENT_INCOMPLETO', mensaje: error.message, faltantes: [...error.faltantes] },
    };
  }
  if (error instanceof LimitePreguntasAlcanzado) return respuesta(409, 'LIMITE_PREGUNTAS_ALCANZADO', error);
  if (error instanceof AsignacionNoEncontrada) return respuesta(404, 'ASIGNACION_NO_ENCONTRADA', error);
  if (error instanceof AssessmentFinalizado) return respuesta(409, 'ASSESSMENT_FINALIZADO', error);
  if (error instanceof AssessmentNoIniciado) return respuesta(409, 'ASSESSMENT_NO_INICIADO', error);
  if (error instanceof AssessmentNoFinalizado) return respuesta(409, 'ASSESSMENT_NO_FINALIZADO', error);
  if (error instanceof TiempoAgotado) return respuesta(409, 'TIEMPO_AGOTADO', error);
  if (error instanceof ConfirmacionRequerida) {
    return {
      estado: 409,
      cuerpo: { codigo: 'CONFIRMACION_REQUERIDA', mensaje: error.message, preguntasSinResponder: error.preguntasSinResponder },
    };
  }
  if (error instanceof PreguntaSinCasos) return respuesta(409, 'PREGUNTA_SIN_CASOS', error);
  if (error instanceof PreguntaNoEncontradaEnAsignacion) return respuesta(404, 'PREGUNTA_NO_ENCONTRADA_EN_ASIGNACION', error);
  if (error instanceof LenguajeNoPermitidoEnPregunta) return respuesta(400, 'LENGUAJE_NO_PERMITIDO_EN_PREGUNTA', error);
  if (error instanceof GrabacionNoAceptada) return respuesta(400, 'GRABACION_NO_ACEPTADA', error);
  if (error instanceof UrlGrabacionInvalida) return respuesta(400, 'URL_GRABACION_INVALIDA', error);
  if (error instanceof CodigoVacio) return respuesta(400, 'CODIGO_VACIO', error);
  if (error instanceof CodigoDemasiadoLargo) return respuesta(413, 'CODIGO_DEMASIADO_LARGO', error);
  if (error instanceof CredencialesInvalidas) return respuesta(401, 'CREDENCIALES_INVALIDAS', error);
  if (error instanceof SesionExpirada) return respuesta(401, 'SESION_EXPIRADA', error);
  if (error instanceof TokenInvalido) return respuesta(401, 'TOKEN_INVALIDO', error);
  if (error instanceof CuentaInactiva) return respuesta(403, 'CUENTA_INACTIVA', error);
  if (error instanceof AccesoDenegado) return respuesta(403, 'ACCESO_DENEGADO', error);
  if (error instanceof CorreoYaRegistrado) return respuesta(409, 'CORREO_YA_REGISTRADO', error);
  if (error instanceof CorreoInvalido) return respuesta(400, 'CORREO_INVALIDO', error);
  if (error instanceof ClaveInvalida) return respuesta(400, 'CLAVE_INVALIDA', error);
  if (esErrorDeCuerpo(error, 'entity.too.large')) {
    return {
      estado: 413,
      cuerpo: { codigo: 'CUERPO_DEMASIADO_GRANDE', mensaje: 'El cuerpo de la petición supera el tamaño permitido.' },
    };
  }
  return { estado: 500, cuerpo: { codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado.' } };
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const { estado, cuerpo } = translateError(error);
  res.status(estado).json(cuerpo);
};
