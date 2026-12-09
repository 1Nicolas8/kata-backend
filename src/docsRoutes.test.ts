import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolverRutaContrato } from './docsRoutes.js';
import { crearApp, type AppDependencies } from './app.js';

const rutaContrato = fileURLToPath(new URL('../openapi/openapi.yaml', import.meta.url));
const servidores: Server[] = [];

async function levantar(extra: Partial<AppDependencies> = {}): Promise<string> {
  const app = crearApp({ ...extra } as AppDependencies);
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

describe('Documentación de la API servida por el propio servidor', () => {
  it('GET /api/docs devuelve la interfaz HTML sin exigir token y con el inicializador como archivo relativo al origen', async () => {
    const base = await levantar();
    const respuesta = await fetch(`${base}/api/docs`);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('content-type')).toContain('text/html');
    expect(respuesta.headers.get('x-content-type-options')).toBe('nosniff');
    const html = await respuesta.text();
    expect(html).toContain('/api/docs/swagger-initializer.js');
    expect(html).toContain('/api/docs/assets/swagger-ui-bundle.js');
    expect(html).not.toMatch(/<script>[^<]/);
  });

  it('el inicializador carga el contrato por ruta del mismo origen y conserva la autorización', async () => {
    const base = await levantar();
    const respuesta = await fetch(`${base}/api/docs/swagger-initializer.js`);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('content-type')).toContain('javascript');
    expect(respuesta.headers.get('x-content-type-options')).toBe('nosniff');
    const js = await respuesta.text();
    expect(js).toContain("url: '/api/openapi.yaml'");
    expect(js).toContain('persistAuthorization: true');
  });

  it('los estáticos de swagger-ui-dist se sirven desde /api/docs/assets', async () => {
    const base = await levantar();
    const js = await fetch(`${base}/api/docs/assets/swagger-ui-bundle.js`);
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toContain('javascript');
    const css = await fetch(`${base}/api/docs/assets/swagger-ui.css`);
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('css');
  });

  it('GET /api/openapi.yaml devuelve el contrato como YAML idéntico al archivo', async () => {
    const base = await levantar();
    const respuesta = await fetch(`${base}/api/openapi.yaml`);
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get('content-type')).toContain('application/yaml');
    expect(respuesta.headers.get('x-content-type-options')).toBe('nosniff');
    const texto = await respuesta.text();
    expect(texto).toBe(readFileSync(rutaContrato, 'utf8'));
    expect((parse(texto) as { openapi: string }).openapi).toBe('3.1.0');
  });

  it.each([
    ['/api/docs'],
    ['/api/docs/swagger-initializer.js'],
    ['/api/docs/assets/swagger-ui-bundle.js'],
    ['/api/openapi.yaml'],
  ])('con docsHabilitados en falso %s responde 404', async (ruta) => {
    const base = await levantar({ docsHabilitados: false });
    const respuesta = await fetch(`${base}${ruta}`);
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('RUTA_NO_ENCONTRADA');
  });

  it('la cabecera nosniff se limita a las rutas de documentación', async () => {
    const base = await levantar();
    expect((await fetch(`${base}/api/salud`)).headers.get('x-content-type-options')).toBeNull();
  });

  it('el contrato se resuelve igual desde src, desde dist/src y desde la imagen', () => {
    const esperado = fileURLToPath(new URL('../openapi/openapi.yaml', import.meta.url));
    expect(resolverRutaContrato(fileURLToPath(new URL('.', import.meta.url)))).toBe(esperado);
    expect(resolverRutaContrato(fileURLToPath(new URL('../dist/src/', import.meta.url)))).toBe(esperado);
    expect(() => resolverRutaContrato('/')).toThrow('openapi.yaml');
  });

  it('con docsHabilitados en verdadero explícito las rutas responden 200', async () => {
    const base = await levantar({ docsHabilitados: true });
    expect((await fetch(`${base}/api/docs`)).status).toBe(200);
  });
});
