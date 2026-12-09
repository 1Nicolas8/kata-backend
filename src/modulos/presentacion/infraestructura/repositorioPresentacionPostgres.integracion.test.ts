import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { iniciarAssessment, obtenerDetalleAssessment } from '../aplicacion/detalleAssessment.js';
import { RepositorioPresentacionPostgres } from './repositorioPresentacionPostgres.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-pres-${process.pid}-${Date.now()}`;
const idInexistente = '00000000-0000-4000-8000-000000000000';

let pool: pg.Pool;
let repositorio: RepositorioPresentacionPostgres;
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
  repositorio = new RepositorioPresentacionPostgres(pool);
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
    const lista = await repositorio.listarAsignaciones(e.idCandidato);
    expect(lista).toEqual([
      { id: e.idAsignacion, idEstado: 1, fechaInicio: null, nombre: expect.stringContaining(prefijo), descripcion: 'Descripción', tiempoLimiteMin: 30, cantidadPreguntas: 2 },
    ]);
  });

  it('HU-R1-008 · Solo assessments propios: no incluye asignaciones de otros candidatos', async () => {
    const e = await escenario();
    const otro = await escenario();
    const lista = await repositorio.listarAsignaciones(e.idCandidato);
    expect(lista.map((a) => a.id)).toEqual([e.idAsignacion]);
    expect(otro.idAsignacion).not.toBe(e.idAsignacion);
  });

  it('HU-R1-008 · Sin assessments asignados: devuelve lista vacía', async () => {
    expect(await repositorio.listarAsignaciones(await nuevoUsuario(2))).toEqual([]);
  });
});

describe('HU-R1-009 · Persistencia del detalle en PostgreSQL', () => {
  it('buscarAsignacion devuelve null para una asignación de otro candidato o inexistente', async () => {
    const e = await escenario();
    const otro = await nuevoUsuario(2);
    expect(await repositorio.buscarAsignacion(e.idAsignacion, otro)).toBeNull();
    expect(await repositorio.buscarAsignacion(idInexistente, e.idCandidato)).toBeNull();
    expect(await repositorio.buscarAsignacion(e.idAsignacion, e.idCandidato)).toMatchObject({ id: e.idAsignacion, idEstado: 1 });
  });

  it('HU-R1-009 · Estado de las preguntas: califica el último envío (RN-003) y marca Respondida', async () => {
    const e = await escenario(2);
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[0]!, 10, '2030-01-01T10:05:00Z');
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[0]!, 4, '2030-01-01T10:10:00Z');
    const preguntas = await repositorio.listarPreguntas(e.idAsignacion);
    expect(preguntas.map((p) => [p.orden, p.respondida, p.puntajeObtenido])).toEqual([
      [1, true, 4],
      [2, false, 0],
    ]);
  });

  it('HU-R1-006 · Caso de prueba oculto: el detalle completo no contiene ninguna cadena de los ocultos', async () => {
    const e = await escenario(2);
    const detalle = await obtenerDetalleAssessment(
      { idAsignacion: e.idAsignacion, idCandidato: e.idCandidato },
      { repositorioPresentacion: repositorio, reloj: () => new Date('2030-01-01T10:10:00Z') },
    );
    expect(detalle.preguntas[0]!.casosVisibles).toEqual([{ entrada: 'visible-in', salidaEsperada: 'visible-out' }]);
    expect(JSON.stringify(detalle)).not.toContain('SECRETO');
    expect(detalle.tiempoRestanteSegundos).toBe(1200);
  });
});

describe('HU-R1-009 · Inicio atómico del assessment en PostgreSQL', () => {
  it('registra la hora de inicio y pasa a En curso', async () => {
    const e = await escenario();
    const ahora = new Date('2030-02-02T08:00:00Z');
    await repositorio.iniciar(e.idAsignacion, e.idCandidato, ahora);
    const fila = await pool.query('SELECT id_estado, fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0].id_estado).toBe(2);
    expect(fila.rows[0].fecha_inicio).toEqual(ahora);
  });

  it('dos inicios simultáneos dejan una sola hora de inicio (RN-006)', async () => {
    const e = await escenario();
    const primera = new Date('2030-02-02T08:00:00Z');
    const segunda = new Date('2030-02-02T08:00:05Z');
    await Promise.all([
      repositorio.iniciar(e.idAsignacion, e.idCandidato, primera),
      repositorio.iniciar(e.idAsignacion, e.idCandidato, segunda),
    ]);
    const fila = await pool.query('SELECT id_estado, fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0].id_estado).toBe(2);
    expect([primera.getTime(), segunda.getTime()]).toContain(fila.rows[0].fecha_inicio.getTime());
    const antes = fila.rows[0].fecha_inicio as Date;
    await repositorio.iniciar(e.idAsignacion, e.idCandidato, new Date('2031-01-01T00:00:00Z'));
    const despues = await pool.query('SELECT fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(despues.rows[0].fecha_inicio).toEqual(antes);
  });

  it('dos iniciarAssessment simultáneos devuelven la misma hora de inicio', async () => {
    const e = await escenario();
    const dependencias = (segundos: number) => ({
      repositorioPresentacion: repositorio,
      reloj: () => new Date(Date.UTC(2030, 1, 2, 8, 0, segundos)),
    });
    const solicitud = { idAsignacion: e.idAsignacion, idCandidato: e.idCandidato };
    const [a, b] = await Promise.all([iniciarAssessment(solicitud, dependencias(0)), iniciarAssessment(solicitud, dependencias(5))]);
    expect(a.fechaInicio).toBe(b.fechaInicio);
  });

  it('no inicia la asignación de otro candidato', async () => {
    const e = await escenario();
    await repositorio.iniciar(e.idAsignacion, await nuevoUsuario(2), new Date());
    const fila = await pool.query('SELECT id_estado, fecha_inicio FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0]).toEqual({ id_estado: 1, fecha_inicio: null });
  });
});

describe('HU-R1-010 · Finalización por tiempo agotado en PostgreSQL', () => {
  it('finaliza solo un assessment En curso y registra la fecha fin', async () => {
    const e = await escenario(2);
    const fin = new Date('2030-01-01T10:30:00Z');
    await repositorio.finalizar(e.idAsignacion, e.idCandidato, fin);
    const fila = await pool.query('SELECT id_estado, fecha_fin FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0].id_estado).toBe(3);
    expect(fila.rows[0].fecha_fin).toEqual(fin);
    await repositorio.finalizar(e.idAsignacion, e.idCandidato, new Date('2031-01-01T00:00:00Z'));
    const otra = await pool.query('SELECT fecha_fin FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(otra.rows[0].fecha_fin).toEqual(fin);
  });

  it('no finaliza un assessment Pendiente', async () => {
    const e = await escenario(1);
    await repositorio.finalizar(e.idAsignacion, e.idCandidato, new Date());
    const fila = await pool.query('SELECT id_estado FROM asignaciones WHERE id_asignacion = $1', [e.idAsignacion]);
    expect(fila.rows[0].id_estado).toBe(1);
  });
});
