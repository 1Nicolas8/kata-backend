import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { obtenerResultados } from '../aplicacion/obtenerResultados.js';
import { RepositorioPresentacionPostgres } from './repositorioPresentacionPostgres.js';
import { RepositorioResultadosPostgres } from './repositorioResultadosPostgres.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-res-${process.pid}-${Date.now()}`;

let pool: pg.Pool;
let repositorio: RepositorioResultadosPostgres;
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

/** Assessment de tres preguntas (3 casos cada una: 2 visibles y 1 oculto con marcadores SECRETO), finalizado. */
async function escenario(): Promise<{ idAsignacion: string; idCandidato: string; idsPreguntas: string[]; idsCasos: string[][] }> {
  contador += 1;
  const evaluacion = await pool.query<{ id_evaluacion: string }>(
    `INSERT INTO evaluaciones (nombre, descripcion, tiempo_limite_min, cantidad_preguntas, creado_por)
     VALUES ($1, 'Descripción', 30, 3, $2) RETURNING id_evaluacion`,
    [`${prefijo}-${contador}`, idAdmin],
  );
  const idEvaluacion = evaluacion.rows[0]!.id_evaluacion;
  const idsPreguntas: string[] = [];
  const idsCasos: string[][] = [];
  for (const orden of [1, 2, 3]) {
    const p = await pool.query<{ id_pregunta: string }>(
      `INSERT INTO preguntas (id_evaluacion, titulo, descripcion, puntaje, orden) VALUES ($1, $2, 'x', 10, $3) RETURNING id_pregunta`,
      [idEvaluacion, `Pregunta ${orden}`, orden],
    );
    idsPreguntas.push(p.rows[0]!.id_pregunta);
    const casos = await pool.query<{ id_caso: string }>(
      `INSERT INTO casos_prueba (id_pregunta, entrada, salida_esperada, es_oculto, orden) VALUES
         ($1, 'v1', 'o1', false, 1), ($1, 'v2', 'o2', false, 2), ($1, 'SECRETO-ENTRADA', 'SECRETO-ESPERADA', true, 3)
       RETURNING id_caso`,
      [p.rows[0]!.id_pregunta],
    );
    idsCasos.push(casos.rows.map((c) => c.id_caso));
  }
  const idCandidato = await nuevoUsuario(2);
  const asignacion = await pool.query<{ id_asignacion: string }>(
    `INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado, fecha_inicio, fecha_fin) VALUES ($1, $2, 3, $3, $4)
     RETURNING id_asignacion`,
    [idEvaluacion, idCandidato, new Date('2030-01-01T10:00:00Z'), new Date('2030-01-01T10:20:30Z')],
  );
  return { idAsignacion: asignacion.rows[0]!.id_asignacion, idCandidato, idsPreguntas, idsCasos };
}

async function nuevoEnvio(idAsignacion: string, idPregunta: string, exitosos: number, puntaje: number, fecha: string, idCaso: string): Promise<void> {
  const { rows } = await pool.query<{ id_envio: string }>(
    `INSERT INTO envios (id_asignacion, id_pregunta, id_lenguaje, id_estado, codigo_fuente, casos_exitosos, casos_totales, puntaje_obtenido, fecha_envio)
     VALUES ($1, $2, 1, 1, 'SECRETO-CODIGO', $3, 3, $4, $5) RETURNING id_envio`,
    [idAsignacion, idPregunta, exitosos, puntaje, fecha],
  );
  await pool.query(
    `INSERT INTO resultados_casos (id_envio, id_caso, exitoso, salida_obtenida) VALUES ($1, $2, true, 'SECRETO-OBTENIDA')`,
    [rows[0]!.id_envio, idCaso],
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
  repositorio = new RepositorioResultadosPostgres(pool);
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

describe('HU-R1-015 · Persistencia de los resultados en PostgreSQL', () => {
  it('Detalle por pregunta: usa el último envío (RN-003), cuenta ocultos en el total y deja sin responder en cero', async () => {
    const e = await escenario();
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[0]!, 3, 10, '2030-01-01T10:05:00Z', e.idsCasos[0]![0]!);
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[0]!, 1, 3.33, '2030-01-01T10:10:00Z', e.idsCasos[0]![0]!);
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[1]!, 3, 10, '2030-01-01T10:06:00Z', e.idsCasos[1]![0]!);
    const filas = await repositorio.listarResultadosPreguntas(e.idAsignacion, e.idCandidato);
    expect(filas.map((f) => [f.orden, f.respondida, f.casosExitosos, f.casosTotales, f.puntajeObtenido, f.puntaje])).toEqual([
      [1, true, 1, 3, 3.33, 10],
      [2, true, 3, 3, 10, 10],
      [3, false, 0, 3, 0, 10],
    ]);
  });

  it('una asignación de otro candidato no devuelve filas', async () => {
    const e = await escenario();
    expect(await repositorio.listarResultadosPreguntas(e.idAsignacion, await nuevoUsuario(2))).toEqual([]);
  });

  it('Resumen de resultados: el caso de uso calcula el resumen y el JSON no contiene datos secretos', async () => {
    const e = await escenario();
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[0]!, 3, 10, '2030-01-01T10:05:00Z', e.idsCasos[0]![0]!);
    await nuevoEnvio(e.idAsignacion, e.idsPreguntas[1]!, 2, 6.67, '2030-01-01T10:06:00Z', e.idsCasos[1]![0]!);
    const resultados = await obtenerResultados(
      { idAsignacion: e.idAsignacion, idCandidato: e.idCandidato },
      { repositorioPresentacion: new RepositorioPresentacionPostgres(pool), repositorioResultados: repositorio, reloj: () => new Date() },
    );
    expect(resultados).toMatchObject({
      puntajeObtenido: 16.67, puntajeMaximo: 30, preguntasCorrectas: 1, preguntasIncorrectas: 2, tiempoConsumidoSegundos: 1230,
    });
    expect(JSON.stringify(resultados)).not.toContain('SECRETO');
  });
});
