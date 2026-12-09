import { describe, expect, it } from 'vitest';
import { readServerConfig } from './serverConfig.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const base = { PUERTO: '3000', DATABASE_URL: 'postgres://usuario@host/base', LLAVE_JWT: llave };

describe('Arranque del servidor · configuración', () => {
  it('lee puerto, base de datos y llave del entorno', () => {
    expect(readServerConfig(base)).toEqual({
      puerto: 3000,
      urlBaseDatos: 'postgres://usuario@host/base',
      llaveJwt: llave,
      docsHabilitados: true,
      grabacion: null,
    });
  });

  it.each([
    ['false', false],
    ['FALSE', false],
    ['true', true],
    ['', true],
  ])('DOCS_HABILITADOS=%j se interpreta como %s', (valor, esperado) => {
    expect(readServerConfig({ ...base, DOCS_HABILITADOS: valor }).docsHabilitados).toBe(esperado);
  });

  it.each(['PUERTO', 'DATABASE_URL', 'LLAVE_JWT'])('si falta %s el mensaje nombra la variable', (variable) => {
    const entorno: Record<string, string | undefined> = { ...base, [variable]: undefined };
    expect(() => readServerConfig(entorno)).toThrow(variable);
  });

  it('un puerto no numérico se rechaza nombrando la variable', () => {
    expect(() => readServerConfig({ ...base, PUERTO: 'abc' })).toThrow('PUERTO');
  });

  it('el mensaje de error nunca incluye la llave', () => {
    try {
      readServerConfig({ ...base, PUERTO: 'abc' });
    } catch (error) {
      expect((error as Error).message).not.toContain(llave);
    }
  });
});

describe('Grabación de la sesión · configuración de PostHog', () => {
  it('con host https y token válidos habilita la grabación con el host normalizado a origen', () => {
    const config = readServerConfig({ ...base, POSTHOG_HOST: 'https://ph.example/', POSTHOG_TOKEN: 'token-de-prueba' });
    expect(config.grabacion).toEqual({ host: 'https://ph.example', token: 'token-de-prueba' });
  });

  it.each([
    ['sin variables', {}],
    ['sin token', { POSTHOG_HOST: 'https://ph.example' }],
    ['sin host', { POSTHOG_TOKEN: 'token-de-prueba' }],
    ['token vacío', { POSTHOG_HOST: 'https://ph.example', POSTHOG_TOKEN: '   ' }],
    ['host http', { POSTHOG_HOST: 'http://ph.example', POSTHOG_TOKEN: 'token-de-prueba' }],
    ['host con credenciales', { POSTHOG_HOST: 'https://u:c@ph.example', POSTHOG_TOKEN: 'token-de-prueba' }],
    ['host con ruta', { POSTHOG_HOST: 'https://ph.example/x', POSTHOG_TOKEN: 'token-de-prueba' }],
  ])('%s deja la grabación deshabilitada sin fallar el arranque', (_nombre, extra) => {
    expect(readServerConfig({ ...base, ...extra }).grabacion).toBeNull();
  });
});

