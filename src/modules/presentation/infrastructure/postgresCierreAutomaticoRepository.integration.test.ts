import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { finalizarVencidos } from '../application/finalizarVencidos.js';
import { PostgresCierreAutomaticoRepository } from './postgresCierreAutomaticoRepository.js';
import { PostgresPresentacionRepository } from './postgresPresentacionRepository.js';

const urlBaseDatos = process.env['DATABASE_URL'];
// Las fechas son de 2020 para no cerrar asignaciones En curso de otras suites (que usan 2030) al correr en paralelo.
const prefijo = `prueba-cierre-${process.pid}-${Date.now()}`;

let pool: pg.Pool;
let repository: PostgresCierreAutomaticoRepository;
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

async function nuevaEvaluacion(tiempoLimiteMin: number): Promise<string> {
  contador += 1;
  const { rows } = await pool.query<{ id_evaluacion: string }>(
    `INSERT INTO evaluaciones (nombre, descripcion, tiempo_limite_min, cantidad_preguntas, creado_por)
     VALUES ($1, 'Descripción', $2, 1, $3) RETURNING id_evaluacion`,
    [`${prefijo}-${contador}`, tiempoLimiteMin, idAdmin],
  );
  return rows[0]!.id_evaluacion;
}

async function nuevaAsignacion(idEvaluacion: string, idEstado: number, fechaInicio: string | null): Promise<string> {
  const idCandidato = await nuevoUsuario(2);
  const { rows } = await pool.query<{ id_asignacion: string }>(
    'INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado, fecha_inicio) VALUES ($1, $2, $3, $4) RETURNING id_asignacion',
    [idEvaluacion, idCandidato, idEstado, fechaInicio],
  );
  return rows[0]!.id_asignacion;
}

async function estadoDe(idAsignacion: string): Promise<{ idEstado: number; fechaFin: Date | null }> {
  const { rows } = await pool.query<{ id_estado: number; fecha_fin: Date | null }>(
    'SELECT id_estado, fecha_fin FROM asignaciones WHERE id_asignacion = $1',
    [idAsignacion],
  );
  return { idEstado: rows[0]!.id_estado, fechaFin: rows[0]!.fecha_fin };
}

async function limpiar(): Promise<void> {
  await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idAdmin]);
}

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error('Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.');
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  repository = new PostgresCierreAutomaticoRepository(pool);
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

describe('HU-R1-014 · Cierre automático por tiempo (PostgreSQL)', () => {
  it('cierra solo las asignaciones En curso vencidas, con la hora real de vencimiento como fecha fin', async () => {
    const evaluacion = await nuevaEvaluacion(30);
    const vencida = await nuevaAsignacion(evaluacion, 2, '2020-01-01T10:00:00Z');
    const justoEnElLimite = await nuevaAsignacion(evaluacion, 2, '2020-01-01T10:30:00Z');
    const vigente = await nuevaAsignacion(evaluacion, 2, '2020-01-01T11:00:00Z');
    const pendiente = await nuevaAsignacion(evaluacion, 1, null);
    const yaFinalizada = await nuevaAsignacion(evaluacion, 3, '2020-01-01T08:00:00Z');
    await pool.query("UPDATE asignaciones SET fecha_fin = '2020-01-01T08:20:00Z' WHERE id_asignacion = $1", [yaFinalizada]);

    const clock = () => new Date('2020-01-01T11:00:00.000Z');
    const cerradas = await finalizarVencidos({ cierreAutomaticoRepository: repository, clock });

    expect(cerradas).toBe(2);
    expect(await estadoDe(vencida)).toEqual({ idEstado: 3, fechaFin: new Date('2020-01-01T10:30:00.000Z') });
    expect(await estadoDe(justoEnElLimite)).toEqual({ idEstado: 3, fechaFin: new Date('2020-01-01T11:00:00.000Z') });
    expect(await estadoDe(vigente)).toEqual({ idEstado: 2, fechaFin: null });
    expect(await estadoDe(pendiente)).toEqual({ idEstado: 1, fechaFin: null });
    expect(await estadoDe(yaFinalizada)).toEqual({ idEstado: 3, fechaFin: new Date('2020-01-01T08:20:00.000Z') });
  });

  it('es idempotente: una segunda ejecución cierra 0 y no cambia la fecha fin', async () => {
    const evaluacion = await nuevaEvaluacion(30);
    const vencida = await nuevaAsignacion(evaluacion, 2, '2020-01-01T10:00:00Z');
    const clock = () => new Date('2020-01-01T12:00:00.000Z');
    expect(await finalizarVencidos({ cierreAutomaticoRepository: repository, clock })).toBe(1);
    expect(await finalizarVencidos({ cierreAutomaticoRepository: repository, clock: () => new Date('2020-01-01T13:00:00.000Z') })).toBe(0);
    expect(await estadoDe(vencida)).toEqual({ idEstado: 3, fechaFin: new Date('2020-01-01T10:30:00.000Z') });
  });

  it('ejecuciones simultáneas no cierran dos veces la misma asignación', async () => {
    const evaluacion = await nuevaEvaluacion(30);
    await nuevaAsignacion(evaluacion, 2, '2020-01-01T10:00:00Z');
    const ahora = new Date('2020-01-01T12:00:00.000Z');
    const resultados = await Promise.all([repository.finalizarVencidos(ahora), repository.finalizarVencidos(ahora)]);
    expect(resultados.reduce((a, b) => a + b, 0)).toBe(1);
  });
});

describe('HU-R1-014 · Fecha de finalización de la asignación (PostgreSQL)', () => {
  it('buscarAsignacion devuelve la fecha fin de una asignación cerrada', async () => {
    const evaluacion = await nuevaEvaluacion(30);
    const idAsignacion = await nuevaAsignacion(evaluacion, 2, '2020-01-01T10:00:00Z');
    const { rows } = await pool.query<{ id_candidato: string }>('SELECT id_candidato FROM asignaciones WHERE id_asignacion = $1', [idAsignacion]);
    const presentacion = new PostgresPresentacionRepository(pool);
    expect((await presentacion.buscarAsignacion(idAsignacion, rows[0]!.id_candidato))?.fechaFin).toBeNull();
    await presentacion.finalizar(idAsignacion, rows[0]!.id_candidato, new Date('2020-01-01T10:12:00.000Z'));
    expect((await presentacion.buscarAsignacion(idAsignacion, rows[0]!.id_candidato))?.fechaFin).toEqual(new Date('2020-01-01T10:12:00.000Z'));
  });
});
