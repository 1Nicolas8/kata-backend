import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';
import type { AssessmentDetalleBase, AdministradorConsultasRepository } from '../../application/ports.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const tokenIssuer = new JwtTokenIssuer({ llave, clock: () => new Date('2030-01-01T10:00:00Z') });
const usuarioRepository: UsuarioRepository = {
  buscarPorCorreo: async () => null,
  crear: async () => {
    throw new Error('no se usa');
  },
};
const passwordHasher: PasswordHasher = { hashear: async (c) => `hash:${c}`, verificar: async () => false };
const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';

const detalle: AssessmentDetalleBase = {
  id: idAssessment,
  nombre: 'Backend',
  descripcion: 'Evaluación',
  tiempoLimiteMin: 60,
  cantidadPreguntas: 2,
  activo: true,
  preguntas: [
    {
      id: 'p-1',
      orden: 1,
      titulo: 'Suma',
      descripcion: 'x',
      puntaje: 10,
      lenguajes: [{ id: 1, plantillaCodigo: 'class Main {}' }, { id: 3, plantillaCodigo: null }],
      casos: [
        { id: 'c-1', orden: 1, entrada: '1 2', salidaEsperada: '3', esOculto: false },
        { id: 'c-2', orden: 2, entrada: '5 5', salidaEsperada: '10', esOculto: true },
      ],
    },
  ],
  asignados: ['7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18'],
};

const servidores: Server[] = [];
async function levantar(falla?: Error) {
  const consultasRepository: AdministradorConsultasRepository = {
    listarCandidatos: async () => {
      if (falla) throw falla;
      return [
        { id: 'u-1', nombre: 'Ana', correo: 'ana@ejemplo.com', activo: true, fechaCreacion: '2030-01-01T00:00:00.000Z', hashContrasena: 'secreto' } as never,
      ];
    },
    listarAssessments: async () => [
      { id: idAssessment, nombre: 'Backend', descripcion: 'x', tiempoLimiteMin: 60, cantidadPreguntas: 2, preguntasRegistradas: 1, completo: false, activo: true },
    ],
    obtenerAssessment: async (id) => (id === idAssessment ? detalle : null),
  };
  const app = crearApp({ usuarioRepository, passwordHasher, tokenIssuer: tokenIssuer, consultasRepository });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

const tokenDe = (rol: IdRol) => tokenIssuer.emitir({ sub: 'u-admin', rol });
async function consultar(url: string, token?: string): Promise<Response> {
  return fetch(url, { headers: token === undefined ? {} : { Authorization: `Bearer ${token}` } });
}
const rutas = (base: string) => [
  `${base}/api/administracion/candidatos`,
  `${base}/api/administracion/assessments`,
  `${base}/api/administracion/assessments/${idAssessment}`,
];

describe('HU-R1-004 · Listado de assessments (HTTP)', () => {
  it('responde 200 con cada assessment y su conteo de preguntas registradas', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/assessments`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
      assessments: [
        { id: idAssessment, nombre: 'Backend', descripcion: 'x', tiempoLimiteMin: 60, cantidadPreguntas: 2, preguntasRegistradas: 1, completo: false, activo: true },
      ],
    });
  });
});

describe('Listado de candidatos para el administrador (HTTP)', () => {
  it('responde 200 con los campos del contrato y sin hash', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/candidatos`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(JSON.parse(texto)).toEqual({
      candidatos: [{ id: 'u-1', nombre: 'Ana', correo: 'ana@ejemplo.com', activo: true, fechaCreacion: '2030-01-01T00:00:00.000Z' }],
    });
    expect(texto.toLowerCase()).not.toContain('hash');
    expect(texto).not.toContain('secreto');
  });

  it('un error del repositorio se traduce a 500 sin filtrar detalles', async () => {
    const base = await levantar(new Error('fallo interno con detalle'));
    const respuesta = await consultar(`${base}/api/administracion/candidatos`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(await respuesta.json())).not.toContain('detalle');
  });
});

describe('HU-R1-006 · Casos mínimos por pregunta: detalle del assessment (HTTP)', () => {
  it('responde 200 con preguntas, casos ocultos completos, asignados y faltantes', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/assessments/${idAssessment}`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    const cuerpo = await respuesta.json();
    expect(cuerpo).toEqual({
      ...detalle,
      faltantes: ['Falta 1 pregunta por registrar (hay 1 de 2).'],
    });
    expect(cuerpo.preguntas[0].casos[1]).toEqual({ id: 'c-2', orden: 2, entrada: '5 5', salidaEsperada: '10', esOculto: true });
    expect(JSON.stringify(cuerpo).toLowerCase()).not.toContain('hash');
  });

  it('responde 404 ASSESSMENT_NO_ENCONTRADO si no existe', async () => {
    const base = await levantar();
    const respuesta = await consultar(
      `${base}/api/administracion/assessments/00000000-0000-4000-8000-000000000000`,
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(404);
    expect((await respuesta.json()).codigo).toBe('ASSESSMENT_NO_ENCONTRADO');
  });

  it('responde 400 IDENTIFICADOR_INVALIDO con un UUID inválido', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/assessments/abc`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect((await respuesta.json()).codigo).toBe('IDENTIFICADOR_INVALIDO');
  });
});

describe('HU-R1-005 · Plantilla de código por lenguaje (HTTP)', () => {
  it('el detalle del administrador devuelve cada lenguaje como objeto con su plantilla o null', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/assessments/${idAssessment}`, await tokenDe(Rol.Administrador));
    const cuerpo = await respuesta.json();
    expect(cuerpo.preguntas[0].lenguajes).toEqual([
      { id: 1, plantillaCodigo: 'class Main {}' },
      { id: 3, plantillaCodigo: null },
    ]);
  });
});

describe('Protección de las lecturas del administrador (HTTP)', () => {
  it('rechaza con 401 sin token', async () => {
    const base = await levantar();
    for (const url of rutas(base)) expect((await consultar(url)).status).toBe(401);
  });

  it('rechaza con 403 a un candidato', async () => {
    const base = await levantar();
    const token = await tokenDe(Rol.Candidato);
    for (const url of rutas(base)) expect((await consultar(url, token)).status).toBe(403);
  });
});
