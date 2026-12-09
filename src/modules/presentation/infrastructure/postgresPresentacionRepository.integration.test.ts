import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { EnvioARegistrar } from '../application/ports.js';
import { AssessmentInactivo } from '../../administration/domain/errors.js';
import { iniciarAssessment, obtenerDetalleAssessment } from '../application/detalleAssessment.js';
import { listarAsignaciones } from '../application/listarAsignaciones.js';
import { PostgresEnvioRepository } from './postgresEnvioRepository.js';
import { PostgresPresentacionRepository } from './postgresPresentacionRepository.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-pres-${process.pid}-${Date.now()}`;
const idInexistente = '00000000-0000-4000-8000-000000000000';

let pool: pg.Pool;
let repository: PostgresPresentacionRepository;
let envioRepository: PostgresEnvioRepository;
let idAdmin: string;
let contador = 0;

async function nuevoUsuario(rol: number): Promise<string> {
  contador += 1;
  const { rows } = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena) VALUES ($1, 'Usuario de Prueba', $2, 'hash-de-prueba')
     RETURNING id_usuario`,
    [rol, `${prefijo}-${contador}@ejemplo.test`],
  );
  return rows[0]!.id_usuario;
}

interface Escenario {
  idEvaluacion: string;
  idAsignacion: string;
  idCandidato: string;
  idsPreguntas: string[];
}

/** Assessment de dos preguntas (cada una con un caso visible y uno oculto con marcadores SECRETO) asignado a un candidato nuevo. */
async function escenario(idEstado = 1): Promise<Escenario> {
  contador += 1;
  const evaluacion = await pool.query<{ id_evaluacion: string }>(
    `INSERT INTO evaluaciones (nombre, descripcion, tiempo_limite_min, cantidad_preguntas, creado_por)
     VALUES ($1, 'Descripción', 30, 2, $2) RETURNING id_evaluacion`,
    [`${prefijo}-${contador}`, idAdmin],
  );
  const idEvaluacion = evaluacion.rows[0]!.id_evaluacion;
  const idsPreguntas: string[] = [];
  for (const orden of [1, 2]) {
    const p = await pool.query<{ id_pregunta: string }>(
      `INSERT INTO preguntas (id_evaluacion, titulo, descripcion, puntaje, orden) VALUES ($1, $2, 'x', 10, $3) RETURNING id_pregunta`,
      [idEvaluacion, `Pregunta ${orden}`, orden],
    );
    const idPregunta = p.rows[0]!.id_pregunta;
    idsPreguntas.push(idPregunta);
    await pool.query(
      `INSERT INTO casos_prueba (id_pregunta, entrada, salida_esperada, es_oculto, orden) VALUES
         ($1, 'visible-in', 'visible-out', false, 1), ($1, 'SECRETO-ENTRADA', 'SECRETO-ESPERADA', true, 2)`,
      [idPregunta],
    );
    await pool.query('INSERT INTO pregunta_lenguajes (id_pregunta, id_lenguaje) VALUES ($1, 2), ($1, 3)', [idPregunta]);
  }
  const idCandidato = await nuevoUsuario(2);
  const asignacion = await pool.query<{ id_asignacion: string }>(
    `INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado, fecha_inicio) VALUES ($1, $2, $3, $4) RETURNING id_asignacion`,
    [idEvaluacion, idCandidato, idEstado, idEstado === 1 ? null : new Date('2030-01-01T10:00:00Z')],
  );
  return { idEvaluacion, idAsignacion: asignacion.rows[0]!.id_asignacion, idCandidato, idsPreguntas };
}

async function nuevoEnvio(idAsignacion: string, idPregunta: string, puntaje: number, fecha: string): Promise<void> {
  await pool.query(
    `INSERT INTO envios (id_asignacion, id_pregunta, id_lenguaje, id_estado, codigo_fuente, casos_exitosos, casos_totales, puntaje_obtenido, fecha_envio)
     VALUES ($1, $2, 1, 1, 'codigo', 1, 2, $3, $4)`,
    [idAsignacion, idPregunta, puntaje, fecha],
  );
}

async function limpiar(): Promise<void> {
  await pool.query(
    `DELETE FROM envios WHERE id_asignacion IN
       (SELECT a.id_asignacion FROM asignaciones a JOIN evaluaciones e ON e.id_evaluacion = a.id_evaluacion WHERE e.creado_por = $1)`,
    [idAdmin],
  );
  await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idAdmin]);
}

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error('Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.');
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  repository = new PostgresPresentacionRepository(pool);
  envioRepository = new PostgresEnvioRepository(pool);
  idAdmin = await nuevoUsuario(1);
});

afterEach(limpiar);

afterAll(async () => {
  if (pool) {
    try {
      await limpiar();
      await pool.query('DELETE FROM usuarios WHERE correo LIKE $1', [`${prefijo}-%@ejemplo.test`]);
    } finally {
      await pool.end();
    }
  }
});

describe('HU-R1-008 · Persistencia del listado en PostgreSQL', () => {
  it('lista nombre, descripción, tiempo límite, cantidad de preguntas y estado de las asignaciones propias', async () => {
    const e = await escenario();
    const lista = await repository.listarAsignaciones(e.idCandidato);
    expect(lista).toEqual([
      { id: e.idAsignacion, idEstado: 1, fechaInicio: null, nombre: expect.stringContaining(prefijo), descripcion: 'Descripción', tiempoLimiteMin: 30, cantidadPreguntas: 2, fechaFin: null, assessmentActivo: true, grabacionAceptada: false },
    ]);
  });

  it('HU-R1-008 · Solo assessments propios: no incluye asignaciones de otros candidatos', async () => {
    const e = await escenario();
    const otro = await escenario();
    const lista = await repository.listarAsignaciones(e.idCandidato);
    expect(lista.map((a) => a.id)).toEqual([e.idAsignacion]);
    expect(otro.idAsignacion).not.toBe(e.idAsignacion);
  });

  it('HU-R1-008 · Sin assessments asignados: devuelve lista vacía', async () => {
    expect(await repository.listarAsignaciones(await nuevoUsuario(2))).toEqual([]);
  });
});

describe('HU-R1-009 · Persistencia del detalle en PostgreSQL', () => {
  it('buscarAsignacion devuelve null para una asignación de otro candidato o inexistente', async () => {
    const e = await escenario();
    const otro = await nuevoUsuario(2);
    expect(await repository.buscarAsignacion(e.idAsignacion, otro)).toBeNull();
    expect(await repository.buscarAsignacion(idInexistente, e.idCandidato)).toBeNull();
    expect(await repository.buscarAsignacion(e.idAsignacion, e.idCandidato)).toMatchObject({ id: e.idAsignacion, idEstado: 1 });
  });

  it('HU-R1-009 · Estado de las preguntas: califica el último envío (RN-003) y marca Respondida', async () => {
    const e = await escenario(2);
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[0]!, 10, '2030-01-01T10:05:00Z');
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[0]!, 4, '2030-01-01T10:10:00Z');
    const preguntas = await repository.listarPreguntas(e.idAsignacion, e.idCandidato);
    expect(preguntas.map((p) => [p.orden, p.respondida, p.puntajeObtenido])).toEqual([
      [1, true, 4],
      [2, false, 0],
    ]);
  });

  it('HU-R1-006 · Caso de prueba oculto: el detalle completo no contiene ninguna cadena de los ocultos', async () => {
    const e = await escenario(2);
    const detalle = await obtenerDetalleAssessment(
      { idAsignacion: e.idAsignacion, idCandidato: e.idCandidato },
      { presentacionRepository: repository, clock: () => new Date('2030-01-01T10:10:00Z') },
    );
    expect(detalle.preguntas[0]!.casosVisibles).toEqual([{ entrada: 'visible-in', salidaEsperada: 'visible-out' }]);
    expect(JSON.stringify(detalle)).not.toContain('SECRETO');
    expect(detalle.tiempoRestanteSegundos).toBe(1200);
  });
});

describe('HU-R1-009 · Lenguajes permitidos del detalle en PostgreSQL (con plantilla, HU-R1-005)', () => {
  it('cada pregunta trae sus lenguajes ordenados por id y el detalle no contiene casos ocultos', async () => {
    const e = await escenario(2);
    await pool.query('INSERT INTO pregunta_lenguajes (id_pregunta, id_lenguaje) VALUES ($1, 1)', [e.idsPreguntas[0]]);
    await pool.query('DELETE FROM pregunta_lenguajes WHERE id_pregunta = $1 AND id_lenguaje = 3', [e.idsPreguntas[1]]);
    await pool.query('UPDATE pregunta_lenguajes SET plantilla_codigo = $2 WHERE id_pregunta = $1 AND id_lenguaje = 2', [
      e.idsPreguntas[0],
      'console.log(1);\n',
    ]);
    const detalle = await obtenerDetalleAssessment(
      { idAsignacion: e.idAsignacion, idCandidato: e.idCandidato },
      { presentacionRepository: repository, clock: () => new Date('2030-01-01T10:10:00Z') },
    );
    expect(detalle.preguntas.map((p) => p.lenguajes)).toEqual([
      [
        { id: 1, nombre: 'Java', plantillaCodigo: null },
        { id: 2, nombre: 'JavaScript', plantillaCodigo: 'console.log(1);\n' },
        { id: 3, nombre: 'Python', plantillaCodigo: null },
      ],
      [{ id: 2, nombre: 'JavaScript', plantillaCodigo: null }],
    ]);
    expect(JSON.stringify(detalle)).not.toContain('SECRETO');
  });
});

describe('HU-R1-009 · Inicio atómico del assessment en PostgreSQL', () => {
  it('registra la hora de inicio y pasa a En curso', async () => {
    const e = await escenario();
    const ahora = new Date('2030-02-02T08:00:00Z');
    await repository.iniciar(e.idAsignacion, e.idCandidato, ahora);
    const fila = await pool.query('SELECT id_estado, fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0].id_estado).toBe(2);
    expect(fila.rows[0].fecha_inicio).toEqual(ahora);
  });

  it('dos inicios simultáneos dejan una sola hora de inicio (RN-006)', async () => {
    const e = await escenario();
    const primera = new Date('2030-02-02T08:00:00Z');
    const segunda = new Date('2030-02-02T08:00:05Z');
    await Promise.all([
      repository.iniciar(e.idAsignacion, e.idCandidato, primera),
      repository.iniciar(e.idAsignacion, e.idCandidato, segunda),
    ]);
    const fila = await pool.query('SELECT id_estado, fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0].id_estado).toBe(2);
    expect([primera.getTime(), segunda.getTime()]).toContain(fila.rows[0].fecha_inicio.getTime());
    const antes = fila.rows[0].fecha_inicio as Date;
    await repository.iniciar(e.idAsignacion, e.idCandidato, new Date('2031-01-01T00:00:00Z'));
    const despues = await pool.query('SELECT fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(despues.rows[0].fecha_inicio).toEqual(antes);
  });

  it('dos iniciarAssessment simultáneos devuelven la misma hora de inicio', async () => {
    const e = await escenario();
    const dependencies = (segundos: number) => ({
      presentacionRepository: repository,
      clock: () => new Date(Date.UTC(2030, 1, 2, 8, 0, segundos)),
    });
    const solicitud = { idAsignacion: e.idAsignacion, idCandidato: e.idCandidato, aceptaGrabacion: true };
    const [a, b] = await Promise.all([iniciarAssessment(solicitud, dependencies(0)), iniciarAssessment(solicitud, dependencies(5))]);
    expect(a.fechaInicio).toBe(b.fechaInicio);
  });

  it('no inicia la asignación de otro candidato', async () => {
    const e = await escenario();
    await repository.iniciar(e.idAsignacion, await nuevoUsuario(2), new Date());
    const fila = await pool.query('SELECT id_estado, fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0]).toEqual({ id_estado: 1, fecha_inicio: null });
  });
});

describe('Grabación de la sesión · persistencia en PostgreSQL', () => {
  const leerFila = async (idAsignacion: string) =>
    (await pool.query('SELECT fecha_aceptacion_grabacion, url_grabacion FROM asignaciones WHERE id_asignacion = $1', [idAsignacion])).rows[0];
  const url = 'https://ph.example/replay/abc';

  it('iniciar guarda la aceptación con la misma hora del inicio y no la cambia al iniciar de nuevo', async () => {
    const e = await escenario();
    const ahora = new Date('2030-02-02T08:00:00Z');
    await repository.iniciar(e.idAsignacion, e.idCandidato, ahora);
    expect((await leerFila(e.idAsignacion)).fecha_aceptacion_grabacion).toEqual(ahora);
    await repository.iniciar(e.idAsignacion, e.idCandidato, new Date('2031-01-01T00:00:00Z'));
    expect((await leerFila(e.idAsignacion)).fecha_aceptacion_grabacion).toEqual(ahora);
  });

  it('no registra aceptación al iniciar la asignación de otro candidato', async () => {
    const e = await escenario();
    await repository.iniciar(e.idAsignacion, await nuevoUsuario(2), new Date());
    expect((await leerFila(e.idAsignacion)).fecha_aceptacion_grabacion).toBeNull();
  });

  it('el detalle y el listado indican grabacionAceptada solo tras iniciar con aceptación', async () => {
    const e = await escenario();
    expect((await repository.buscarAsignacion(e.idAsignacion, e.idCandidato))?.grabacionAceptada).toBe(false);
    const detalle = await iniciarAssessment(
      { idAsignacion: e.idAsignacion, idCandidato: e.idCandidato, aceptaGrabacion: true },
      { presentacionRepository: repository, clock: () => new Date() },
    );
    expect(detalle.grabacionAceptada).toBe(true);
    expect((await repository.listarAsignaciones(e.idCandidato))[0]?.grabacionAceptada).toBe(true);
  });

  it('guarda la URL solo si la asignación es del candidato, está En curso y tiene aceptación', async () => {
    const e = await escenario();
    await repository.guardarUrlGrabacion(e.idAsignacion, e.idCandidato, url);
    expect((await leerFila(e.idAsignacion)).url_grabacion).toBeNull();
    await repository.iniciar(e.idAsignacion, e.idCandidato, new Date());
    await repository.guardarUrlGrabacion(e.idAsignacion, await nuevoUsuario(2), 'https://ph.example/ajena');
    expect((await leerFila(e.idAsignacion)).url_grabacion).toBeNull();
    await repository.guardarUrlGrabacion(e.idAsignacion, e.idCandidato, url);
    expect((await leerFila(e.idAsignacion)).url_grabacion).toBe(url);
  });

  it('no guarda la URL si la asignación En curso no tiene aceptación registrada ni si ya finalizó', async () => {
    const sinAceptacion = await escenario(2);
    await repository.guardarUrlGrabacion(sinAceptacion.idAsignacion, sinAceptacion.idCandidato, url);
    expect((await leerFila(sinAceptacion.idAsignacion)).url_grabacion).toBeNull();
    const e = await escenario();
    await repository.iniciar(e.idAsignacion, e.idCandidato, new Date());
    await repository.finalizar(e.idAsignacion, e.idCandidato, new Date());
    await repository.guardarUrlGrabacion(e.idAsignacion, e.idCandidato, url);
    expect((await leerFila(e.idAsignacion)).url_grabacion).toBeNull();
  });
});

describe('HU-R1-010 · Finalización por tiempo agotado en PostgreSQL', () => {
  it('finaliza solo un assessment En curso y registra la fecha fin', async () => {
    const e = await escenario(2);
    const fin = new Date('2030-01-01T10:30:00Z');
    await repository.finalizar(e.idAsignacion, e.idCandidato, fin);
    const fila = await pool.query('SELECT id_estado, fecha_fin FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0].id_estado).toBe(3);
    expect(fila.rows[0].fecha_fin).toEqual(fin);
    await repository.finalizar(e.idAsignacion, e.idCandidato, new Date('2031-01-01T00:00:00Z'));
    const otra = await pool.query('SELECT fecha_fin FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(otra.rows[0].fecha_fin).toEqual(fin);
  });

  it('no finaliza un assessment Pendiente', async () => {
    const e = await escenario(1);
    await repository.finalizar(e.idAsignacion, e.idCandidato, new Date());
    const fila = await pool.query('SELECT id_estado FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0].id_estado).toBe(1);
  });
});

describe('HU-R1-006 · Defensa en profundidad de la consulta de preguntas en PostgreSQL', () => {
  it('con casos ocultos en la base, listarPreguntas solo devuelve los visibles', async () => {
    const e = await escenario(2);
    const total = await pool.query<{ n: string }>(
      'SELECT count(*) AS n FROM casos_prueba WHERE id_pregunta = $1 AND es_oculto',
      [e.idsPreguntas[0]],
    );
    expect(Number(total.rows[0]!.n)).toBe(1);
    const preguntas = await repository.listarPreguntas(e.idAsignacion, e.idCandidato);
    expect(preguntas[0]!.casos).toEqual([{ entrada: 'visible-in', salidaEsperada: 'visible-out', esOculto: false }]);
    expect(JSON.stringify(preguntas)).not.toContain('SECRETO');
  });

  it('con la asignación de otro candidato devuelve lista vacía', async () => {
    const e = await escenario(2);
    const otro = await nuevoUsuario(2);
    expect(await repository.listarPreguntas(e.idAsignacion, otro)).toEqual([]);
    expect(await repository.listarPreguntas(e.idAsignacion, e.idCandidato)).toHaveLength(2);
  });
});

describe('HU-R1-011 · Pregunta ejecutable en PostgreSQL', () => {
  it('devuelve lenguajes permitidos y todos los casos (visibles y ocultos) de una pregunta propia', async () => {
    const e = await escenario(2);
    const pregunta = await envioRepository.buscarPreguntaEjecutable(e.idAsignacion, e.idCandidato, e.idsPreguntas[0]!);
    expect(pregunta).toMatchObject({ id: e.idsPreguntas[0], puntaje: 10, lenguajesPermitidos: [2, 3] });
    expect(pregunta!.casos.map(({ entrada, salidaEsperada, esOculto }) => [entrada, salidaEsperada, esOculto])).toEqual([
      ['visible-in', 'visible-out', false],
      ['SECRETO-ENTRADA', 'SECRETO-ESPERADA', true],
    ]);
    expect(pregunta!.casos.every((c) => typeof c.id === 'string' && c.id.length > 0)).toBe(true);
  });

  it('devuelve null con la asignación de otro candidato o con una pregunta de otro assessment', async () => {
    const e = await escenario(2);
    const otraEvaluacion = await escenario(2);
    const otro = await nuevoUsuario(2);
    expect(await envioRepository.buscarPreguntaEjecutable(e.idAsignacion, otro, e.idsPreguntas[0]!)).toBeNull();
    expect(await envioRepository.buscarPreguntaEjecutable(e.idAsignacion, e.idCandidato, otraEvaluacion.idsPreguntas[0]!)).toBeNull();
    expect(await envioRepository.buscarPreguntaEjecutable(e.idAsignacion, e.idCandidato, idInexistente)).toBeNull();
  });
});

describe('HU-R1-012 · Registro de envíos en PostgreSQL', () => {
  async function casosDe(idPregunta: string): Promise<string[]> {
    const { rows } = await pool.query<{ id_caso: string }>('SELECT id_caso FROM casos_prueba WHERE id_pregunta = $1 ORDER BY orden', [
      idPregunta,
    ]);
    return rows.map((r) => r.id_caso);
  }
  const envioBase = (e: Escenario, codigoFuente: string, puntajeObtenido: number, resultados: EnvioARegistrar['resultados']): EnvioARegistrar => ({
    idAsignacion: e.idAsignacion,
    idPregunta: e.idsPreguntas[0]!,
    idLenguaje: 3,
    idEstado: 1,
    codigoFuente,
    salidaCompilacion: null,
    casosExitosos: resultados.filter((r) => r.exitoso).length,
    casosTotales: resultados.length,
    puntajeObtenido,
    resultados,
  });

  it('persiste el envío y el resultado de cada caso en una sola operación', async () => {
    const e = await escenario(2);
    const [visible, oculto] = await casosDe(e.idsPreguntas[0]!);
    const idEnvio = await envioRepository.registrarEnvio(
      envioBase(e, 'print(1)', 5, [
        { idCaso: visible!, exitoso: true, salidaObtenida: 'visible-out', error: null, tiempoMs: 12 },
        { idCaso: oculto!, exitoso: false, salidaObtenida: 'mal', error: 'fallo', tiempoMs: 30 },
      ]),
    );
    const envio = await pool.query('SELECT * FROM envios WHERE id_envio = $1', [idEnvio]);
    expect(envio.rows[0]).toMatchObject({
      id_asignacion: e.idAsignacion, id_pregunta: e.idsPreguntas[0], id_lenguaje: 3, id_estado: 1, codigo_fuente: 'print(1)',
      salida_compilacion: null, casos_exitosos: 1, casos_totales: 2, puntaje_obtenido: '5.00',
    });
    const resultados = await pool.query(
      'SELECT id_caso, exitoso, salida_obtenida, error, tiempo_ms FROM resultados_casos WHERE id_envio = $1 ORDER BY tiempo_ms',
      [idEnvio],
    );
    expect(resultados.rows).toEqual([
      { id_caso: visible, exitoso: true, salida_obtenida: 'visible-out', error: null, tiempo_ms: 12 },
      { id_caso: oculto, exitoso: false, salida_obtenida: 'mal', error: 'fallo', tiempo_ms: 30 },
    ]);
  });

  it('un envío con error de compilación se registra sin resultados por caso', async () => {
    const e = await escenario(2);
    const idEnvio = await envioRepository.registrarEnvio({
      ...envioBase(e, 'x(', 0, []), idEstado: 2, salidaCompilacion: 'error de sintaxis', casosTotales: 2,
    });
    const envio = await pool.query('SELECT id_estado, salida_compilacion, casos_exitosos, casos_totales FROM envios WHERE id_envio = $1', [idEnvio]);
    expect(envio.rows[0]).toEqual({ id_estado: 2, salida_compilacion: 'error de sintaxis', casos_exitosos: 0, casos_totales: 2 });
    const cantidad = await pool.query<{ n: string }>('SELECT count(*) AS n FROM resultados_casos WHERE id_envio = $1', [idEnvio]);
    expect(Number(cantidad.rows[0]!.n)).toBe(0);
  });

  it('si falla el registro de un resultado no queda ningún envío (transacción)', async () => {
    const e = await escenario(2);
    await expect(
      envioRepository.registrarEnvio(
        envioBase(e, 'print(1)', 5, [{ idCaso: idInexistente, exitoso: true, salidaObtenida: 'x', error: null, tiempoMs: 1 }]),
      ),
    ).rejects.toThrow();
    const cantidad = await pool.query<{ n: string }>('SELECT count(*) AS n FROM envios WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(Number(cantidad.rows[0]!.n)).toBe(0);
  });

  it('RN-003 y RN-011: dos envíos a la misma pregunta quedan registrados y se califica el último', async () => {
    const e = await escenario(2);
    const [visible] = await casosDe(e.idsPreguntas[0]!);
    const resultado = (exitoso: boolean) => [{ idCaso: visible!, exitoso, salidaObtenida: 'x', error: null, tiempoMs: 1 }];
    const primero = await envioRepository.registrarEnvio(envioBase(e, 'v1', 10, resultado(true)));
    const segundo = await envioRepository.registrarEnvio(envioBase(e, 'v2', 3, resultado(false)));
    expect(segundo).not.toBe(primero);
    const filas = await pool.query('SELECT codigo_fuente FROM envios WHERE id_asignacion = $1 ORDER BY fecha_envio', [e.idAsignacion]);
    expect(filas.rows.map((f) => f.codigo_fuente)).toEqual(['v1', 'v2']);
    const preguntas = await repository.listarPreguntas(e.idAsignacion, e.idCandidato);
    expect(preguntas[0]).toMatchObject({ respondida: true, puntajeObtenido: 3 });
  });
});

describe('HU-R2-002 · Assessment desactivado (PostgreSQL)', () => {
  const desactivar = (idEvaluacion: string) => pool.query('UPDATE evaluaciones SET activo = false WHERE id_evaluacion = $1', [idEvaluacion]);
  const dependencias = () => ({ presentacionRepository: repository, clock: () => new Date('2030-01-01T10:00:00Z') });

  it('Asignaciones pendientes de un assessment desactivado: el candidato no lo ve en su listado', async () => {
    const e = await escenario();
    await desactivar(e.idEvaluacion);
    expect((await repository.listarAsignaciones(e.idCandidato))[0]).toMatchObject({ assessmentActivo: false });
    const resultado = await listarAsignaciones({ idCandidato: e.idCandidato }, dependencias());
    expect(resultado).toEqual({ asignaciones: [], mensaje: 'No tienes evaluaciones asignadas.' });
  });

  it('Assessment desactivado: iniciar una asignación pendiente responde AssessmentInactivo y no la inicia', async () => {
    const e = await escenario();
    await desactivar(e.idEvaluacion);
    await expect(iniciarAssessment({ idAsignacion: e.idAsignacion, idCandidato: e.idCandidato, aceptaGrabacion: true }, dependencias())).rejects.toBeInstanceOf(
      AssessmentInactivo,
    );
    const { rows } = await pool.query('SELECT id_estado, fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(rows[0]).toEqual({ id_estado: 1, fecha_inicio: null });
  });

  it('Assessment desactivado: las asignaciones ya iniciadas siguen su curso y se listan', async () => {
    const e = await escenario(2);
    await desactivar(e.idEvaluacion);
    const resultado = await listarAsignaciones({ idCandidato: e.idCandidato }, dependencias());
    expect(resultado.asignaciones.map((a) => a.estado)).toEqual(['En curso']);
    const detalle = await iniciarAssessment({ idAsignacion: e.idAsignacion, idCandidato: e.idCandidato, aceptaGrabacion: true }, dependencias());
    expect(detalle.estado).toBe('En curso');
  });
});
