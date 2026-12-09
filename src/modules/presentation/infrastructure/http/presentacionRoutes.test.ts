import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';
import type { CodeExecutor, EnvioEjecutable, ResultadoEjecucion } from '../../../grading/application/codeExecutor.js';
import type { ConfiguracionGrabacion } from '../../domain/grabacion.js';
import type { AsignacionCandidato, EnvioARegistrar, PreguntaEjecutable, EnvioRepository, PresentacionRepository, ResultadoRepository } from '../../application/ports.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const tokenIssuer = new JwtTokenIssuer({ llave, clock: () => new Date('2030-01-01T10:00:00Z') });
const usuarioRepository: UsuarioRepository = {
  buscarPorCorreo: async () => null,
  crear: async () => {
    throw new Error('no se usa');
  },
};
const passwordHasher: PasswordHasher = { hashear: async (c) => `hash:${c}`, verificar: async () => false };
const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const candidatoA = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const candidatoB = '22222222-2222-4222-8222-222222222222';
const inicio = new Date('2030-01-01T10:00:00.000Z');
const configuracionGrabacion: ConfiguracionGrabacion = { host: 'https://ph.example', token: 'token-de-prueba' };
const aceptando = { aceptaGrabacion: true };

const servidores: Server[] = [];
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

/** La asignación pertenece a candidatoA. */
async function levantar(
  options: { idEstado?: number; segundos?: number; falla?: Error; resultado?: ResultadoEjecucion; respondida?: boolean; sinCasos?: boolean; cuentaActiva?: boolean; grabacion?: ConfiguracionGrabacion | null; aceptada?: boolean } = {},
) {
  const { idEstado = 2, segundos = 600, falla, resultado, respondida = false, sinCasos = false, cuentaActiva, grabacion = configuracionGrabacion, aceptada = idEstado !== 1 } = options;
  const urlsGuardadas: string[] = [];
  const finalizaciones: Date[] = [];
  const estado = { idEstado, fechaInicio: idEstado === 1 ? null : inicio, fechaFin: (idEstado === 3 ? inicio : null) as Date | null, grabacionAceptada: aceptada };
  const consultasListado: string[] = [];
  const presentacionRepository: PresentacionRepository = {
    listarAsignaciones: async (idCandidato) => {
      if (falla) throw falla;
      consultasListado.push(idCandidato);
      const propia: AsignacionCandidato = {
        id: idAsignacion, ...estado, nombre: 'Algoritmos', descripcion: 'Desc', tiempoLimiteMin: 30, cantidadPreguntas: 1, assessmentActivo: true,
      };
      return idCandidato === candidatoA ? [propia] : [];
    },
    buscarAsignacion: async (id, idCandidato) => {
      if (falla) throw falla;
      if (id !== idAsignacion || idCandidato !== candidatoA) return null;
      return { id, ...estado, nombre: 'Algoritmos', descripcion: 'Desc', tiempoLimiteMin: 30, cantidadPreguntas: 1, assessmentActivo: true };
    },
    listarPreguntas: async () => [
      {
        id: 'p1', orden: 1, titulo: 'Suma', descripcion: 'x', puntaje: 10, respondida, puntajeObtenido: respondida ? 7 : 0, lenguajes: [{ id: 2, plantillaCodigo: 'console.log(1);' }, { id: 3, plantillaCodigo: null }],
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
        estado.grabacionAceptada = true;
      }
    },
    guardarUrlGrabacion: async (_id, _c, url) => {
      urlsGuardadas.push(url);
    },
    finalizar: async (_id, _c, fechaFin) => {
      finalizaciones.push(fechaFin);
      if (estado.idEstado === 2) {
        estado.idEstado = 3;
        estado.fechaFin = fechaFin;
      }
    },
  };
  const idPregunta = '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';
  const pregunta: PreguntaEjecutable = {
    id: idPregunta,
    puntaje: 10,
    lenguajesPermitidos: [2, 3],
    casos: sinCasos
      ? []
      : [
          { id: 'c1', entrada: '1 2', salidaEsperada: '3', esOculto: false },
          { id: 'c2', entrada: 'SECRETO-ENTRADA-1', salidaEsperada: 'SECRETO-ESPERADA-1', esOculto: true },
        ],
  };
  const registrados: EnvioARegistrar[] = [];
  const ejecuciones: EnvioEjecutable[] = [];
  const envioRepository: EnvioRepository = {
    buscarPreguntaEjecutable: async (id, idCandidato, p) => (id === idAsignacion && idCandidato === candidatoA && p === idPregunta ? pregunta : null),
    registrarEnvio: async (envio) => {
      registrados.push(envio);
      return 'envio-1';
    },
  };
  const executor: CodeExecutor = {
    ejecutar: async (envio) => {
      ejecuciones.push(envio);
      return resultado ?? { tipo: 'ejecutado', casos: envio.casos.map((c) => ({ salidaObtenida: c.salidaEsperada, tiempoMs: 1, terminacion: 'normal' })) };
    },
  };
  const consultasResultados: Array<[string, string]> = [];
  const resultadoRepository: ResultadoRepository = {
    listarResultadosPreguntas: async (id, idCandidato) => {
      consultasResultados.push([id, idCandidato]);
      return [
        { id: 'p1', orden: 1, titulo: 'Suma', puntaje: 10, respondida: true, casosExitosos: 2, casosTotales: 2, puntajeObtenido: 10 },
        { id: 'p2', orden: 2, titulo: 'Resta', puntaje: 10, respondida: false, casosExitosos: 0, casosTotales: 2, puntajeObtenido: 0 },
      ];
    },
  };
  const app = crearApp({
    usuarioRepository, passwordHasher, tokenIssuer: tokenIssuer, presentacionRepository, envioRepository, resultadoRepository, executor,
    ...(cuentaActiva === undefined
      ? {}
      : { cuentaRepository: { estaActiva: async () => cuentaActiva, cambiarEstadoCandidato: async () => null } }),
    configuracionGrabacion: grabacion,
    clock: () => new Date(inicio.getTime() + segundos * 1000),
  });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return { base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/api/presentacion`, consultasResultados, consultasListado, registrados, ejecuciones, idPregunta, finalizaciones, urlsGuardadas };
}

const tokenDe = (rol: IdRol, sub = candidatoA) => tokenIssuer.emitir({ sub, rol });
async function pedir(url: string, metodo: 'GET' | 'POST' | 'PUT', token?: string, cuerpo?: unknown): Promise<Response> {
  return fetch(url, {
    method: metodo,
    headers: { ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }), ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
  });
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
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', await tokenDe(Rol.Candidato), aceptando);
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto).not.toContain('SECRETO');
    expect(JSON.parse(texto)).toMatchObject({
      id: idAsignacion, estado: 'En curso', tiempoRestanteSegundos: 1800, puntajeAcumulado: 0,
      preguntas: [{ id: 'p1', estado: 'Sin responder', casosVisibles: [{ entrada: '1 2', salidaEsperada: '3' }] }],
    });
  });
  it('HU-R1-005 · Plantilla de código por lenguaje (HTTP): iniciar incluye los lenguajes con su plantilla y sigue sin exponer casos ocultos', async () => {
    const { base } = await levantar({ idEstado: 1, segundos: 0 });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', await tokenDe(Rol.Candidato), aceptando);
    const texto = await respuesta.text();
    expect(texto).not.toContain('SECRETO');
    expect((JSON.parse(texto) as { preguntas: Array<{ lenguajes: unknown }> }).preguntas[0]!.lenguajes).toEqual([
      { id: 2, nombre: 'JavaScript', plantillaCodigo: 'console.log(1);' },
      { id: 3, nombre: 'Python', plantillaCodigo: null },
    ]);
  });
  it('HU-R1-005 · Plantilla de código por lenguaje (HTTP): el detalle por GET incluye los lenguajes con su plantilla y no expone casos ocultos', async () => {
    const { base } = await levantar();
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto).not.toContain('SECRETO');
    expect((JSON.parse(texto) as { preguntas: Array<{ lenguajes: unknown }> }).preguntas[0]!.lenguajes).toEqual([
      { id: 2, nombre: 'JavaScript', plantillaCodigo: 'console.log(1);' },
      { id: 3, nombre: 'Python', plantillaCodigo: null },
    ]);
  });
  it('responde 400 con un identificador que no es UUID', async () => {
    const { base } = await levantar();
    const respuesta = await pedir(`${base}/asignaciones/no-es-uuid/iniciar`, 'POST', await tokenDe(Rol.Candidato), aceptando);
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
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', await tokenDe(Rol.Candidato, candidatoB), aceptando);
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ASIGNACION_NO_ENCONTRADA');
  });
  it('responde 500 genérico ante un fallo inesperado', async () => {
    const { base } = await levantar({ falla: new Error('detalle interno') });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', await tokenDe(Rol.Candidato), aceptando);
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
      const respuesta = await pedir(url, metodo, token, metodo === 'POST' ? aceptando : undefined);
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

const cuerpoCodigo = { idLenguaje: 3, codigo: 'print(3)' };
async function publicar(url: string, cuerpo: unknown, token?: string): Promise<Response> {
  const cabeceras: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token !== undefined) cabeceras['Authorization'] = `Bearer ${token}`;
  return fetch(url, { method: 'POST', headers: cabeceras, body: JSON.stringify(cuerpo) });
}
const rutaAccion = (base: string, accion: 'ejecutar' | 'enviar', idPregunta: string, id = idAsignacion) =>
  `${base}/asignaciones/${id}/preguntas/${idPregunta}/${accion}`;
const codigoDe = async (r: Response) => ((await r.json()) as { codigo: string }).codigo;

describe('HU-R1-011 · Ejecutar código (HTTP)', () => {
  it('responde 200 con los casos visibles, sin persistir ni mostrar ocultos', async () => {
    const { base, idPregunta, registrados, ejecuciones } = await levantar();
    const respuesta = await publicar(rutaAccion(base, 'ejecutar', idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto).not.toContain('SECRETO');
    expect(JSON.parse(texto)).toEqual({
      compilacionExitosa: true,
      estado: 'Calificado',
      casos: [{ entrada: '1 2', salidaEsperada: '3', salidaObtenida: '3', exitoso: true }],
      tiempoRestanteSegundos: 1200,
    });
    expect(registrados).toEqual([]);
    expect(ejecuciones).toHaveLength(1);
  });
  it('muestra el error de compilación', async () => {
    const { base, idPregunta } = await levantar({ resultado: { tipo: 'errorCompilacion', mensaje: 'línea 2: error' } });
    const respuesta = await publicar(rutaAccion(base, 'ejecutar', idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({ compilacionExitosa: false, estado: 'Error de compilación', mensajeError: 'línea 2: error' });
  });
  it('responde 400 CODIGO_VACIO con el editor vacío y 400 CAMPOS_OBLIGATORIOS sin cuerpo', async () => {
    const { base, idPregunta, ejecuciones } = await levantar();
    const token = await tokenDe(Rol.Candidato);
    const vacio = await publicar(rutaAccion(base, 'ejecutar', idPregunta), { idLenguaje: 3, codigo: '  ' }, token);
    expect([vacio.status, await codigoDe(vacio)]).toEqual([400, 'CODIGO_VACIO']);
    const sinCuerpo = await publicar(rutaAccion(base, 'ejecutar', idPregunta), undefined, token);
    expect([sinCuerpo.status, await codigoDe(sinCuerpo)]).toEqual([400, 'CAMPOS_OBLIGATORIOS']);
    expect(ejecuciones).toEqual([]);
  });
  it('responde 400 LENGUAJE_NO_PERMITIDO_EN_PREGUNTA con un lenguaje no permitido', async () => {
    const { base, idPregunta } = await levantar();
    const respuesta = await publicar(rutaAccion(base, 'ejecutar', idPregunta), { idLenguaje: 1, codigo: 'x' }, await tokenDe(Rol.Candidato));
    expect([respuesta.status, await codigoDe(respuesta)]).toEqual([400, 'LENGUAJE_NO_PERMITIDO_EN_PREGUNTA']);
  });
  it('responde 400 con identificadores que no son UUID', async () => {
    const { base, idPregunta } = await levantar();
    const token = await tokenDe(Rol.Candidato);
    const preguntaMala = await publicar(rutaAccion(base, 'ejecutar', 'no-es-uuid'), cuerpoCodigo, token);
    const asignacionMala = await publicar(rutaAccion(base, 'ejecutar', idPregunta, 'no-es-uuid'), cuerpoCodigo, token);
    expect([preguntaMala.status, asignacionMala.status]).toEqual([400, 400]);
    expect(await codigoDe(preguntaMala)).toBe('IDENTIFICADOR_INVALIDO');
  });
  it('responde 404 con una asignación ajena y con una pregunta que no es del assessment', async () => {
    const { base, idPregunta } = await levantar();
    const ajena = await publicar(rutaAccion(base, 'ejecutar', idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato, candidatoB));
    expect([ajena.status, await codigoDe(ajena)]).toEqual([404, 'ASIGNACION_NO_ENCONTRADA']);
    const otraPregunta = await publicar(
      rutaAccion(base, 'ejecutar', '11111111-1111-4111-8111-111111111111'), cuerpoCodigo, await tokenDe(Rol.Candidato),
    );
    expect([otraPregunta.status, await codigoDe(otraPregunta)]).toEqual([404, 'PREGUNTA_NO_ENCONTRADA_EN_ASIGNACION']);
  });
  it('responde 409 TIEMPO_AGOTADO fuera de tiempo, y los errores de estado que corresponden', async () => {
    const vencido = await levantar({ segundos: 1800 });
    const r1 = await publicar(rutaAccion(vencido.base, 'ejecutar', vencido.idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato));
    expect([r1.status, await codigoDe(r1)]).toEqual([409, 'TIEMPO_AGOTADO']);
    const pendiente = await levantar({ idEstado: 1 });
    const r2 = await publicar(rutaAccion(pendiente.base, 'ejecutar', pendiente.idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato));
    expect([r2.status, await codigoDe(r2)]).toEqual([409, 'ASSESSMENT_NO_INICIADO']);
    const finalizado = await levantar({ idEstado: 3 });
    const r3 = await publicar(rutaAccion(finalizado.base, 'ejecutar', finalizado.idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato));
    expect([r3.status, await codigoDe(r3)]).toEqual([409, 'ASSESSMENT_FINALIZADO']);
  });
  it('responde 401 sin token y 403 a un administrador', async () => {
    const { base, idPregunta } = await levantar();
    expect((await publicar(rutaAccion(base, 'ejecutar', idPregunta), cuerpoCodigo)).status).toBe(401);
    expect((await publicar(rutaAccion(base, 'ejecutar', idPregunta), cuerpoCodigo, await tokenDe(Rol.Administrador))).status).toBe(403);
  });
});

describe('HU-R1-012 · Enviar respuesta (HTTP)', () => {
  it('responde 200 con el resultado, registra el envío y no expone los casos ocultos', async () => {
    const { base, idPregunta, registrados } = await levantar();
    const respuesta = await publicar(rutaAccion(base, 'enviar', idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto).not.toContain('SECRETO');
    expect(JSON.parse(texto)).toMatchObject({
      idEnvio: 'envio-1',
      estado: 'Calificado',
      porcentajeCasosExitosos: 100,
      puntaje: 10,
      preguntaCorrecta: true,
      casosEjecutados: 2,
      casosExitosos: 2,
      casosFallidos: 0,
      casosOcultos: { total: 1, exitosos: 1 },
      puntajeAcumulado: 0,
    });
    expect(registrados).toHaveLength(1);
    expect(registrados[0]).toMatchObject({ idAsignacion, idLenguaje: 3, codigoFuente: 'print(3)', casosTotales: 2 });
  });
  it('un reenvío registra otro envío', async () => {
    const { base, idPregunta, registrados } = await levantar();
    const token = await tokenDe(Rol.Candidato);
    await publicar(rutaAccion(base, 'enviar', idPregunta), cuerpoCodigo, token);
    await publicar(rutaAccion(base, 'enviar', idPregunta), { idLenguaje: 2, codigo: 'console.log(3)' }, token);
    expect(registrados.map((e) => e.codigoFuente)).toEqual(['print(3)', 'console.log(3)']);
  });
  it('responde 409 TIEMPO_AGOTADO sin registrar y 404 con una asignación ajena', async () => {
    const vencido = await levantar({ segundos: 1800 });
    const r1 = await publicar(rutaAccion(vencido.base, 'enviar', vencido.idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato));
    expect([r1.status, await codigoDe(r1)]).toEqual([409, 'TIEMPO_AGOTADO']);
    expect(vencido.registrados).toEqual([]);
    const { base, idPregunta } = await levantar();
    const r2 = await publicar(rutaAccion(base, 'enviar', idPregunta), cuerpoCodigo, await tokenDe(Rol.Candidato, candidatoB));
    expect(r2.status).toBe(404);
  });
  it('responde 400 CODIGO_VACIO, 413 CODIGO_DEMASIADO_LARGO y 401 sin token', async () => {
    const { base, idPregunta, registrados } = await levantar();
    const token = await tokenDe(Rol.Candidato);
    const vacio = await publicar(rutaAccion(base, 'enviar', idPregunta), { idLenguaje: 3, codigo: '' }, token);
    expect([vacio.status, await codigoDe(vacio)]).toEqual([400, 'CODIGO_VACIO']);
    const largo = await publicar(rutaAccion(base, 'enviar', idPregunta), { idLenguaje: 3, codigo: 'a'.repeat(100_001) }, token);
    expect(largo.status).toBe(413);
    expect((await publicar(rutaAccion(base, 'enviar', idPregunta), cuerpoCodigo)).status).toBe(401);
    expect(registrados).toEqual([]);
  });
});

describe('HU-R1-014 · Finalización manual (HTTP)', () => {
  it('responde 200 con el estado Finalizada y la hora de finalización', async () => {
    const { base, finalizaciones } = await levantar({ respondida: true });
    const respuesta = await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, {}, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({
      estado: 'Finalizada', fechaFin: '2030-01-01T10:10:00.000Z', preguntasSinResponder: 0, puntajeAcumulado: 7,
    });
    expect(finalizaciones).toEqual([new Date('2030-01-01T10:10:00.000Z')]);
  });
  it('finalizar dos veces no falla y conserva la fecha fin', async () => {
    const { base } = await levantar({ respondida: true });
    const token = await tokenDe(Rol.Candidato);
    const primera = await (await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, {}, token)).json();
    const segunda = await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, {}, token);
    expect(segunda.status).toBe(200);
    expect(await segunda.json()).toEqual(primera);
  });
  it('responde 404 con una asignación ajena, 400 con un UUID inválido, 401 sin token y 403 a un administrador', async () => {
    const { base } = await levantar();
    const ajena = await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, {}, await tokenDe(Rol.Candidato, candidatoB));
    expect(ajena.status).toBe(404);
    const invalido = await publicar(`${base}/asignaciones/no-es-uuid/finalizar`, {}, await tokenDe(Rol.Candidato));
    expect([invalido.status, await codigoDe(invalido)]).toEqual([400, 'IDENTIFICADOR_INVALIDO']);
    expect((await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, {})).status).toBe(401);
    expect((await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, {}, await tokenDe(Rol.Administrador))).status).toBe(403);
  });
  it('responde 409 ASSESSMENT_NO_INICIADO con un assessment Pendiente', async () => {
    const { base } = await levantar({ idEstado: 1 });
    const respuesta = await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, {}, await tokenDe(Rol.Candidato));
    expect([respuesta.status, await codigoDe(respuesta)]).toEqual([409, 'ASSESSMENT_NO_INICIADO']);
  });
});

describe('HU-R1-014 · Preguntas sin responder (HTTP)', () => {
  it('sin confirmación responde 409 CONFIRMACION_REQUERIDA con cuántas faltan y no finaliza', async () => {
    const { base, finalizaciones } = await levantar();
    const respuesta = await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, {}, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(409);
    expect(await respuesta.json()).toMatchObject({ codigo: 'CONFIRMACION_REQUERIDA', preguntasSinResponder: 1 });
    expect(finalizaciones).toEqual([]);
  });
  it('con confirmar=true finaliza y las preguntas sin responder quedan en cero', async () => {
    const { base } = await levantar();
    const respuesta = await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, { confirmar: true }, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toMatchObject({ estado: 'Finalizada', preguntasSinResponder: 1, puntajeAcumulado: 0 });
  });
});

describe('HU-R1-014 · Assessment no modificable (HTTP)', () => {
  it('tras finalizar, ejecutar y enviar responden 409 ASSESSMENT_FINALIZADO', async () => {
    const { base, idPregunta } = await levantar();
    const token = await tokenDe(Rol.Candidato);
    await publicar(`${base}/asignaciones/${idAsignacion}/finalizar`, { confirmar: true }, token);
    const ejecutar = await publicar(rutaAccion(base, 'ejecutar', idPregunta), cuerpoCodigo, token);
    const enviar = await publicar(rutaAccion(base, 'enviar', idPregunta), cuerpoCodigo, token);
    expect([ejecutar.status, await codigoDe(ejecutar)]).toEqual([409, 'ASSESSMENT_FINALIZADO']);
    expect([enviar.status, await codigoDe(enviar)]).toEqual([409, 'ASSESSMENT_FINALIZADO']);
  });
});

describe('Pregunta sin casos de prueba (HTTP)', () => {
  it('ejecutar y enviar responden 409 PREGUNTA_SIN_CASOS, sin ejecutar ni registrar', async () => {
    const { base, idPregunta, ejecuciones, registrados } = await levantar({ sinCasos: true });
    const token = await tokenDe(Rol.Candidato);
    const ejecutar = await publicar(rutaAccion(base, 'ejecutar', idPregunta), cuerpoCodigo, token);
    const enviar = await publicar(rutaAccion(base, 'enviar', idPregunta), cuerpoCodigo, token);
    expect([ejecutar.status, await codigoDe(ejecutar)]).toEqual([409, 'PREGUNTA_SIN_CASOS']);
    expect([enviar.status, await codigoDe(enviar)]).toEqual([409, 'PREGUNTA_SIN_CASOS']);
    expect(ejecuciones).toEqual([]);
    expect(registrados).toEqual([]);
  });
});

describe('HU-R1-015 · Resultados del assessment finalizado (HTTP)', () => {
  it('Resumen de resultados (HTTP): responde 200 con el resumen y el detalle, sin datos de casos', async () => {
    const { base, consultasResultados } = await levantar({ idEstado: 3 });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/resultados`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    const texto = await respuesta.text();
    expect(texto).not.toContain('SECRETO');
    expect(JSON.parse(texto)).toMatchObject({
      id: idAsignacion, estado: 'Finalizada', puntajeObtenido: 10, puntajeMaximo: 20, preguntasCorrectas: 1, preguntasIncorrectas: 1,
      preguntas: [
        { id: 'p1', correcta: true, casosExitosos: 2, casosTotales: 2 },
        { id: 'p2', estado: 'Sin responder', correcta: false },
      ],
    });
    expect(consultasResultados).toEqual([[idAsignacion, candidatoA]]);
  });
  it('Resultados antes de finalizar (HTTP): responde 409 ASSESSMENT_NO_FINALIZADO en curso y pendiente', async () => {
    for (const idEstado of [1, 2]) {
      const { base } = await levantar({ idEstado });
      const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/resultados`, 'GET', await tokenDe(Rol.Candidato));
      expect(respuesta.status).toBe(409);
      expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ASSESSMENT_NO_FINALIZADO');
    }
  });
  it('Resultados de un assessment vencido sin procesar (HTTP): finaliza por tiempo y responde 200', async () => {
    const { base, finalizaciones } = await levantar({ idEstado: 2, segundos: 1801 });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/resultados`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    expect(((await respuesta.json()) as { fechaFin: string }).fechaFin).toBe('2030-01-01T10:30:00.000Z');
    expect(finalizaciones).toEqual([new Date('2030-01-01T10:30:00.000Z')]);
  });
  it('Asignación ajena (HTTP): responde 404', async () => {
    const { base } = await levantar({ idEstado: 3 });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/resultados`, 'GET', await tokenDe(Rol.Candidato, candidatoB));
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('ASIGNACION_NO_ENCONTRADA');
  });
  it('Identificador inválido (HTTP): responde 400', async () => {
    const { base } = await levantar({ idEstado: 3 });
    const respuesta = await pedir(`${base}/asignaciones/no-es-uuid/resultados`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(400);
  });
  it('Acceso (HTTP): 401 sin token y 403 a un administrador', async () => {
    const { base } = await levantar({ idEstado: 3 });
    expect((await pedir(`${base}/asignaciones/${idAsignacion}/resultados`, 'GET')).status).toBe(401);
    expect((await pedir(`${base}/asignaciones/${idAsignacion}/resultados`, 'GET', await tokenDe(Rol.Administrador))).status).toBe(403);
  });
});

describe('HU-R2-005 · Token emitido para una cuenta luego desactivada (HTTP)', () => {
  it.each([
    ['GET', '/asignaciones'],
    ['GET', `/asignaciones/${idAsignacion}`],
    ['POST', `/asignaciones/${idAsignacion}/iniciar`],
  ] as const)('%s %s responde 403 CUENTA_INACTIVA', async (metodo, ruta) => {
    const { base } = await levantar({ cuentaActiva: false });
    const respuesta = await pedir(`${base}${ruta}`, metodo, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
    expect((await respuesta.json()).codigo).toBe('CUENTA_INACTIVA');
  });

  it('una cuenta activa sigue funcionando', async () => {
    const { base } = await levantar({ cuentaActiva: true });
    expect((await pedir(`${base}/asignaciones`, 'GET', await tokenDe(Rol.Candidato))).status).toBe(200);
  });

  it('sin token sigue respondiendo 401', async () => {
    const { base } = await levantar({ cuentaActiva: false });
    expect((await pedir(`${base}/asignaciones`, 'GET')).status).toBe(401);
  });
});

describe('Grabación de la sesión · aviso obligatorio al iniciar (HTTP)', () => {
  it.each([
    ['sin cuerpo', undefined],
    ['con aceptaGrabacion false', { aceptaGrabacion: false }],
    ['con aceptaGrabacion que no es booleano', { aceptaGrabacion: 'true' }],
    ['con un cuerpo vacío', {}],
  ])('iniciar %s responde 400 GRABACION_NO_ACEPTADA y no inicia nada', async (_nombre, cuerpo) => {
    const { base } = await levantar({ idEstado: 1, segundos: 0 });
    const token = await tokenDe(Rol.Candidato);
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', token, cuerpo);
    expect(respuesta.status).toBe(400);
    const cuerpoError = (await respuesta.json()) as { codigo: string; mensaje: string };
    expect(cuerpoError.codigo).toBe('GRABACION_NO_ACEPTADA');
    expect(cuerpoError.mensaje).not.toBe('');
    const detalle = await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', token);
    expect(((await detalle.json()) as { codigo: string }).codigo).toBe('ASSESSMENT_NO_INICIADO');
  });

  it('iniciar aceptando responde 200 con grabacionAceptada true y el detalle lo conserva al recargar', async () => {
    const { base } = await levantar({ idEstado: 1, segundos: 0 });
    const token = await tokenDe(Rol.Candidato);
    const inicio = await pedir(`${base}/asignaciones/${idAsignacion}/iniciar`, 'POST', token, aceptando);
    expect(inicio.status).toBe(200);
    expect(((await inicio.json()) as { grabacionAceptada: boolean }).grabacionAceptada).toBe(true);
    const recarga = await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', token);
    expect(((await recarga.json()) as { grabacionAceptada: boolean }).grabacionAceptada).toBe(true);
  });

  it('el detalle de una asignación En curso sin aceptación registrada indica grabacionAceptada false', async () => {
    const { base } = await levantar({ aceptada: false });
    const respuesta = await pedir(`${base}/asignaciones/${idAsignacion}`, 'GET', await tokenDe(Rol.Candidato));
    expect(((await respuesta.json()) as { grabacionAceptada: boolean }).grabacionAceptada).toBe(false);
  });
});

describe('Grabación de la sesión · configuración pública (HTTP)', () => {
  it('con PostHog configurado responde habilitada con host y token', async () => {
    const { base } = await levantar();
    const respuesta = await pedir(`${base}/configuracion-grabacion`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ habilitada: true, host: 'https://ph.example', token: 'token-de-prueba' });
  });

  it('sin configuración responde habilitada false sin más campos', async () => {
    const { base } = await levantar({ grabacion: null });
    const respuesta = await pedir(`${base}/configuracion-grabacion`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ habilitada: false });
  });

  it('responde 401 sin token, 403 a un administrador y 403 CUENTA_INACTIVA a una cuenta desactivada', async () => {
    const { base } = await levantar();
    expect((await pedir(`${base}/configuracion-grabacion`, 'GET')).status).toBe(401);
    expect((await pedir(`${base}/configuracion-grabacion`, 'GET', await tokenDe(Rol.Administrador))).status).toBe(403);
    const inactiva = await levantar({ cuentaActiva: false });
    const respuesta = await pedir(`${inactiva.base}/configuracion-grabacion`, 'GET', await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('CUENTA_INACTIVA');
  });
});

describe('Grabación de la sesión · guardar el enlace (HTTP)', () => {
  const url = 'https://ph.example/replay/abc123';
  const ruta = `/asignaciones/${idAsignacion}/grabacion`;

  it('responde 204 y guarda la URL de una asignación propia En curso con aceptación', async () => {
    const { base, urlsGuardadas } = await levantar();
    const respuesta = await pedir(`${base}${ruta}`, 'PUT', await tokenDe(Rol.Candidato), { url });
    expect(respuesta.status).toBe(204);
    expect(urlsGuardadas).toEqual([url]);
  });

  it.each([
    ['sin cuerpo', undefined],
    ['sin url', {}],
    ['url que no es texto', { url: 5 }],
    ['de otro origen', { url: 'https://otro.example/replay/abc' }],
    ['http', { url: 'http://ph.example/replay/abc' }],
    ['con credenciales', { url: 'https://u:c@ph.example/replay/abc' }],
    ['de más de 500 caracteres', { url: `https://ph.example/${'a'.repeat(500)}` }],
  ])('una URL %s responde 400 URL_GRABACION_INVALIDA y no guarda nada', async (_nombre, cuerpo) => {
    const { base, urlsGuardadas } = await levantar();
    const respuesta = await pedir(`${base}${ruta}`, 'PUT', await tokenDe(Rol.Candidato), cuerpo);
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('URL_GRABACION_INVALIDA');
    expect(urlsGuardadas).toEqual([]);
  });

  it('con la grabación sin configurar toda URL es inválida', async () => {
    const { base } = await levantar({ grabacion: null });
    const respuesta = await pedir(`${base}${ruta}`, 'PUT', await tokenDe(Rol.Candidato), { url });
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('URL_GRABACION_INVALIDA');
  });

  it('responde 404 si la asignación es de otro candidato', async () => {
    const { base, urlsGuardadas } = await levantar();
    const respuesta = await pedir(`${base}${ruta}`, 'PUT', await tokenDe(Rol.Candidato, candidatoB), { url });
    expect(respuesta.status).toBe(404);
    expect(urlsGuardadas).toEqual([]);
  });

  it('responde 409 si no está En curso (Pendiente o Finalizada)', async () => {
    for (const [idEstado, codigo] of [[1, 'ASSESSMENT_NO_INICIADO'], [3, 'ASSESSMENT_FINALIZADO']] as const) {
      const { base, urlsGuardadas } = await levantar({ idEstado });
      const respuesta = await pedir(`${base}${ruta}`, 'PUT', await tokenDe(Rol.Candidato), { url });
      expect(respuesta.status).toBe(409);
      expect(((await respuesta.json()) as { codigo: string }).codigo).toBe(codigo);
      expect(urlsGuardadas).toEqual([]);
    }
  });

  it('responde 400 GRABACION_NO_ACEPTADA si la asignación En curso no tiene aceptación registrada', async () => {
    const { base, urlsGuardadas } = await levantar({ aceptada: false });
    const respuesta = await pedir(`${base}${ruta}`, 'PUT', await tokenDe(Rol.Candidato), { url });
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('GRABACION_NO_ACEPTADA');
    expect(urlsGuardadas).toEqual([]);
  });

  it('responde 401 sin token y 403 a un administrador', async () => {
    const { base } = await levantar();
    expect((await pedir(`${base}${ruta}`, 'PUT', undefined, { url })).status).toBe(401);
    expect((await pedir(`${base}${ruta}`, 'PUT', await tokenDe(Rol.Administrador), { url })).status).toBe(403);
  });
});
