import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PostgresResultadosAdministradorRepository } from './postgresResultadosAdministradorRepository.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-resadm-${process.pid}-${Date.now()}`;
const idInexistente = '00000000-0000-4000-8000-000000000000';

let pool: pg.Pool;
let repository: PostgresResultadosAdministradorRepository;
let idAdmin: string;
let contador = 0;

async function nuevoUsuario(rol: number, nombre = 'Usuario de Prueba'): Promise<string> {
  contador += 1;
  const { rows } = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena) VALUES ($1, $3, $2, 'hash-de-prueba') RETURNING id_usuario`,
    [rol, `${prefijo}-${contador}@ejemplo.test`, nombre],
  );
  return rows[0]!.id_usuario;
}

interface Escenario {
  idEvaluacion: string;
  idsPreguntas: string[];
  idsCasos: string[][];
}

/** Assessment de dos preguntas (puntaje 10 y 20), con 3 casos la primera (el tercero oculto) y 2 la segunda. */
async function nuevaEvaluacion(): Promise<Escenario> {
  contador += 1;
  const evaluacion = await pool.query<{ id_evaluacion: string }>(
    `INSERT INTO evaluaciones (nombre, descripcion, tiempo_limite_min, cantidad_preguntas, creado_por)
     VALUES ($1, 'Descripción', 30, 2, $2) RETURNING id_evaluacion`,
    [`${prefijo}-${contador}`, idAdmin],
  );
  const idEvaluacion = evaluacion.rows[0]!.id_evaluacion;
  const idsPreguntas: string[] = [];
  const idsCasos: string[][] = [];
  for (const [orden, puntaje, cantidad] of [[1, 10, 3], [2, 20, 2]] as const) {
    const p = await pool.query<{ id_pregunta: string }>(
      `INSERT INTO preguntas (id_evaluacion, titulo, descripcion, puntaje, orden) VALUES ($1, $2, 'x', $3, $4) RETURNING id_pregunta`,
      [idEvaluacion, `Pregunta ${orden}`, puntaje, orden],
    );
    const idPregunta = p.rows[0]!.id_pregunta;
    idsPreguntas.push(idPregunta);
    const ids: string[] = [];
    for (let o = 1; o <= cantidad; o += 1) {
      const c = await pool.query<{ id_caso: string }>(
        `INSERT INTO casos_prueba (id_pregunta, entrada, salida_esperada, es_oculto, orden) VALUES ($1, $2, $3, $4, $5) RETURNING id_caso`,
        [idPregunta, `entrada-${o}`, `esperada-${o}`, o === 3, o],
      );
      ids.push(c.rows[0]!.id_caso);
    }
    idsCasos.push(ids);
  }
  return { idEvaluacion, idsPreguntas, idsCasos };
}

async function nuevaAsignacion(idEvaluacion: string, idCandidato: string, estado: number, inicio: string | null, fin: string | null): Promise<string> {
  const { rows } = await pool.query<{ id_asignacion: string }>(
    `INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado, fecha_inicio, fecha_fin) VALUES ($1, $2, $3, $4, $5) RETURNING id_asignacion`,
    [idEvaluacion, idCandidato, estado, inicio, fin],
  );
  return rows[0]!.id_asignacion;
}

async function nuevoEnvio(
  idAsignacion: string,
  idPregunta: string,
  datos: { lenguaje: number; estado?: number; exitosos: number; totales: number; puntaje: number; fecha: string; codigo?: string; compilacion?: string | null },
  casos: Array<{ id: string; exitoso: boolean; salida: string | null; error?: string | null; tiempoMs?: number | null }> = [],
): Promise<string> {
  const { rows } = await pool.query<{ id_envio: string }>(
    `INSERT INTO envios (id_asignacion, id_pregunta, id_lenguaje, id_estado, codigo_fuente, salida_compilacion, casos_exitosos, casos_totales, puntaje_obtenido, fecha_envio)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id_envio`,
    [idAsignacion, idPregunta, datos.lenguaje, datos.estado ?? 1, datos.codigo ?? 'codigo-de-prueba', datos.compilacion ?? null, datos.exitosos, datos.totales, datos.puntaje, datos.fecha],
  );
  for (const c of casos) {
    await pool.query(
      `INSERT INTO resultados_casos (id_envio, id_caso, exitoso, salida_obtenida, error, tiempo_ms) VALUES ($1, $2, $3, $4, $5, $6)`,
      [rows[0]!.id_envio, c.id, c.exitoso, c.salida, c.error ?? null, c.tiempoMs ?? null],
    );
  }
  return rows[0]!.id_envio;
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
  repository = new PostgresResultadosAdministradorRepository(pool);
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

describe('HU-R2-006 · Listado de resultados en PostgreSQL', () => {
  it('lista solo las asignaciones iniciadas con candidato, assessment, estado, puntaje con el último envío y puntaje máximo', async () => {
    const e = await nuevaEvaluacion();
    const ana = await nuevoUsuario(2, 'Ana Prueba');
    const luis = await nuevoUsuario(2, 'Luis Prueba');
    const iniciada = await nuevaAsignacion(e.idEvaluacion, ana, 3, '2030-01-01T10:00:00Z', '2030-01-01T10:20:30Z');
    await nuevaAsignacion(e.idEvaluacion, luis, 1, null, null);
    await nuevoEnvio(iniciada, e.idsPreguntas[0]!, { lenguaje: 3, exitosos: 3, totales: 3, puntaje: 10, fecha: '2030-01-01T10:05:00Z' });
    await nuevoEnvio(iniciada, e.idsPreguntas[0]!, { lenguaje: 3, exitosos: 1, totales: 3, puntaje: 3.33, fecha: '2030-01-01T10:10:00Z' });
    await nuevoEnvio(iniciada, e.idsPreguntas[1]!, { lenguaje: 2, exitosos: 2, totales: 2, puntaje: 20, fecha: '2030-01-01T10:12:00Z' });
    const filas = await repository.listarResultados({ idAssessment: e.idEvaluacion });
    expect(filas).toHaveLength(1);
    expect(filas[0]).toMatchObject({
      idAsignacion: iniciada,
      candidato: { id: ana, nombre: 'Ana Prueba' },
      assessment: { id: e.idEvaluacion },
      idEstado: 3,
      tiempoLimiteMin: 30,
      puntajeObtenido: 23.33,
      puntajeMaximo: 30,
    });
    expect(filas[0]!.candidato.correo).toContain(prefijo);
    expect(filas[0]!.fechaInicio).toEqual(new Date('2030-01-01T10:00:00Z'));
    expect(filas[0]!.fechaFin).toEqual(new Date('2030-01-01T10:20:30Z'));
  });

  it('Grabación de la sesión: devuelve la fecha de aceptación y el enlace guardados, o nulos', async () => {
    const e = await nuevaEvaluacion();
    const ana = await nuevoUsuario(2);
    const luis = await nuevoUsuario(2);
    const conGrabacion = await nuevaAsignacion(e.idEvaluacion, ana, 2, '2030-01-01T10:00:00Z', null);
    const sinGrabacion = await nuevaAsignacion(e.idEvaluacion, luis, 2, '2030-01-01T11:00:00Z', null);
    await pool.query('UPDATE asignaciones SET fecha_aceptacion_grabacion = $2, url_grabacion = $3 WHERE id_asignacion = $1', [
      conGrabacion, '2030-01-01T10:00:00Z', 'https://ph.example/replay/abc',
    ]);
    const filas = await repository.listarResultados({ idAssessment: e.idEvaluacion });
    const porId = new Map(filas.map((f) => [f.idAsignacion, f]));
    expect(porId.get(conGrabacion)).toMatchObject({ fechaAceptacionGrabacion: new Date('2030-01-01T10:00:00Z'), urlGrabacion: 'https://ph.example/replay/abc' });
    expect(porId.get(sinGrabacion)).toMatchObject({ fechaAceptacionGrabacion: null, urlGrabacion: null });
    expect((await repository.buscarResultado(conGrabacion))?.cabecera.urlGrabacion).toBe('https://ph.example/replay/abc');
  });

  it('HU-R2-006 · Filtro: combina assessment y candidato y devuelve solo las coincidencias', async () => {
    const a = await nuevaEvaluacion();
    const b = await nuevaEvaluacion();
    const ana = await nuevoUsuario(2);
    const luis = await nuevoUsuario(2);
    await nuevaAsignacion(a.idEvaluacion, ana, 2, '2030-01-01T10:00:00Z', null);
    await nuevaAsignacion(a.idEvaluacion, luis, 2, '2030-01-01T10:01:00Z', null);
    await nuevaAsignacion(b.idEvaluacion, ana, 2, '2030-01-01T10:02:00Z', null);
    expect(await repository.listarResultados({ idAssessment: a.idEvaluacion })).toHaveLength(2);
    expect(await repository.listarResultados({ idCandidato: ana })).toHaveLength(2);
    const combinado = await repository.listarResultados({ idAssessment: a.idEvaluacion, idCandidato: ana });
    expect(combinado.map((f) => f.assessment.id)).toEqual([a.idEvaluacion]);
    expect(combinado[0]!.fechaFin).toBeNull();
  });

  it('HU-R2-006 · Sin resultados: una asignación pendiente no aparece y el filtro sin coincidencias devuelve vacío', async () => {
    const e = await nuevaEvaluacion();
    await nuevaAsignacion(e.idEvaluacion, await nuevoUsuario(2), 1, null, null);
    expect(await repository.listarResultados({ idAssessment: e.idEvaluacion })).toEqual([]);
    expect(await repository.listarResultados({ idAssessment: idInexistente })).toEqual([]);
  });
});

describe('HU-R2-006 · Detalle por pregunta en PostgreSQL', () => {
  it('usa el último envío por pregunta, cuenta los envíos y marca la pregunta sin envíos con lenguaje nulo y total de casos', async () => {
    const e = await nuevaEvaluacion();
    const idAsignacion = await nuevaAsignacion(e.idEvaluacion, await nuevoUsuario(2), 3, '2030-01-01T10:00:00Z', '2030-01-01T10:20:00Z');
    await nuevoEnvio(idAsignacion, e.idsPreguntas[0]!, { lenguaje: 3, exitosos: 3, totales: 3, puntaje: 10, fecha: '2030-01-01T10:05:00Z' });
    await nuevoEnvio(idAsignacion, e.idsPreguntas[0]!, { lenguaje: 2, exitosos: 1, totales: 3, puntaje: 3.33, fecha: '2030-01-01T10:10:00Z' });
    const detalle = await repository.buscarResultado(idAsignacion);
    expect(detalle!.cabecera.puntajeObtenido).toBe(3.33);
    expect(detalle!.preguntas.map((p) => [p.orden, p.titulo, p.puntajeMaximo, p.idLenguaje, p.casosExitosos, p.casosTotales, p.puntajeObtenido, p.cantidadEnvios])).toEqual([
      [1, 'Pregunta 1', 10, 2, 1, 3, 3.33, 2],
      [2, 'Pregunta 2', 20, null, 0, 2, 0, 0],
    ]);
  });

  it('devuelve null si la asignación no existe o no fue iniciada', async () => {
    const e = await nuevaEvaluacion();
    const pendiente = await nuevaAsignacion(e.idEvaluacion, await nuevoUsuario(2), 1, null, null);
    expect(await repository.buscarResultado(pendiente)).toBeNull();
    expect(await repository.buscarResultado(idInexistente)).toBeNull();
  });
});

describe('HU-R2-007 · Historial de envíos en PostgreSQL', () => {
  it('lista todos los envíos del más reciente al más antiguo e identifica el calificado (el último)', async () => {
    const e = await nuevaEvaluacion();
    const idAsignacion = await nuevaAsignacion(e.idEvaluacion, await nuevoUsuario(2), 3, '2030-01-01T10:00:00Z', '2030-01-01T10:20:00Z');
    const primero = await nuevoEnvio(idAsignacion, e.idsPreguntas[0]!, { lenguaje: 3, estado: 2, exitosos: 0, totales: 3, puntaje: 0, fecha: '2030-01-01T10:05:00Z' });
    const segundo = await nuevoEnvio(idAsignacion, e.idsPreguntas[0]!, { lenguaje: 2, exitosos: 2, totales: 3, puntaje: 6.67, fecha: '2030-01-01T10:10:00Z' });
    await nuevoEnvio(idAsignacion, e.idsPreguntas[1]!, { lenguaje: 2, exitosos: 2, totales: 2, puntaje: 20, fecha: '2030-01-01T10:12:00Z' });
    const envios = await repository.listarEnvios(idAsignacion, e.idsPreguntas[0]!);
    expect(envios.map((x) => [x.id, x.idLenguaje, x.idEstado, x.casosExitosos, x.casosTotales, x.puntajeObtenido, x.esCalificado])).toEqual([
      [segundo, 2, 1, 2, 3, 6.67, true],
      [primero, 3, 2, 0, 3, 0, false],
    ]);
    expect(envios[0]!.fechaEnvio).toEqual(new Date('2030-01-01T10:10:00Z'));
  });

  it('HU-R2-007 · Pregunta sin envíos: devuelve una lista vacía', async () => {
    const e = await nuevaEvaluacion();
    const idAsignacion = await nuevaAsignacion(e.idEvaluacion, await nuevoUsuario(2), 3, '2030-01-01T10:00:00Z', '2030-01-01T10:20:00Z');
    expect(await repository.listarEnvios(idAsignacion, e.idsPreguntas[1]!)).toEqual([]);
  });
});

describe('HU-R2-007 · Código calificado en PostgreSQL', () => {
  it('devuelve el código, la compilación y el resultado por caso en orden, incluido el caso oculto', async () => {
    const e = await nuevaEvaluacion();
    const idAsignacion = await nuevaAsignacion(e.idEvaluacion, await nuevoUsuario(2), 3, '2030-01-01T10:00:00Z', '2030-01-01T10:20:00Z');
    const [c1, c2, c3] = e.idsCasos[0]!;
    const idEnvio = await nuevoEnvio(
      idAsignacion,
      e.idsPreguntas[0]!,
      { lenguaje: 1, exitosos: 1, totales: 3, puntaje: 3.33, fecha: '2030-01-01T10:10:00Z', codigo: 'class Main {}', compilacion: 'aviso' },
      [
        { id: c3!, exitoso: false, salida: 'x', error: 'falló', tiempoMs: 7 },
        { id: c1!, exitoso: true, salida: 'esperada-1', tiempoMs: 5 },
        { id: c2!, exitoso: false, salida: null, error: 'Tiempo excedido', tiempoMs: null },
      ],
    );
    const envio = await repository.buscarEnvio(idEnvio);
    expect(envio).toMatchObject({
      id: idEnvio,
      idAsignacion,
      idPregunta: e.idsPreguntas[0],
      codigoFuente: 'class Main {}',
      idLenguaje: 1,
      idEstado: 1,
      salidaCompilacion: 'aviso',
      casosExitosos: 1,
      casosTotales: 3,
      puntajeObtenido: 3.33,
    });
    expect(envio!.fechaEnvio).toEqual(new Date('2030-01-01T10:10:00Z'));
    expect(envio!.casos).toEqual([
      { entrada: 'entrada-1', salidaEsperada: 'esperada-1', salidaObtenida: 'esperada-1', exitoso: true, error: null, tiempoMs: 5, esOculto: false },
      { entrada: 'entrada-2', salidaEsperada: 'esperada-2', salidaObtenida: null, exitoso: false, error: 'Tiempo excedido', tiempoMs: null, esOculto: false },
      { entrada: 'entrada-3', salidaEsperada: 'esperada-3', salidaObtenida: 'x', exitoso: false, error: 'falló', tiempoMs: 7, esOculto: true },
    ]);
  });

  it('devuelve null si el envío no existe', async () => {
    expect(await repository.buscarEnvio(idInexistente)).toBeNull();
  });
});
