import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { CuentaRepository, PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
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
      lenguajes: [{ id: 1, nombre: 'Java', plantillaCodigo: 'class Main {}' }, { id: 3, nombre: 'Python', plantillaCodigo: null }],
      casos: [
        { id: 'c-1', orden: 1, entrada: '1 2', salidaEsperada: '3', esOculto: false },
        { id: 'c-2', orden: 2, entrada: '5 5', salidaEsperada: '10', esOculto: true },
      ],
    },
  ],
  asignados: ['7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18'],
  tieneEnvios: true,
};

const servidores: Server[] = [];
const busquedas: Array<string | undefined> = [];
const cambios: Array<[string, boolean]> = [];
const idCandidatoExistente = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
async function levantar(falla?: Error) {
  const consultasRepository: AdministradorConsultasRepository = {
    listarCandidatos: async (busqueda) => {
      busquedas.push(busqueda);
      if (falla) throw falla;
      return busqueda === 'nadie' ? [] : [
        { id: 'u-1', nombre: 'Ana', correo: 'ana@ejemplo.com', activo: true, fechaCreacion: '2030-01-01T00:00:00.000Z', cantidadAssessmentsAsignados: 3, hashContrasena: 'secreto' } as never,
      ];
    },
    listarAssessments: async () => [
      { id: idAssessment, nombre: 'Backend', descripcion: 'x', tiempoLimiteMin: 60, cantidadPreguntas: 2, preguntasRegistradas: 1, completo: false, activo: true, tieneEnvios: true },
    ],
    obtenerAssessment: async (id) => (id === idAssessment ? detalle : null),
  };
  const cuentaRepository: CuentaRepository = {
    estaActiva: async () => true,
    cambiarEstadoCandidato: async (id, activo) => {
      cambios.push([id, activo]);
      return id === idCandidatoExistente ? { id, nombre: 'Ana', correo: 'ana@ejemplo.com', activo } : null;
    },
  };
  const app = crearApp({ usuarioRepository, passwordHasher, tokenIssuer: tokenIssuer, consultasRepository, cuentaRepository });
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
        { id: idAssessment, nombre: 'Backend', descripcion: 'x', tiempoLimiteMin: 60, cantidadPreguntas: 2, preguntasRegistradas: 1, completo: false, activo: true, tieneEnvios: true },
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
      candidatos: [{ id: 'u-1', nombre: 'Ana', correo: 'ana@ejemplo.com', activo: true, fechaCreacion: '2030-01-01T00:00:00.000Z', cantidadAssessmentsAsignados: 3 }],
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
      { id: 1, nombre: 'Java', plantillaCodigo: 'class Main {}' },
      { id: 3, nombre: 'Python', plantillaCodigo: null },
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

describe('HU-R2-004 · Listado y búsqueda de candidatos (HTTP)', () => {
  it('con ?busqueda= pasa el término al caso de uso', async () => {
    const base = await levantar();
    busquedas.length = 0;
    const respuesta = await consultar(`${base}/api/administracion/candidatos?busqueda=${encodeURIComponent(' Ána_% ')}`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    expect(busquedas).toEqual(['Ána_%']);
  });

  it('sin coincidencias responde 200 con lista vacía', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/candidatos?busqueda=nadie`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ candidatos: [] });
  });

  it('un candidato no puede listar (403)', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/candidatos?busqueda=a`, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
  });
});

describe('HU-R2-005 · Desactivación y reactivación de candidato (HTTP)', () => {
  const patch = (base: string, id: string, cuerpo: unknown, token?: string) =>
    fetch(`${base}/api/administracion/candidatos/${id}/estado`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify(cuerpo),
    });

  it('desactiva y responde 200 con el candidato', async () => {
    const base = await levantar();
    cambios.length = 0;
    const respuesta = await patch(base, idCandidatoExistente, { activo: false }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ id: idCandidatoExistente, nombre: 'Ana', correo: 'ana@ejemplo.com', activo: false });
    expect(cambios).toEqual([[idCandidatoExistente, false]]);
  });

  it('reactiva con activo true', async () => {
    const base = await levantar();
    const respuesta = await patch(base, idCandidatoExistente, { activo: true }, await tokenDe(Rol.Administrador));
    expect((await respuesta.json()).activo).toBe(true);
  });

  it('responde 404 CANDIDATO_NO_ENCONTRADO si no existe o no es candidato', async () => {
    const base = await levantar();
    const respuesta = await patch(base, '00000000-0000-4000-8000-000000000000', { activo: false }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(404);
    expect((await respuesta.json()).codigo).toBe('CANDIDATO_NO_ENCONTRADO');
  });

  it('responde 400 si activo no es booleano y 400 con id inválido', async () => {
    const base = await levantar();
    const token = await tokenDe(Rol.Administrador);
    const sinActivo = await patch(base, idCandidatoExistente, { activo: 'no' }, token);
    expect(sinActivo.status).toBe(400);
    expect((await sinActivo.json()).codigo).toBe('CAMPOS_OBLIGATORIOS');
    expect((await patch(base, 'abc', { activo: false }, token)).status).toBe(400);
  });

  it('exige sesión (401) y rol administrador (403)', async () => {
    const base = await levantar();
    expect((await patch(base, idCandidatoExistente, { activo: false })).status).toBe(401);
    expect((await patch(base, idCandidatoExistente, { activo: false }, await tokenDe(Rol.Candidato))).status).toBe(403);
  });
});
