# kata-backend

API REST de la Plataforma de Evaluación Técnica, en Node.js, Express y TypeScript. Gestiona usuarios, assessments, preguntas, asignaciones y envíos, y califica el código de los candidatos ejecutándolo en contenedores Docker efímeros.

> Documentación central del proyecto: **[kata-documentation](https://github.com/1Nicolas8/kata-documentation)**

## Requisitos

- Node.js 24
- PostgreSQL 18 con el esquema de [kata-database](https://github.com/1Nicolas8/kata-database)
- Docker, y las imágenes `kata-sandbox-<lenguaje>:1` de la carpeta `images/` (para ejecutar código)

Para levantar todo junto, usa el Docker Compose de [kata-iac](https://github.com/1Nicolas8/kata-iac/tree/main/local).

## Ejecutar y probar

```sh
npm ci
npm run build
PUERTO=3000 DATABASE_URL=... LLAVE_JWT=... node dist/src/server.js
npm test                    # pruebas unitarias
npm run test:coverage       # unitarias con cobertura
npm run test:integration    # PostgreSQL real y sandbox Docker
npm run test:coverage:full  # todo, con cobertura
npm run create-admin        # crea el administrador (ADMIN_NOMBRE, ADMIN_CORREO, ADMIN_CLAVE, DATABASE_URL)
```

## Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `PUERTO` | Sí | Puerto en el que escucha el API. |
| `DATABASE_URL` | Sí | Cadena de conexión a PostgreSQL. |
| `LLAVE_JWT` | Sí | Llave para firmar los tokens (mínimo 32 bytes). |
| `RUTA_DOCKER` | No | Ruta del ejecutable de Docker para el sandbox. |
| `DOCS_HABILITADOS` | No | `true` por defecto. Con `false`, `/api/docs` y `/api/openapi.yaml` responden 404. |
| `POSTHOG_HOST` | No | URL https de la instancia de PostHog (se normaliza a su origen; sin credenciales ni ruta). Junto con `POSTHOG_TOKEN` habilita la grabación de la sesión de resolución y define el único origen aceptado para los enlaces de grabación. |
| `POSTHOG_TOKEN` | No | Token público del proyecto de PostHog que el API entrega al frontend en `GET /api/presentacion/configuracion-grabacion`. Si falta o `POSTHOG_HOST` no es válido, la grabación queda deshabilitada. |

## Documentación interactiva

Con el API en marcha, abre `http://localhost:<puerto>/api/docs` (Swagger UI). El contrato se sirve en `/api/openapi.yaml`. La interfaz sale del mismo origen que el API, así que no se habilita CORS; usa «Authorize» con el token de `iniciarSesion` y el servidor `/` (mismo origen) para «Try it out».

## Estructura

```
openapi/openapi.yaml     Contrato de la API (fuente de verdad)
images/                  Dockerfile del sandbox de cada lenguaje
scripts/                 Alta del administrador
src/modules/
  authentication         Inicio de sesión y JWT
  administration         Assessments, preguntas, candidatos y resultados
  presentation           Presentación del assessment por el candidato
  grading                Ejecución y calificación del código
src/                     Aplicación Express, documentación y arranque
```

Cada módulo se divide en `domain`, `application` e `infrastructure`.
