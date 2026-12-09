import { describe, expect, it } from 'vitest';
import {
  AccesoDenegado,
  CamposObligatorios,
  ClaveInvalida,
  CorreoInvalido,
  CorreoYaRegistrado,
  CredencialesInvalidas,
  SesionExpirada,
  TokenInvalido,
} from '../../dominio/errores.js';
import {
  AssessmentNoEncontrado,
  IdentificadorInvalido,
  LenguajeNoPermitido,
  LimitePreguntasAlcanzado,
  PreguntaNoEncontrada,
  TituloPreguntaInvalido,
} from '../../../administracion/dominio/errores.js';
import {
  AsignacionNoEncontrada,
  AssessmentFinalizado,
  AssessmentNoFinalizado,
  AssessmentNoIniciado,
  TiempoAgotado,
  CodigoDemasiadoLargo,
  CodigoVacio,
  ConfirmacionRequerida,
  LenguajeNoPermitidoEnPregunta,
  PreguntaNoEncontradaEnAsignacion,
  PreguntaSinCasos,
} from '../../../presentacion/dominio/errores.js';
import { traducirError } from './traductorErrores.js';

describe('HU-R1-001 · Traducción de errores del dominio (HTTP)', () => {
  it.each([
    [new CamposObligatorios(['correo']), 400, 'CAMPOS_OBLIGATORIOS'],
    [new CredencialesInvalidas(), 401, 'CREDENCIALES_INVALIDAS'],
    [new SesionExpirada(), 401, 'SESION_EXPIRADA'],
    [new TokenInvalido(), 401, 'TOKEN_INVALIDO'],
    [new AccesoDenegado(), 403, 'ACCESO_DENEGADO'],
    [new CorreoYaRegistrado(), 409, 'CORREO_YA_REGISTRADO'],
    [new CorreoInvalido(), 400, 'CORREO_INVALIDO'],
    [new ClaveInvalida(), 400, 'CLAVE_INVALIDA'],
    [new TituloPreguntaInvalido(150), 400, 'TITULO_INVALIDO'],
    [new LenguajeNoPermitido(), 400, 'LENGUAJE_NO_PERMITIDO'],
    [new IdentificadorInvalido('idAssessment'), 400, 'IDENTIFICADOR_INVALIDO'],
    [new AssessmentNoEncontrado(), 404, 'ASSESSMENT_NO_ENCONTRADO'],
    [new PreguntaNoEncontrada(), 404, 'PREGUNTA_NO_ENCONTRADA'],
    [new LimitePreguntasAlcanzado(3), 409, 'LIMITE_PREGUNTAS_ALCANZADO'],
    [new PreguntaNoEncontradaEnAsignacion(), 404, 'PREGUNTA_NO_ENCONTRADA_EN_ASIGNACION'],
    [new LenguajeNoPermitidoEnPregunta(), 400, 'LENGUAJE_NO_PERMITIDO_EN_PREGUNTA'],
    [new CodigoVacio(), 400, 'CODIGO_VACIO'],
    [new CodigoDemasiadoLargo(100000), 413, 'CODIGO_DEMASIADO_LARGO'],
    [new PreguntaSinCasos(), 409, 'PREGUNTA_SIN_CASOS'],
    [new ConfirmacionRequerida(2), 409, 'CONFIRMACION_REQUERIDA'],
    [new AsignacionNoEncontrada(), 404, 'ASIGNACION_NO_ENCONTRADA'],
    [new AssessmentFinalizado(), 409, 'ASSESSMENT_FINALIZADO'],
    [new AssessmentNoIniciado(), 409, 'ASSESSMENT_NO_INICIADO'],
    [new AssessmentNoFinalizado(), 409, 'ASSESSMENT_NO_FINALIZADO'],
    [new TiempoAgotado(), 409, 'TIEMPO_AGOTADO'],
  ])('%o se traduce a %i %s', (error, estado, codigo) => {
    const respuesta = traducirError(error);
    expect(respuesta.estado).toBe(estado);
    expect(respuesta.cuerpo.codigo).toBe(codigo);
    expect(respuesta.cuerpo.mensaje).toBe(error.message);
  });

  it('ConfirmacionRequerida incluye la cantidad de preguntas sin responder', () => {
    expect(traducirError(new ConfirmacionRequerida(2)).cuerpo.preguntasSinResponder).toBe(2);
  });

  it('CamposObligatorios incluye los campos', () => {
    expect(traducirError(new CamposObligatorios(['correo', 'clave'])).cuerpo.campos).toEqual(['correo', 'clave']);
  });

  it('ConfirmacionRequerida incluye cuántas preguntas faltan por responder', () => {
    expect(traducirError(new ConfirmacionRequerida(2)).cuerpo.preguntasSinResponder).toBe(2);
  });

  it('un error desconocido da 500 con mensaje genérico', () => {
    const respuesta = traducirError(new Error('secreto interno'));
    expect(respuesta.estado).toBe(500);
    expect(respuesta.cuerpo).toEqual({ codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado.' });
  });
});
