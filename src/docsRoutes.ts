import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Router } from 'express';

const RUTA_RELATIVA_CONTRATO = path.join('openapi', 'openapi.yaml');

// Busca el contrato subiendo desde este módulo: funciona igual desde src/, dist/src/ y la imagen del contenedor.
export function resolverRutaContrato(desde: string = path.dirname(fileURLToPath(import.meta.url))): string {
  let directorio = desde;
  for (;;) {
    const candidata = path.join(directorio, RUTA_RELATIVA_CONTRATO);
    if (existsSync(candidata)) return candidata;
    const padre = path.dirname(directorio);
    if (padre === directorio) throw new Error('No se encontró openapi/openapi.yaml.');
    directorio = padre;
  }
}

const PAGINA_DOCS = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>API de la Plataforma de Evaluación Técnica</title>
    <link rel="stylesheet" href="/api/docs/assets/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="/api/docs/assets/swagger-ui-bundle.js" charset="UTF-8"></script>
    <script src="/api/docs/assets/swagger-ui-standalone-preset.js" charset="UTF-8"></script>
    <script src="/api/docs/swagger-initializer.js" charset="UTF-8"></script>
  </body>
</html>
`;

const INICIALIZADOR = `window.onload = () => {
  window.ui = SwaggerUIBundle({
    url: '/api/openapi.yaml',
    dom_id: '#swagger-ui',
    persistAuthorization: true,
    presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
    layout: 'StandaloneLayout',
  });
};
`;

// Swagger UI se sirve desde el mismo origen que la API: no hace falta CORS y «Authorize» funciona.
export function createDocsRoutes(): Router {
  const router = express.Router();
  const contrato = readFileSync(resolverRutaContrato(), 'utf8');
  const directorioEstaticos = createRequire(import.meta.url)('swagger-ui-dist').getAbsoluteFSPath() as string;

  router.use(['/openapi.yaml', '/docs'], (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  router.get('/openapi.yaml', (_req, res) => {
    res.type('application/yaml').send(contrato);
  });
  router.get('/docs', (_req, res) => {
    res.type('html').send(PAGINA_DOCS);
  });
  router.get('/docs/swagger-initializer.js', (_req, res) => {
    res.type('application/javascript').send(INICIALIZADOR);
  });
  router.use('/docs/assets', express.static(directorioEstaticos, { index: false }));
  return router;
}
