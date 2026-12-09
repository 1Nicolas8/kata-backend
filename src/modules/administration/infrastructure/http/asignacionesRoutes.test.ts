import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';
import type { AsignacionRepository } from '../../application/ports.js';
import {
  AsignacionDuplicada,
  AssessmentIncompleto,
  AssessmentNoEncontrado,
  CandidatoNoEncontrado,
} from '../../domain/errors.js';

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
const candidatoA = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';

const servidores: Server[] = [];
async function levantar(falla?: Error) {
  const llamadas: Array<{ idAssessment: string; candidatos: readonly string[] }> = [];
  const asignacionRepository: AsignacionRepository = {
    asignar: async (id, candidatos) => {
      if (falla) throw falla;
      llamadas.push({ idAssessment: id, candidatos });
      return candidatos.map((idCandidato, i) => ({ id: `a-${i + 1}`, idAssessment: id, idCandidato, estado: 'Pendiente' }));
    },
  };
  const app = crearApp({ usuarioRepository, passwordHasher, tokenIssuer: tokenIssuer, asignacionRepository });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return { llamadas, base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` };
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

const tokenDe = (rol: IdRol) => tokenIssuer.emitir({ sub: 'u-admin', rol });
async function enviar(url: string, cuerpo: unknown, token?: string): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(cuerpo),
  });
}
const ruta = (base: string, id = idAssessment) => `${base}/api/administracion/assessments/${id}/asignaciones`;

interface CuerpoError {
  codigo: string;
  campos?: string[];
  faltantes?: string[];
}

describe('HU-R1-007 · Asignación exitosa (HTTP)', () => {
  it('responde 201 con las asignaciones en estado Pendiente', async () => {
    const { base, llamadas } = await levantar();
    const respuesta = await enviar(ruta(base), { idsCandidatos: [candidatoA] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(201);
    expect(await respuesta.json()).toEqual({
      asignaciones: [{ id: 'a-1', idAssessment, idCandidato: candidatoA, estado: 'Pendiente' }],
    });
    expect(llamadas).toEqual([{ idAssessment, candidatos: [candidatoA] }]);
  });

  it('responde 401 sin token', async () => {
    const { base, llamadas } = await levantar();
    expect((await enviar(ruta(base), { idsCandidatos: [candidatoA] })).status).toBe(401);
    expect(llamadas).toHaveLength(0);
  });

  it('responde 403 a un candidato', async () => {
    const { base, llamadas } = await levantar();
    const respuesta = await enviar(ruta(base), { idsCandidatos: [candidatoA] }, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
    expect(llamadas).toHaveLength(0);
  });

  it('responde 400 IDENTIFICADOR_INVALIDO cuando el id del assessment no es UUID', async () => {
    const { base, llamadas } = await levantar();
    const respuesta = await enviar(ruta(base, 'no-es-uuid'), { idsCandidatos: [candidatoA] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('IDENTIFICADOR_INVALIDO');
    expect(llamadas).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS cuando no llega la lista de candidatos', async () => {
    const { base } = await levantar();
    const respuesta = await enviar(ruta(base), {}, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as CuerpoError;
    expect(cuerpo.codigo).toBe('CAMPOS_OBLIGATORIOS');
    expect(cuerpo.campos).toEqual(['idsCandidatos']);
  });

  it('responde 400 IDENTIFICADOR_INVALIDO cuando un candidato no es UUID', async () => {
    const { base, llamadas } = await levantar();
    const respuesta = await enviar(ruta(base), { idsCandidatos: ['x'] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('IDENTIFICADOR_INVALIDO');
    expect(llamadas).toHaveLength(0);
  });

  it('responde 404 ASSESSMENT_NO_ENCONTRADO cuando el assessment no existe', async () => {
    const { base } = await levantar(new AssessmentNoEncontrado());
    const respuesta = await enviar(ruta(base), { idsCandidatos: [candidatoA] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('ASSESSMENT_NO_ENCONTRADO');
  });

  it('responde 404 CANDIDATO_NO_ENCONTRADO cuando algún candidato no existe o no tiene rol Candidato', async () => {
    const { base } = await levantar(new CandidatoNoEncontrado());
    const respuesta = await enviar(ruta(base), { idsCandidatos: [candidatoA] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('CANDIDATO_NO_ENCONTRADO');
  });
});

describe('HU-R1-007 · Asignación duplicada (HTTP)', () => {
  it('responde 409 ASIGNACION_DUPLICADA', async () => {
    const { base } = await levantar(new AsignacionDuplicada());
    const respuesta = await enviar(ruta(base), { idsCandidatos: [candidatoA] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(409);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('ASIGNACION_DUPLICADA');
  });
});

describe('HU-R1-007 · Assessment incompleto (HTTP)', () => {
  it('responde 409 ASSESSMENT_INCOMPLETO con lo que falta completar', async () => {
    const { base } = await levantar(new AssessmentIncompleto(['La pregunta 2 no tiene casos de prueba ocultos.']));
    const respuesta = await enviar(ruta(base), { idsCandidatos: [candidatoA] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(409);
    const cuerpo = (await respuesta.json()) as CuerpoError;
    expect(cuerpo.codigo).toBe('ASSESSMENT_INCOMPLETO');
    expect(cuerpo.faltantes).toEqual(['La pregunta 2 no tiene casos de prueba ocultos.']);
  });
});

describe('HU-R1-007 · Error inesperado (HTTP)', () => {
  it('responde 500 sin filtrar el mensaje interno', async () => {
    const { base } = await levantar(new Error('detalle interno de la base'));
    const respuesta = await enviar(ruta(base), { idsCandidatos: [candidatoA] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(await respuesta.json())).not.toContain('detalle interno');
  });
});
