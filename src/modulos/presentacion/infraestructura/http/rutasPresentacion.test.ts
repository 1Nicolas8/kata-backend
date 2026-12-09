import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { HasheadorClave, RepositorioUsuarios } from '../../../autenticacion/aplicacion/puertos.js';
import { Rol, type IdRol } from '../../../autenticacion/dominio/roles.js';
import { EmisorJwt } from '../../../autenticacion/infraestructura/emisorJwt.js';
import type { AsignacionCandidato, RepositorioPresentacion } from '../../aplicacion/puertos.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const emisor = new EmisorJwt({ llave, reloj: () => new Date('2030-01-01T10:00:00Z') });
const repositorioUsuarios: RepositorioUsuarios = {
  buscarPorCorreo: async () => null,
  crear: async () => {
    throw new Error('no se usa');
  },
};
const hasheador: HasheadorClave = { hashear: async (c) => `hash:${c}`, verificar: async () => false };
const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const candidatoA = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const candidatoB = '22222222-2222-4222-8222-222222222222';
const inicio = new Date('2030-01-01T10:00:00.000Z');

const servidores: Server[] = [];
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

/** La asignación pertenece a candidatoA. */
async function levantar(opciones: { idEstado?: number; segundos?: number; falla?: Error } = {}) {
  const { idEstado = 2, segundos = 600, falla } = opciones;
  const estado = { idEstado, fechaInicio: idEstado === 1 ? null : inicio };
  const consultasListado: string[] = [];
  const repositorioPresentacion: RepositorioPresentacion = {
    listarAsignaciones: async (idCandidato) => {
      if (falla) throw falla;
      consultasListado.push(idCandidato);
      const propia: AsignacionCandidato = {
        id: idAsignacion, ...estado, nombre: 'Algoritmos', descripcion: 'Desc', tiempoLimiteMin: 30, cantidadPreguntas: 1,
      };
      return idCandidato === candidatoA ? [propia] : [];
    },
    buscarAsignacion: async (id, idCandidato) => {
      if (falla) throw falla;
      if (id !== idAsignacion || idCandidato !== candidatoA) return null;
      return { id, ...estado, nombre: 'Algoritmos', descripcion: 'Desc', tiempoLimiteMin: 30, cantidadPreguntas: 1 };
    },
    listarPreguntas: async () => [
      {
        id: 'p1', orden: 1, titulo: 'Suma', descripcion: 'x', puntaje: 10, respondida: false, puntajeObtenido: 0,
        casos: [
          { entrada: '1 2', salidaEsperada: '3', esOculto: false },
          { entrada: 'SECRETO-ENTRADA-1', salidaEsperada: 'SECRETO-ESPERADA-1', esOculto: true },
        ],
      },
    ],
    iniciar: async (_id, _c, ahora) => {
      if (estado.idEstado === 1) {
        estado.idEstado = 2;
        estado.fechaInicio = ahora;
      }
    },
    finalizar: async () => {
      estado.idEstado = 3;
    },
  };
  const app = crearApp({
    repositorioUsuarios, hasheador, emisorToken: emisor, repositorioPresentacion,
    reloj: () => new Date(inicio.getTime() + segundos * 1000),
  });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return { base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/presentacion`, consultasListado };
}

const tokenDe = (rol: IdRol, sub = candidatoA) => emisor.emitir({ sub, rol });
async function pedir(url: string, metodo: 'GET' | 'POST', token?: string): Promise<Response> {
  return fetch(url, { method: metodo, headers: token === undefined ? {} : { Authorization: `Bearer ${token}` } });
}

describe('HU-R1-008 · Listado de assessments asignados (HTTP)', () => {
  it('responde 200 con los assessments del candidato autenticado', async () => {
    const { base } = await levantar();
    const respuesta = await pedir(`${base}/asignaciones`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
      asignaciones: [
        { id: idAsignacion, nombre: 'Algoritmos', descripcion: 'Desc', tiempoLimiteMin: 30, cantidadPreguntas: 1, estado: 'En curso' },
      ],
    });
  });
  it('responde 401 sin token', async () => {
    const { base } = await levantar();
    expect((await pedir(`${base}/asignaciones`, 'GET')).status).toBe(401);
  });
  it('responde 403 a un administrador', async () => {
    const { base } = await levantar();
    expect((await pedir(`${base}/asignaciones`, 'GET', await tokenDe(Rol.Administrador))).status).toBe(403);
  });
});

describe('HU-R1-008 · Sin assessments asignados (HTTP)', () => {
  it('responde 200 con lista vacía y el mensaje', async () => {
    const { base } = await levantar();
    const respuesta = await pedir(`${base}/asignaciones`, 'GET', await tokenDe(Rol.Candidato, candidatoB));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ asignaciones: [], mensaje: 'No tienes evaluaciones asignadas.' });
  });
});

describe('HU-R1-008 · Solo assessments propios (HTTP)', () => {
  it('el candidato se identifica solo con la sesión: ignora un idCandidato de la cadena de consulta', async () => {
    const { base, consultasListado } = await levantar();
    const respuesta = await pedir(`${base}/asignaciones?idCandidato=${candidatoA}`, 'GET', await tokenDe(Rol.Candidato, candidatoB));
    expect(consultasListado).toEqual([candidatoB]);
    expect(((await respuesta.json()) as { asignaciones: unknown[] }).asignaciones).toEqual([]);
  });
});

describe('HU-R1-009 · Inicio del assessment (HTTP)', () => {
  it('responde 200 con el detalle y sin cadenas de casos ocultos', async () => {
    const { base } = await levantar({ idEstado: 1, segundos: 0 });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto).not.toContain('SECRETO');
    expect(JSON.parse(texto)).toMatchObject({
      id: idAsignacion, estado: 'En curso', tiempoRestanteSegundos: 1800, puntajeAcumulado: 0,
      preguntas: [{ id: 'p1', estado: 'Sin responder', casosVisibles: [{ entrada: '1 2', salidaEsperada: '3' }] }],
    });
  });
  it('responde 400 con un identificador que no es UUID', async () => {
    const { base } = await levantar();
    const respuesta = await pedir(`${base}/asignaciones/no-es-uuid/iniciar`, 'POST', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('IDENTIFICADOR_INVALIDO');
  });
  it('responde 401 sin token y 403 a un administrador', async () => {
    const { base } = await levantar({ idEstado: 1 });
    expect((await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST')).status).toBe(401);
    expect((await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', await tokenDe(Rol.Administrador))).status).toBe(403);
  });
  it('responde 404 (no 403) cuando la asignación es de otro candidato', async () => {
    const { base } = await levantar({ idEstado: 1 });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', await tokenDe(Rol.Candidato, candidatoB));
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ASIGNACION_NO_ENCONTRADA');
  });
  it('responde 500 genérico ante un fallo inesperado', async () => {
    const { base } = await levantar({ falla: new Error('detalle interno') });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(await respuesta.json())).not.toContain('detalle interno');
  });
});

describe('HU-R1-009 · Reanudación del assessment (HTTP)', () => {
  it('responde 200 con el tiempo restante calculado en el servidor, sin casos ocultos', async () => {
    const { base } = await levantar({ segundos: 900 });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto).not.toContain('SECRETO');
    expect(JSON.parse(texto)).toMatchObject({ estado: 'En curso', tiempoRestanteSegundos: 900 });
  });
  it('responde 404 cuando la asignación es de otro candidato', async () => {
    const { base } = await levantar();
    expect((await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', await tokenDe(Rol.Candidato, candidatoB))).status).toBe(404);
  });
  it('responde 400 con un identificador inválido y 403 a un administrador', async () => {
    const { base } = await levantar();
    expect((await pedir(`${base}/asignaciones/xyz`, 'GET', await tokenDe(Rol.Candidato))).status).toBe(400);
    expect((await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', await tokenDe(Rol.Administrador))).status).toBe(403);
  });
});

describe('HU-R1-009 · Assessment finalizado (HTTP)', () => {
  it('responde 409 ASSESSMENT_FINALIZADO al iniciarlo o consultarlo', async () => {
    const { base } = await levantar({ idEstado: 3 });
    const token = await tokenDe(Rol.Candidato);
    for (const [url, metodo] of [[`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST'], [`${base}/asignaciones/${idAsignacion}`, 'GET']] as const) {
      const respuesta = await pedir(url, metodo, token);
      expect(respuesta.status).toBe(409);
      expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ASSESSMENT_FINALIZADO');
    }
  });
});

describe('HU-R1-009 · Detalle de un assessment Pendiente (HTTP)', () => {
  it('responde 409 ASSESSMENT_NO_INICIADO', async () => {
    const { base } = await levantar({ idEstado: 1 });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(409);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ASSESSMENT_NO_INICIADO');
  });
});

describe('HU-R1-010 · Tiempo agotado (HTTP)', () => {
  it('con el tiempo vencido finaliza y responde 409 ASSESSMENT_FINALIZADO', async () => {
    const { base } = await levantar({ segundos: 1800 });
    const token = await tokenDe(Rol.Candidato);
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', token);
    expect(respuesta.status).toBe(409);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ASSESSMENT_FINALIZADO');
    const listado = await pedir(`${base}/asignaciones`, 'GET', token);
    expect(((await listado.json()) as { asignaciones: Array<{ estado: string }> }).asignaciones[0]!.estado).toBe('Finalizada');
  });
});
