import { readFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import SwaggerParser from '@apidevtools/swagger-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { crearApp } from './app.js';
import type { PasswordHasher, UsuarioRepository } from './modules/authentication/application/ports.js';
import { Rol, type IdRol } from './modules/authentication/domain/roles.js';
import { JwtTokenIssuer } from './modules/authentication/infrastructure/jwtTokenIssuer.js';

const rutaEspecificacion = fileURLToPath(new URL('../openapi/openapi.yaml', import.meta.url));
const rutaTraductor = fileURLToPath(
  new URL('./modules/authentication/infrastructure/http/errorTranslator.ts', import.meta.url),
);
const METODOS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const UUID_EJEMPLO = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';

type Objeto = Record<string, unknown>;
interface Operacion {
  metodo: string;
  ruta: string;
  definicion: Objeto;
}

const especificacion = parse(readFileSync(rutaEspecificacion, 'utf8')) as Objeto;
// Versión con todos los $ref resueltos (esquemas, ejemplos y respuestas reutilizables).
const especificacionResuelta = (await SwaggerParser.dereference(rutaEspecificacion)) as unknown as Objeto;

function operaciones(documento: Objeto): Operacion[] {
  const resultado: Operacion[] = [];
  for (const [ruta, item] of Object.entries((documento['paths'] ?? {}) as Record<string, Objeto>)) {
    for (const metodo of METODOS) {
      const definicion = item[metodo];
      if (definicion !== undefined) resultado.push({ metodo: metodo.toUpperCase(), ruta, definicion: definicion as Objeto });
    }
  }
  return resultado;
}
const esProtegida = (operacion: Operacion): boolean => {
  const seguridad = operacion.definicion['security'] as unknown[] | undefined;
  return seguridad === undefined || seguridad.length > 0;
};
const respuestasDe = (operacion: Operacion): Record<string, Objeto> => (operacion.definicion['responses'] ?? {}) as Record<string, Objeto>;

// Enumeración de rutas reales: Express 5 guarda en app.router.stack una capa por cada use/route;
// las capas de Router montado exponen su ruta original en rawPath y sus capas en handle.stack.
interface CapaExpress {
  rawPath?: string | string[];
  route?: { path: string; methods: Record<string, boolean> };
  handle?: { stack?: CapaExpress[] };
}
function listarRutasReales(capas: readonly CapaExpress[], prefijo = ''): string[] {
  const rutas: string[] = [];
  for (const capa of capas) {
    if (capa.route !== undefined) {
      for (const [metodo, activo] of Object.entries(capa.route.methods)) {
        if (activo) rutas.push(`${metodo.toUpperCase()} ${prefijo}${capa.route.path}`);
      }
    } else if (capa.handle?.stack !== undefined) {
      const montaje = typeof capa.rawPath === 'string' && capa.rawPath !== '/' ? capa.rawPath : '';
      rutas.push(...listarRutasReales(capa.handle.stack, prefijo + montaje));
    }
  }
  return rutas;
}
const aFormatoOpenApi = (ruta: string): string => ruta.replaceAll(/:(\w+)/g, '{$1}');

// Repositorios dobles: las pruebas de contrato nunca llegan a ejecutarlos (solo comprueban rutas, seguridad y respuestas).
const noUsado = <T>(): T => ({}) as T;
const usuarioRepository: UsuarioRepository = { buscarPorCorreo: async () => null, crear: async () => noUsado() };
const passwordHasher: PasswordHasher = { hashear: async (c) => c, verificar: async () => false };
const tokenIssuer = new JwtTokenIssuer({ llave: 'llave-de-prueba-con-al-menos-32-bytes!!', clock: () => new Date('2030-01-01T10:00:00Z') });
const app = crearApp({
  usuarioRepository,
  passwordHasher,
  tokenIssuer: tokenIssuer,
  assessmentRepository: noUsado(),
  preguntaRepository: noUsado(),
  casoPruebaRepository: noUsado(),
  asignacionRepository: noUsado(),
  consultasRepository: noUsado(),
  cuentaRepository: { estaActiva: async () => true, cambiarEstadoCandidato: async () => null },
  presentacionRepository: noUsado(),
  envioRepository: noUsado(),
  resultadoRepository: noUsado(),
  resultadosRepository: noUsado(),
  cierreAutomaticoRepository: noUsado(),
  executor: noUsado(),
});

let servidor: Server;
let base: string;
beforeAll(async () => {
  servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((resolver) => servidor.close(resolver));
});

function pedir(operacion: Operacion, token?: string): Promise<Response> {
  const ruta = operacion.ruta.replaceAll(/\{\w+\}/g, UUID_EJEMPLO);
  const cabeceras: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token !== undefined) cabeceras['Authorization'] = `Bearer ${token}`;
  return fetch(`${base}${ruta}`, {
    method: operacion.metodo,
    headers: cabeceras,
    ...(operacion.metodo === 'GET' ? {} : { body: '{}' }),
  });
}

// Validador mínimo de JSON Schema (subconjunto que usa la especificación). Falla ante palabras clave desconocidas
// para que un esquema nuevo no quede sin validar en silencio.
const IGNORADAS = new Set(['description', 'example', 'examples', 'title', 'default', 'format', 'deprecated']);
const FORMATOS: Record<string, RegExp> = {
  uuid: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  'date-time': /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
};
function tipoDe(valor: unknown): string {
  if (valor === null) return 'null';
  if (Array.isArray(valor)) return 'array';
  if (Number.isInteger(valor)) return 'integer';
  return typeof valor;
}
function validarValor(valor: unknown, esquema: Objeto, ruta: string): string[] {
  const errores: string[] = [];
  const tipos = ([] as unknown[]).concat(esquema['type'] ?? []) as string[];
  if (tipos.length > 0 && !tipos.some((t) => t === tipoDe(valor) || (t === 'number' && tipoDe(valor) === 'integer'))) {
    return [`${ruta}: se esperaba ${tipos.join('|')} y llegó ${tipoDe(valor)}`];
  }
  for (const clave of Object.keys(esquema)) {
    const conocida = [
      'type', 'enum', 'const', 'required', 'properties', 'additionalProperties', 'items', 'minimum', 'maximum',
      'minLength', 'maxLength', 'minItems', 'maxItems', 'oneOf',
    ];
    if (!conocida.includes(clave) && !IGNORADAS.has(clave) && !clave.startsWith('x-')) {
      errores.push(`${ruta}: palabra clave de esquema no soportada por la prueba (${clave})`);
    }
  }
  const formato = esquema['format'];
  if (typeof valor === 'string' && typeof formato === 'string' && FORMATOS[formato] && !FORMATOS[formato].test(valor)) {
    errores.push(`${ruta}: no cumple el formato ${formato}`);
  }
  if (esquema['enum'] && !(esquema['enum'] as unknown[]).includes(valor)) errores.push(`${ruta}: fuera de enum`);
  if ('const' in esquema && esquema['const'] !== valor) errores.push(`${ruta}: distinto de const`);
  if (typeof valor === 'number') {
    if (typeof esquema['minimum'] === 'number' && valor < esquema['minimum']) errores.push(`${ruta}: menor que el mínimo`);
    if (typeof esquema['maximum'] === 'number' && valor > esquema['maximum']) errores.push(`${ruta}: mayor que el máximo`);
  }
  if (typeof valor === 'string') {
    if (typeof esquema['minLength'] === 'number' && valor.length < esquema['minLength']) errores.push(`${ruta}: texto demasiado corto`);
    if (typeof esquema['maxLength'] === 'number' && valor.length > esquema['maxLength']) errores.push(`${ruta}: texto demasiado largo`);
  }
  if (Array.isArray(valor)) {
    if (typeof esquema['minItems'] === 'number' && valor.length < esquema['minItems']) errores.push(`${ruta}: faltan elementos`);
    if (typeof esquema['maxItems'] === 'number' && valor.length > esquema['maxItems']) errores.push(`${ruta}: sobran elementos`);
    const items = esquema['items'] as Objeto | undefined;
    if (items) valor.forEach((elemento, i) => errores.push(...validarValor(elemento, items, `${ruta}[${i}]`)));
  }
  if (typeof valor === 'object' && valor !== null && !Array.isArray(valor)) {
    const propiedades = (esquema['properties'] ?? {}) as Record<string, Objeto>;
    const objeto = valor as Objeto;
    for (const requerida of (esquema['required'] ?? []) as string[]) {
      if (!(requerida in objeto)) errores.push(`${ruta}: falta la propiedad ${requerida}`);
    }
    for (const [nombre, contenido] of Object.entries(objeto)) {
      const propiedad = propiedades[nombre];
      if (propiedad) errores.push(...validarValor(contenido, propiedad, `${ruta}.${nombre}`));
      else if (esquema['additionalProperties'] === false) errores.push(`${ruta}: propiedad no documentada ${nombre}`);
    }
  }
  if (esquema['oneOf']) {
    const coincidencias = (esquema['oneOf'] as Objeto[]).filter((alternativa) => validarValor(valor, alternativa, ruta).length === 0);
    if (coincidencias.length !== 1) errores.push(`${ruta}: debe cumplir exactamente una alternativa de oneOf`);
  }
  return errores;
}

function ejemplosDeContenido(contenido: Objeto): Array<{ nombre: string; valor: unknown }> {
  const lista: Array<{ nombre: string; valor: unknown }> = [];
  if ('example' in contenido) lista.push({ nombre: 'example', valor: contenido['example'] });
  for (const [nombre, ejemplo] of Object.entries((contenido['examples'] ?? {}) as Record<string, Objeto>)) {
    lista.push({ nombre, valor: ejemplo['value'] });
  }
  return lista;
}

describe('Contrato OpenAPI · especificación válida', () => {
  it('es OpenAPI 3.1 y todos los $ref se resuelven', async () => {
    expect(String(especificacion['openapi'])).toMatch(/^3\.1\./);
    await expect(SwaggerParser.validate(rutaEspecificacion)).resolves.toBeDefined();
  });

  it('documenta operaciones', () => {
    expect(operaciones(especificacion).length).toBeGreaterThan(0);
  });
});

describe('Contrato OpenAPI · sentido especificación a código', () => {
  const todas = operaciones(especificacion);

  it.each(todas.filter((o) => !esProtegida(o)).map((o) => [`${o.metodo} ${o.ruta}`, o] as const))(
    'la operación pública %s existe y responde con un estado documentado',
    async (_nombre, operacion) => {
      const respuesta = await pedir(operacion);
      expect(Object.keys(respuestasDe(operacion))).toContain(String(respuesta.status));
      expect(respuesta.status).not.toBe(404);
    },
  );

  it.each(todas.filter(esProtegida).map((o) => [`${o.metodo} ${o.ruta}`, o] as const))(
    'la operación protegida %s existe, exige token (401) y exige su rol (403)',
    async (_nombre, operacion) => {
      const sinToken = await pedir(operacion);
      expect(sinToken.status).toBe(401);
      expect(((await sinToken.json()) as { codigo: string }).codigo).toBe('TOKEN_INVALIDO');

      const rolRequerido: IdRol = operacion.definicion['x-rol'] === 'Administrador' ? Rol.Administrador : Rol.Candidato;
      const otroRol: IdRol = rolRequerido === Rol.Administrador ? Rol.Candidato : Rol.Administrador;
      expect(['Administrador', 'Candidato']).toContain(operacion.definicion['x-rol']);
      const conOtroRol = await pedir(operacion, await tokenIssuer.emitir({ sub: UUID_EJEMPLO, rol: otroRol }));
      expect(conOtroRol.status).toBe(403);
      expect(((await conOtroRol.json()) as { codigo: string }).codigo).toBe('ACCESO_DENEGADO');
    },
  );
});

describe('Contrato OpenAPI · sentido código a especificación', () => {
  it('toda ruta registrada en la aplicación está documentada (y no sobra ninguna)', () => {
    const pila = (app as unknown as { router: { stack: CapaExpress[] } }).router.stack;
    // Las rutas de documentación (/api/docs…, /api/openapi.yaml) sirven el propio contrato y no forman parte de él: se excluyen explícitamente.
    const esDocumentacion = (ruta: string): boolean => /^GET \/api\/(docs|openapi\.yaml)/.test(ruta);
    const reales = listarRutasReales(pila).filter((r) => !esDocumentacion(r)).map((r) => aFormatoOpenApi(r)).sort();
    const documentadas = operaciones(especificacion).map((o) => `${o.metodo} ${o.ruta}`).sort();
    expect(reales.length).toBeGreaterThan(0);
    expect(documentadas).toEqual(reales);
  });
});

describe('Contrato OpenAPI · consistencia de la especificación', () => {
  const todas = operaciones(especificacion);

  it('declara primero el mismo origen como servidor y luego el local, para probar desde la documentación', () => {
    const servidores = especificacion['servers'] as { url: string }[];
    expect(servidores.map((s) => s.url)).toEqual(['/', 'http://localhost:3000']);
  });

  it('solo la operación de inicio de sesión y la de salud omiten security; las demás declaran bearerAuth', () => {
    for (const o of todas) {
      const seguridad = o.definicion['security'] as unknown[] | undefined;
      if (['consultarSalud', 'iniciarSesion'].includes(o.definicion['operationId'] as string)) {
        expect(seguridad).toEqual([]);
      } else {
        expect(seguridad, `${o.metodo} ${o.ruta}`).toEqual([{ bearerAuth: [] }]);
      }
    }
  });

  it('cada operationId existe, es único y está en camelCase', () => {
    const ids = todas.map((o) => o.definicion['operationId']);
    expect(ids.every((id) => typeof id === 'string' && /^[a-z][A-Za-z0-9]*$/.test(id))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('cada operación protegida declara las respuestas 401 y 403, y toda operación declara etiqueta', () => {
    for (const operacion of todas) {
      expect((operacion.definicion['tags'] as unknown[] | undefined)?.length, `${operacion.metodo} ${operacion.ruta}`).toBeGreaterThan(0);
      if (!esProtegida(operacion)) continue;
      const estados = Object.keys(respuestasDe(operacion));
      expect(estados, `${operacion.metodo} ${operacion.ruta}`).toEqual(expect.arrayContaining(['401', '403']));
    }
  });

  it('cada código de error de traductorErrores.ts aparece en algún ejemplo de la especificación', () => {
    const fuente = readFileSync(rutaTraductor, 'utf8');
    const codigosCodigo = new Set([...fuente.matchAll(/'([A-Z][A-Z_]{3,})'/g)].map((m) => m[1]!));
    expect(codigosCodigo.size).toBeGreaterThan(20);
    const codigosEspecificacion = new Set<string>();
    for (const operacion of operaciones(especificacionResuelta)) {
      for (const respuesta of Object.values(respuestasDe(operacion))) {
        for (const contenido of Object.values((respuesta['content'] ?? {}) as Record<string, Objeto>)) {
          for (const { valor } of ejemplosDeContenido(contenido)) {
            const codigo = (valor as { codigo?: unknown } | null)?.codigo;
            if (typeof codigo === 'string') codigosEspecificacion.add(codigo);
          }
        }
      }
    }
    expect([...codigosCodigo].filter((c) => !codigosEspecificacion.has(c))).toEqual([]);
  });
});

describe('Contrato OpenAPI · ejemplos válidos contra su esquema', () => {
  it('los ejemplos de solicitud y de respuesta cumplen el esquema declarado', async () => {
    const errores: string[] = [];
    let comprobados = 0;
    for (const operacion of operaciones(especificacionResuelta)) {
      const nombre = `${operacion.metodo} ${operacion.ruta}`;
      const cuerpo = (operacion.definicion['requestBody'] ?? {}) as Objeto;
      const contenidos = [
        ...Object.values((cuerpo['content'] ?? {}) as Record<string, Objeto>).map((c) => [`${nombre} solicitud`, c] as const),
        ...Object.entries(respuestasDe(operacion)).flatMap(([estado, r]) =>
          Object.values((r['content'] ?? {}) as Record<string, Objeto>).map((c) => [`${nombre} ${estado}`, c] as const),
        ),
      ];
      for (const [etiqueta, contenido] of contenidos) {
        const esquema = contenido['schema'] as Objeto | undefined;
        if (esquema === undefined) continue;
        for (const { nombre: ejemplo, valor } of ejemplosDeContenido(contenido)) {
          comprobados += 1;
          errores.push(...validarValor(valor, esquema, `${etiqueta} (${ejemplo})`));
        }
      }
    }
    expect(comprobados).toBeGreaterThan(0);
    expect(errores).toEqual([]);
  });
});
