import { describe, expect, it } from 'vitest';
import { leerConfiguracionServidor } from './configuracionServidor.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const base = { PUERTO: '3000', DATABASE_URL: 'postgres://usuario@host/base', LLAVE_JWT: llave };

describe('Arranque del servidor · configuración', () => {
  it('lee puerto, base de datos y llave del entorno', () => {
    expect(leerConfiguracionServidor(base)).toEqual({
      puerto: 3000,
      urlBaseDatos: 'postgres://usuario@host/base',
      llaveJwt: llave,
    });
  });

  it.each(['PUERTO', 'DATABASE_URL', 'LLAVE_JWT'])('si falta %s el mensaje nombra la variable', (variable) => {
    const entorno: Record<string, string | undefined> = { ...base, [variable]: undefined };
    expect(() => leerConfiguracionServidor(entorno)).toThrow(variable);
  });

  it('un puerto no numérico se rechaza nombrando la variable', () => {
    expect(() => leerConfiguracionServidor({ ...base, PUERTO: 'abc' })).toThrow('PUERTO');
  });

  it('el mensaje de error nunca incluye la llave', () => {
    try {
      leerConfiguracionServidor({ ...base, PUERTO: 'abc' });
    } catch (error) {
      expect((error as Error).message).not.toContain(llave);
    }
  });
});
