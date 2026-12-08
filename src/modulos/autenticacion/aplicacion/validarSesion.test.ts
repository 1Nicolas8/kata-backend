import { describe, expect, it } from 'vitest';
import { Rol } from '../dominio/roles.js';
import { SesionExpirada, TokenInvalido } from '../dominio/errores.js';
import { EmisorJwt } from '../infraestructura/emisorJwt.js';
import { validarSesion } from './validarSesion.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const ahora = new Date('2030-01-01T10:00:00Z');

describe('HU-R1-001 · Sesión expirada', () => {
  const emisor = new EmisorJwt({ llave, reloj: () => ahora });

  it('un token vigente devuelve la sesión', async () => {
    const token = await emisor.emitir({ sub: 'u-1', rol: Rol.Candidato });
    expect(await validarSesion(token, { emisorToken: emisor })).toEqual({
      sub: 'u-1',
      rol: Rol.Candidato,
    });
  });

  it('un token vencido se rechaza con SesionExpirada', async () => {
    const token = await emisor.emitir({ sub: 'u-1', rol: Rol.Candidato });
    const relojAdelantado = new EmisorJwt({
      llave,
      reloj: () => new Date(ahora.getTime() + 61 * 60 * 1000),
    });
    const error = await validarSesion(token, { emisorToken: relojAdelantado }).catch((e) => e);
    expect(error).toBeInstanceOf(SesionExpirada);
    expect(error).not.toBeInstanceOf(TokenInvalido);
  });

  it.each([
    ['con formato inválido', 'esto-no-es-un-jwt'],
    ['ausente (vacío)', ''],
    ['ausente (indefinido)', undefined],
  ])('un token %s es TokenInvalido', async (_nombre, token) => {
    const error = await validarSesion(token, { emisorToken: emisor }).catch((e) => e);
    expect(error).toBeInstanceOf(TokenInvalido);
    expect(error).not.toBeInstanceOf(SesionExpirada);
  });

  it('un token con firma incorrecta es TokenInvalido', async () => {
    const ajeno = new EmisorJwt({
      llave: 'otra-llave-de-prueba-de-32-bytes-o-mas!',
      reloj: () => ahora,
    });
    const token = await ajeno.emitir({ sub: 'u-1', rol: Rol.Candidato });
    await expect(validarSesion(token, { emisorToken: emisor })).rejects.toThrow(TokenInvalido);
  });
});
