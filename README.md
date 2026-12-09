# kata-backend

API de la Plataforma de Evaluación Técnica.

## Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `PUERTO` | Sí | Puerto en el que escucha el API. |
| `DATABASE_URL` | Sí | Cadena de conexión a PostgreSQL. |
| `LLAVE_JWT` | Sí | Llave para firmar los tokens (mínimo 32 bytes). |
| `RUTA_DOCKER` | No | Ruta del ejecutable de Docker para el sandbox. |
| `DOCS_HABILITADOS` | No | `true` por defecto. Con `false`, `/api/docs` y `/api/openapi.yaml` responden 404. |

## Documentación interactiva

Con el API en marcha, abre `http://localhost:<puerto>/api/docs` (Swagger UI). El contrato se sirve en `/api/openapi.yaml`. La interfaz sale del mismo origen que el API, así que no se habilita CORS; usa «Authorize» con el token de `iniciarSesion` y el servidor `/` (mismo origen) para «Try it out».
