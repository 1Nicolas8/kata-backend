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
  ])('%o se traduce a %i %s', (error, estado, codigo) => {
    const respuesta = traducirError(error);
    expect(respuesta.estado).toBe(estado);
    expect(respuesta.cuerpo.codigo).toBe(codigo);
    expect(respuesta.cuerpo.mensaje).toBe(error.message);
  });

  it('CamposObligatorios incluye los campos', () => {
    expect(traducirError(new CamposObligatorios(['correo', 'clave'])).cuerpo.campos).toEqual(['correo', 'clave']);
  });

  it('un error desconocido da 500 con mensaje genérico', () => {
    const respuesta = traducirError(new Error('secreto interno'));
    expect(respuesta.estado).toBe(500);
    expect(respuesta.cuerpo).toEqual({ codigo: 'ERROR_INTERNO', mensaje: 'Ocurrió un error inesperado.' });
  });
});
