import { describe, expect, it } from 'vitest';
import { Rol } from '../domain/roles.js';
import { SesionExpirada, TokenInvalido } from '../domain/errors.js';
import { JwtTokenIssuer } from '../infrastructure/jwtTokenIssuer.js';
import { validarSesion } from './validarSesion.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const ahora = new Date('2030-01-01T10:00:00Z');

describe('HU-R1-001 · Sesión expirada', () => {
  const tokenIssuer = new JwtTokenIssuer({ llave, clock: () => ahora });

  it('un token vigente devuelve la sesión', async () => {
    const token = await tokenIssuer.emitir({ sub: 'u-1', rol: Rol.Candidato });
    expect(await validarSesion(token, { tokenIssuer: tokenIssuer })).toEqual({
      sub: 'u-1',
      rol: Rol.Candidato,
    });
  });

  it('un token vencido se rechaza con SesionExpirada', async () => {
    const token = await tokenIssuer.emitir({ sub: 'u-1', rol: Rol.Candidato });
    const relojAdelantado = new JwtTokenIssuer({
      llave,
      clock: () => new Date(ahora.getTime() + 61 * 60 * 1000),
    });
    const error = await validarSesion(token, { tokenIssuer: relojAdelantado }).catch((e) => e);
    expect(error).toBeInstanceOf(SesionExpirada);
    expect(error).not.toBeInstanceOf(TokenInvalido);
  });

  it.each([
    ['con formato inválido', 'esto-no-es-un-jwt'],
    ['ausente (vacío)', ''],
    ['ausente (indefinido)', undefined],
  ])('un token %s es TokenInvalido', async (_nombre, token) => {
    const error = await validarSesion(token, { tokenIssuer: tokenIssuer }).catch((e) => e);
    expect(error).toBeInstanceOf(TokenInvalido);
    expect(error).not.toBeInstanceOf(SesionExpirada);
  });

  it('un token con firma incorrecta es TokenInvalido', async () => {
    const ajeno = new JwtTokenIssuer({
      llave: 'otra-llave-de-prueba-de-32-bytes-o-mas!',
      clock: () => ahora,
    });
    const token = await ajeno.emitir({ sub: 'u-1', rol: Rol.Candidato });
    await expect(validarSesion(token, { tokenIssuer: tokenIssuer })).rejects.toThrow(TokenInvalido);
  });
});
