import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';
import type { CierreAutomaticoRepository } from '../../../presentation/application/ports.js';
import type { EnvioDetalleFila, ResultadoAsignacionFila, ResultadosAdministradorRepository } from '../../application/ports.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const ahora = new Date('2030-01-01T10:00:00Z');
const tokenIssuer = new JwtTokenIssuer({ llave, clock: () => ahora });
const usuarioRepository: UsuarioRepository = {
  buscarPorCorreo: async () => null,
  crear: async () => {
    throw new Error('no se usa');
  },
};
const passwordHasher: PasswordHasher = { hashear: async (c) => `hash:${c}`, verificar: async () => false };
const idAsignacion = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = 'a1b2c3d4-0000-4000-8000-000000000001';
const idPregunta = 'b1b2c3d4-0000-4000-8000-000000000002';
const idEnvio = 'c1b2c3d4-0000-4000-8000-000000000003';

const cabecera: ResultadoAsignacionFila = {
  idAsignacion,
  candidato: { id: idCandidato, nombre: 'Ana', correo: 'ana@ejemplo.com' },
  assessment: { id: idAssessment, nombre: 'Backend' },
  idEstado: 3,
  fechaInicio: new Date('2030-01-01T09:00:00Z'),
  fechaFin: new Date('2030-01-01T09:30:00Z'),
  tiempoLimiteMin: 60,
  puntajeObtenido: 15,
  puntajeMaximo: 30,
  fechaAceptacionGrabacion: new Date('2030-01-01T08:59:30Z'),
  urlGrabacion: 'https://ph.example/replay/abc',
};
const envio: EnvioDetalleFila = {
  id: idEnvio,
  idAsignacion,
  idPregunta,
  codigoFuente: 'print(1)',
  idLenguaje: 3,
  idEstado: 1,
  fechaEnvio: new Date('2030-01-01T09:20:00Z'),
  salidaCompilacion: null,
  casosExitosos: 1,
  casosTotales: 1,
  puntajeObtenido: 10,
  casos: [{ entrada: '', salidaEsperada: '1', salidaObtenida: '1', exitoso: true, error: null, tiempoMs: 5, esOculto: true }],
};

const servidores: Server[] = [];
const filtros: unknown[] = [];
const cierres: Date[] = [];
async function levantar(falla?: Error) {
  const resultadosRepository: ResultadosAdministradorRepository = {
    listarResultados: async (filtro) => {
      filtros.push(filtro);
      if (falla) throw falla;
      return filtro.idAssessment === '00000000-0000-4000-8000-000000000000' ? [] : [cabecera];
    },
    buscarResultado: async (id) =>
      id === idAsignacion
        ? {
            cabecera,
            preguntas: [{ id: idPregunta, titulo: 'Suma', orden: 1, puntajeMaximo: 10, idLenguaje: 3, casosExitosos: 1, casosTotales: 1, puntajeObtenido: 10, cantidadEnvios: 1 }],
          }
        : null,
    listarEnvios: async () => [
      { id: idEnvio, fechaEnvio: new Date('2030-01-01T09:20:00Z'), idLenguaje: 3, idEstado: 1, casosExitosos: 1, casosTotales: 1, puntajeObtenido: 10, esCalificado: true },
    ],
    buscarEnvio: async (id) => (id === idEnvio ? envio : null),
  };
  const cierreAutomaticoRepository: CierreAutomaticoRepository = {
    finalizarVencidos: async (fecha) => {
      cierres.push(fecha);
      return 0;
    },
  };
  const app = crearApp({ usuarioRepository, passwordHasher, tokenIssuer, resultadosRepository, cierreAutomaticoRepository, clock: () => ahora });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
}
afterEach(async () => {
  filtros.length = 0;
  cierres.length = 0;
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

const tokenDe = (rol: IdRol) => tokenIssuer.emitir({ sub: 'u-1', rol });
async function consultar(url: string, token?: string): Promise<Response> {
  return fetch(url, { headers: token === undefined ? {} : { Authorization: `Bearer ${token}` } });
}
const rutas = (base: string) => [
  `${base}/api/administracion/resultados`,
  `${base}/api/administracion/resultados/${idAsignacion}`,
  `${base}/api/administracion/resultados/${idAsignacion}/preguntas/${idPregunta}/envios`,
  `${base}/api/administracion/envios/${idEnvio}`,
];

describe('HU-R2-006 · Acceso a los resultados (HTTP)', () => {
  it('sin token responde 401 y con rol Candidato responde 403 en todas las rutas', async () => {
    const base = await levantar();
    const candidato = await tokenDe(Rol.Candidato);
    for (const url of rutas(base)) {
      expect((await consultar(url)).status).toBe(401);
      const respuesta = await consultar(url, candidato);
      expect(respuesta.status).toBe(403);
      expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ACCESO_DENEGADO');
    }
  });
});

describe('HU-R2-006 · Listado de resultados (HTTP)', () => {
  it('responde 200 con candidato, assessment, estado, puntajes, tiempo consumido y fecha de fin', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/resultados`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
      resultados: [
        {
          idAsignacion,
          candidato: { id: idCandidato, nombre: 'Ana', correo: 'ana@ejemplo.com' },
          assessment: { id: idAssessment, nombre: 'Backend' },
          estado: 'Finalizada',
          puntajeObtenido: 15,
          puntajeMaximo: 30,
          tiempoConsumidoSegundos: 1800,
          fechaFin: '2030-01-01T09:30:00.000Z',
          grabacion: { aceptadaEn: '2030-01-01T08:59:30.000Z', url: 'https://ph.example/replay/abc' },
        },
      ],
    });
    expect(cierres).toEqual([ahora]);
  });

  it('pasa los filtros idAssessment e idCandidato combinados', async () => {
    const base = await levantar();
    await consultar(`${base}/api/administracion/resultados?idAssessment=${idAssessment}&idCandidato=${idCandidato}`, await tokenDe(Rol.Administrador));
    expect(filtros).toEqual([{ idAssessment, idCandidato }]);
  });

  it('un filtro con formato inválido responde 400 IDENTIFICADOR_INVALIDO', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/resultados?idCandidato=abc`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('IDENTIFICADOR_INVALIDO');
  });

  it('HU-R2-006 · Sin resultados: responde 200 con lista vacía', async () => {
    const base = await levantar();
    const respuesta = await consultar(
      `${base}/api/administracion/resultados?idAssessment=00000000-0000-4000-8000-000000000000`,
      await tokenDe(Rol.Administrador),
    );
    expect(await respuesta.json()).toEqual({ resultados: [] });
  });

  it('un error del repositorio se traduce a 500 sin filtrar detalles', async () => {
    const base = await levantar(new Error('fallo interno con detalle'));
    const respuesta = await consultar(`${base}/api/administracion/resultados`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(500);
    expect(JSON.stringify(await respuesta.json())).not.toContain('detalle');
  });
});

describe('HU-R2-006 · Detalle por pregunta (HTTP)', () => {
  it('responde 200 con el encabezado y las preguntas, sin código fuente', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/resultados/${idAsignacion}`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(JSON.parse(texto)).toMatchObject({
      idAsignacion,
      estado: 'Finalizada',
      grabacion: { aceptadaEn: '2030-01-01T08:59:30.000Z', url: 'https://ph.example/replay/abc' },
      preguntas: [{ id: idPregunta, lenguaje: { id: 3, nombre: 'Python' }, casosExitosos: 1, casosTotales: 1, cantidadEnvios: 1, sinEnvios: false }],
    });
    expect(texto).not.toContain('codigoFuente');
  });

  it('una asignación inexistente responde 404 ASIGNACION_NO_ENCONTRADA', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/resultados/00000000-0000-4000-8000-000000000000`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ASIGNACION_NO_ENCONTRADA');
  });
});

describe('HU-R2-007 · Historial de envíos (HTTP)', () => {
  it('responde 200 con los envíos y el calificado identificado, sin código fuente', async () => {
    const base = await levantar();
    const respuesta = await consultar(
      `${base}/api/administracion/resultados/${idAsignacion}/preguntas/${idPregunta}/envios`,
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(JSON.parse(texto)).toEqual({
      envios: [
        { id: idEnvio, fechaEnvio: '2030-01-01T09:20:00.000Z', lenguaje: { id: 3, nombre: 'Python' }, estado: 'Calificado', casosExitosos: 1, casosTotales: 1, puntajeObtenido: 10, esCalificado: true },
      ],
    });
    expect(texto).not.toContain('print(1)');
  });

  it('una pregunta ajena al assessment responde 404 PREGUNTA_NO_ENCONTRADA_EN_ASIGNACION', async () => {
    const base = await levantar();
    const respuesta = await consultar(
      `${base}/api/administracion/resultados/${idAsignacion}/preguntas/00000000-0000-4000-8000-000000000000/envios`,
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('PREGUNTA_NO_ENCONTRADA_EN_ASIGNACION');
  });
});

describe('HU-R2-007 · Código calificado (HTTP)', () => {
  it('responde 200 con el código, el lenguaje, la fecha y el resultado por caso, incluidos los ocultos', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/envios/${idEnvio}`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({
      id: idEnvio,
      codigoFuente: 'print(1)',
      lenguaje: { id: 3, nombre: 'Python' },
      fechaEnvio: '2030-01-01T09:20:00.000Z',
      estado: 'Calificado',
      salidaCompilacion: null,
      casos: [{ entrada: '', salidaEsperada: '1', salidaObtenida: '1', exitoso: true, error: null, tiempoMs: 5, esOculto: true }],
    });
  });

  it('un envío inexistente responde 404 ENVIO_NO_ENCONTRADO', async () => {
    const base = await levantar();
    const respuesta = await consultar(`${base}/api/administracion/envios/00000000-0000-4000-8000-000000000000`, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ENVIO_NO_ENCONTRADO');
  });
});
