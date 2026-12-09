import { decodeJwt, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { Rol } from '../domain/roles.js';
import { SesionExpirada, TokenInvalido } from '../domain/errors.js';
import { JwtTokenIssuer } from './jwtTokenIssuer.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const otraLlave = 'otra-llave-de-prueba-de-32-bytes-o-mas!';
const ahora = new Date('2030-01-01T10:00:00Z');

describe('ADR-002 · Token', () => {
  const tokenIssuer = new JwtTokenIssuer({ llave, clock: () => ahora });

  it('la vigencia es de 60 minutos', async () => {
    const token = await tokenIssuer.emitir({ sub: 'u-1', rol: Rol.Candidato });
    const { iat, exp } = decodeJwt(token);
    expect(iat).toBe(Math.floor(ahora.getTime() / 1000));
    expect((exp ?? 0) - (iat ?? 0)).toBe(60 * 60);
  });

  it('el token lleva sub y rol', async () => {
    const token = await tokenIssuer.emitir({ sub: 'u-1', rol: Rol.Administrador });
    expect(decodeJwt(token)).toMatchObject({ sub: 'u-1', rol: Rol.Administrador });
    expect(await tokenIssuer.verificar(token)).toEqual({ sub: 'u-1', rol: Rol.Administrador });
  });

  it('rechaza al construir una llave de menos de 32 bytes', () => {
    expect(() => new JwtTokenIssuer({ llave: 'x'.repeat(31), clock: () => ahora })).toThrow(/32 bytes/);
  });

  it('un token firmado con otra llave es TokenInvalido', async () => {
    const ajeno = await new JwtTokenIssuer({ llave: otraLlave, clock: () => ahora }).emitir({
      sub: 'u-1',
      rol: Rol.Candidato,
    });
    await expect(tokenIssuer.verificar(ajeno)).rejects.toThrow(TokenInvalido);
  });

  it('un token con otro algoritmo de firma es TokenInvalido', async () => {
    const token = await new SignJWT({ rol: Rol.Candidato })
      .setProtectedHeader({ alg: 'HS512' })
      .setSubject('u-1')
      .setIssuedAt(Math.floor(ahora.getTime() / 1000))
      .setExpirationTime(Math.floor(ahora.getTime() / 1000) + 3600)
      .sign(new TextEncoder().encode(llave));
    await expect(tokenIssuer.verificar(token)).rejects.toThrow(TokenInvalido);
  });

  it('un token vencido es SesionExpirada', async () => {
    const token = await tokenIssuer.emitir({ sub: 'u-1', rol: Rol.Candidato });
    const despues = new JwtTokenIssuer({
      llave,
      clock: () => new Date(ahora.getTime() + 61 * 60 * 1000),
    });
    await expect(despues.verificar(token)).rejects.toThrow(SesionExpirada);
  });

  it.each([
    ['sin fecha de vencimiento (exp)', (t: SignJWT) => t.setSubject('u-1')],
    ['sin sujeto (sub)', (t: SignJWT) => t.setExpirationTime(Math.floor(ahora.getTime() / 1000) + 3600)],
  ])('un token con firma válida %s es TokenInvalido', async (_n, completar) => {
    const base = new SignJWT({ rol: Rol.Candidato })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt(Math.floor(ahora.getTime() / 1000));
    const token = await completar(base).sign(new TextEncoder().encode(llave));
    await expect(tokenIssuer.verificar(token)).rejects.toThrow(TokenInvalido);
  });
});
