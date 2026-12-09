import { describe, expect, it } from 'vitest';
import { esUrlGrabacionValida, normalizarOrigenGrabacion } from './grabacion.js';

describe('Grabación de la sesión · origen de PostHog', () => {
  it('normaliza la URL https al origen', () => {
    expect(normalizarOrigenGrabacion('https://app.posthog.example')).toBe('https://app.posthog.example');
    expect(normalizarOrigenGrabacion('  https://App.PostHog.example/  ')).toBe('https://app.posthog.example');
    expect(normalizarOrigenGrabacion('https://ph.example:8443')).toBe('https://ph.example:8443');
  });

  it.each([
    'http://ph.example',
    'ph.example',
    '',
    'https://usuario:clave@ph.example',
    'https://ph.example/ruta/rara',
    'https://ph.example/?a=1',
    'https://ph.example/#x',
    'ftp://ph.example',
  ])('rechaza %j como host', (valor) => {
    expect(normalizarOrigenGrabacion(valor)).toBeNull();
  });
});

describe('Grabación de la sesión · URL de la grabación', () => {
  const origen = 'https://ph.example';

  it('acepta una URL https del mismo origen', () => {
    expect(esUrlGrabacionValida('https://ph.example/replay/abc123?x=1', origen)).toBe(true);
  });

  it.each([
    'http://ph.example/replay/abc',
    'https://otro.example/replay/abc',
    'https://ph.example:8443/replay/abc',
    'https://usuario:clave@ph.example/replay/abc',
    'https://ph.example@otro.example/replay/abc',
    'no es una url',
    '',
    `https://ph.example/${'a'.repeat(500)}`,
  ])('rechaza %j', (url) => {
    expect(esUrlGrabacionValida(url, origen)).toBe(false);
  });

  it('acepta una URL de exactamente 500 caracteres', () => {
    const url = `https://ph.example/${'a'.repeat(500 - 'https://ph.example/'.length)}`;
    expect(url).toHaveLength(500);
    expect(esUrlGrabacionValida(url, origen)).toBe(true);
  });
});
