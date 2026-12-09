import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PostgresAsignacionRepository } from './postgresAsignacionRepository.js';
import { PostgresAssessmentRepository } from './postgresAssessmentRepository.js';
import { PostgresCasoPruebaRepository } from './postgresCasoPruebaRepository.js';
import { PostgresConsultasRepository } from './postgresConsultasRepository.js';
import { PostgresPreguntaRepository } from './postgresPreguntaRepository.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-cons-${process.pid}-${Date.now()}`;
const idInexistente = '00000000-0000-4000-8000-000000000000';

let pool: pg.Pool;
let consultas: PostgresConsultasRepository;
let assessments: PostgresAssessmentRepository;
let preguntas: PostgresPreguntaRepository;
let casos: PostgresCasoPruebaRepository;
let asignaciones: PostgresAsignacionRepository;
let idAdmin: string;
let contador = 0;

async function nuevoUsuario(rol: number, fecha?: string, nombre = 'Usuario de Prueba', sufijoCorreo = String(contador + 1)): Promise<string> {
  contador += 1;
  const { rows } = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena, fecha_creacion)
     VALUES ($1, $4, $2, 'hash-de-prueba', COALESCE($3::timestamptz, now())) RETURNING id_usuario`,
    [rol, `${prefijo}-${sufijoCorreo}@ejemplo.test`, fecha ?? null, nombre],
  );
  return rows[0]!.id_usuario;
}
async function nuevoAssessment(cantidad: number): Promise<string> {
  contador += 1;
  const creado = await assessments.crear({
    nombre: `${prefijo}-${contador}`,
    descripcion: 'x',
    tiempoLimiteMin: 30,
    cantidadPreguntas: cantidad,
    creadoPor: idAdmin,
  });
  return creado.id;
}

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error('Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.');
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  consultas = new PostgresConsultasRepository(pool);
  assessments = new PostgresAssessmentRepository(pool);
  preguntas = new PostgresPreguntaRepository(pool);
  casos = new PostgresCasoPruebaRepository(pool);
  asignaciones = new PostgresAsignacionRepository(pool);
  idAdmin = await nuevoUsuario(1);
});

afterEach(async () => {
  await pool.query(
    `DELETE FROM envios WHERE id_asignacion IN
       (SELECT a.id_asignacion FROM asignaciones a JOIN evaluaciones e ON e.id_evaluacion = a.id_evaluacion WHERE e.creado_por = $1)`,
    [idAdmin],
  );
  await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idAdmin]);
  await pool.query('DELETE FROM usuarios WHERE correo LIKE $1 AND id_usuario <> $2', [`${prefijo}-%@ejemplo.test`, idAdmin]);
});

afterAll(async () => {
  if (pool) {
    await pool.query(
      `DELETE FROM envios WHERE id_asignacion IN
         (SELECT a.id_asignacion FROM asignaciones a JOIN evaluaciones e ON e.id_evaluacion = a.id_evaluacion WHERE e.creado_por = $1)`,
      [idAdmin],
    );
    await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idAdmin]);
    await pool.query('DELETE FROM usuarios WHERE correo LIKE $1', [`${prefijo}-%@ejemplo.test`]);
    await pool.end();
  }
});

describe('Listado de candidatos para el administrador en PostgreSQL', () => {
  it('lista solo candidatos, del más reciente al más antiguo, sin el hash', async () => {
    const antiguo = await nuevoUsuario(2, '2020-01-01T00:00:00Z');
    const reciente = await nuevoUsuario(2, '2021-01-01T00:00:00Z');
    const lista = (await consultas.listarCandidatos()).filter((c) => c.correo.startsWith(prefijo));
    expect(lista.map((c) => c.id)).toEqual([reciente, antiguo]);
    expect(lista.some((c) => c.id === idAdmin)).toBe(false);
    expect(Object.keys(lista[0]!).sort()).toEqual(['activo', 'cantidadAssessmentsAsignados', 'correo', 'fechaCreacion', 'id', 'nombre']);
    expect(lista[0]!.fechaCreacion).toBe('2021-01-01T00:00:00.000Z');
    expect(JSON.stringify(lista).toLowerCase()).not.toContain('hash');
  });
});

describe('HU-R2-004 · Listado de candidatos: assessments asignados y búsqueda (PostgreSQL)', () => {
  const propios = async (busqueda?: string) =>
    (await consultas.listarCandidatos(busqueda)).filter((c) => c.correo.startsWith(prefijo));

  it('cuenta los assessments asignados de cada candidato (0 si no tiene)', async () => {
    const conDos = await nuevoUsuario(2);
    const sinNinguno = await nuevoUsuario(2);
    const a1 = await nuevoAssessment(1);
    const a2 = await nuevoAssessment(1);
    await pool.query('INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado) VALUES ($1, $3, 1), ($2, $3, 1)', [a1, a2, conDos]);
    const lista = await propios();
    expect(lista.find((c) => c.id === conDos)!.cantidadAssessmentsAsignados).toBe(2);
    expect(lista.find((c) => c.id === sinNinguno)!.cantidadAssessmentsAsignados).toBe(0);
  });

  it('filtra por nombre o por correo sin distinguir mayúsculas ni acentos', async () => {
    const jose = await nuevoUsuario(2, undefined, 'José Pérez', 'jp');
    await nuevoUsuario(2, undefined, 'Otra Persona', 'otra');
    expect((await propios('JOSE')).map((c) => c.id)).toEqual([jose]);
    expect((await propios('pérez')).map((c) => c.id)).toEqual([jose]);
    expect((await propios(`${prefijo}-JP`.toUpperCase())).map((c) => c.id)).toEqual([jose]);
  });

  it('el término se busca literalmente: % y _ no son comodines', async () => {
    const literal = await nuevoUsuario(2, undefined, '100%_real', 'lit');
    await nuevoUsuario(2, undefined, '100abreal', 'otro');
    expect((await propios('100%_')).map((c) => c.id)).toEqual([literal]);
    expect(await propios('%')).toHaveLength(1);
    expect((await propios('\\')).length).toBe(0);
  });

  it('sin coincidencias devuelve una lista vacía', async () => {
    await nuevoUsuario(2);
    expect(await propios('zzz-no-existe-zzz')).toEqual([]);
  });

  it('no incluye administradores aunque coincidan', async () => {
    await nuevoUsuario(1, undefined, 'Admin Coincidente', 'adm');
    expect((await propios('Coincidente'))).toEqual([]);
  });

  it('incluye candidatos inactivos con activo false', async () => {
    const id = await nuevoUsuario(2, undefined, 'Inactivo Prueba', 'ina');
    await pool.query('UPDATE usuarios SET activo = false WHERE id_usuario = $1', [id]);
    expect((await propios('Inactivo')).map((c) => [c.id, c.activo])).toEqual([[id, false]]);
  });
});

describe('HU-R1-004 · Listado de assessments en PostgreSQL', () => {
  it('cuenta las preguntas realmente registradas y ordena por creación descendente', async () => {
    const primero = await nuevoAssessment(3);
    const segundo = await nuevoAssessment(2);
    await pool.query("UPDATE evaluaciones SET fecha_creacion = '2020-01-01' WHERE id_evaluacion = $1", [primero]);
    await preguntas.crear({ idAssessment: primero, titulo: 'A', descripcion: 'x', puntaje: 5, lenguajes: [{ id: 1, plantillaCodigo: null }] });
    await preguntas.crear({ idAssessment: primero, titulo: 'B', descripcion: 'x', puntaje: 5, lenguajes: [{ id: 1, plantillaCodigo: null }] });
    const lista = (await consultas.listarAssessments()).filter((a) => [primero, segundo].includes(a.id));
    expect(lista.map((a) => a.id)).toEqual([segundo, primero]);
    expect(lista[1]).toMatchObject({ cantidadPreguntas: 3, preguntasRegistradas: 2, tiempoLimiteMin: 30, activo: true });
    expect(lista[0]!.preguntasRegistradas).toBe(0);
  });
});

describe('HU-R1-004 · Listado de assessments · completitud', () => {
  it('completo solo cuando hay tantas preguntas como las definidas y cada una con un caso visible y uno oculto', async () => {
    const vacio = await nuevoAssessment(1);
    const sinOculto = await nuevoAssessment(1);
    const faltaPregunta = await nuevoAssessment(2);
    const completo = await nuevoAssessment(2);
    const registrar = async (idAssessment: string, visibles: number, ocultos: number) => {
      const p = await preguntas.crear({ idAssessment, titulo: 'P', descripcion: 'x', puntaje: 5, lenguajes: [{ id: 1, plantillaCodigo: null }] });
      for (let i = 0; i < visibles; i += 1) await casos.crear({ idPregunta: p.id, entrada: 'a', salidaEsperada: 'b', esOculto: false });
      for (let i = 0; i < ocultos; i += 1) await casos.crear({ idPregunta: p.id, entrada: 'c', salidaEsperada: 'd', esOculto: true });
    };
    await registrar(sinOculto, 2, 0);
    await registrar(faltaPregunta, 1, 1);
    await registrar(completo, 1, 1);
    await registrar(completo, 3, 2);
    const lista = await consultas.listarAssessments();
    const completoDe = (id: string) => lista.find((a) => a.id === id)!.completo;
    expect(completoDe(vacio)).toBe(false);
    expect(completoDe(sinOculto)).toBe(false);
    expect(completoDe(faltaPregunta)).toBe(false);
    expect(completoDe(completo)).toBe(true);
    expect(lista.find((a) => a.id === completo)!.preguntasRegistradas).toBe(2);
  });
});

describe('HU-R1-006 · Casos mínimos por pregunta: detalle en PostgreSQL', () => {
  it('devuelve preguntas ordenadas con lenguajes, casos completos (incluidos ocultos) y asignados', async () => {
    const id = await nuevoAssessment(2);
    const p1 = await preguntas.crear({ idAssessment: id, titulo: 'Suma', descripcion: 'd1', puntaje: 10, lenguajes: [{ id: 3, plantillaCodigo: 'print(1)\n' }, { id: 1, plantillaCodigo: null }] });
    const p2 = await preguntas.crear({ idAssessment: id, titulo: 'Resta', descripcion: 'd2', puntaje: 20, lenguajes: [{ id: 2, plantillaCodigo: '' }] });
    await casos.crear({ idPregunta: p1.id, entrada: '1 2', salidaEsperada: '3', esOculto: false });
    const oculto = await casos.crear({ idPregunta: p1.id, entrada: '5 5', salidaEsperada: '10', esOculto: true });
    await casos.crear({ idPregunta: p2.id, entrada: '', salidaEsperada: '0', esOculto: false });
    await casos.crear({ idPregunta: p2.id, entrada: '9', salidaEsperada: '9', esOculto: true });
    const candidato = await nuevoUsuario(2);
    await asignaciones.asignar(id, [candidato]);

    const detalle = await consultas.obtenerAssessment(id);
    expect(detalle).toMatchObject({ id, cantidadPreguntas: 2, tiempoLimiteMin: 30, activo: true, asignados: [candidato] });
    expect(detalle!.preguntas.map((p) => p.id)).toEqual([p1.id, p2.id]);
    expect(detalle!.preguntas[0]).toMatchObject({ orden: 1, titulo: 'Suma', descripcion: 'd1', puntaje: 10 });
    expect(detalle!.preguntas[0]!.lenguajes).toEqual([
      { id: 1, nombre: 'Java', plantillaCodigo: null },
      { id: 3, nombre: 'Python', plantillaCodigo: 'print(1)\n' },
    ]);
    expect(detalle!.preguntas[1]!.lenguajes).toEqual([{ id: 2, nombre: 'JavaScript (Node.js)', plantillaCodigo: '' }]);
    expect(detalle!.preguntas[0]!.casos[1]).toEqual({ id: oculto.id, orden: 2, entrada: '5 5', salidaEsperada: '10', esOculto: true });
    expect(detalle!.preguntas[1]!.casos).toHaveLength(2);
    expect(JSON.stringify(detalle).toLowerCase()).not.toContain('hash');
  });

  it('un assessment sin preguntas ni asignados devuelve listas vacías', async () => {
    const id = await nuevoAssessment(1);
    const detalle = await consultas.obtenerAssessment(id);
    expect(detalle).toMatchObject({ preguntas: [], asignados: [] });
  });

  it('una pregunta sin casos devuelve la lista de casos vacía', async () => {
    const id = await nuevoAssessment(1);
    await preguntas.crear({ idAssessment: id, titulo: 'A', descripcion: 'x', puntaje: 5, lenguajes: [{ id: 1, plantillaCodigo: null }] });
    expect((await consultas.obtenerAssessment(id))!.preguntas[0]!.casos).toEqual([]);
  });

  it('devuelve null si el assessment no existe', async () => {
    expect(await consultas.obtenerAssessment(idInexistente)).toBeNull();
  });
});

describe('HU-R2-002 · Eliminación y desactivación de assessment: indicador tieneEnvios (PostgreSQL)', () => {
  async function conEnvio(idAssessment: string): Promise<void> {
    const pregunta = await preguntas.crear({ idAssessment, titulo: 'P', descripcion: 'x', puntaje: 5, lenguajes: [{ id: 1, plantillaCodigo: null }] });
    const candidato = await nuevoUsuario(2);
    const { rows } = await pool.query<{ id_asignacion: string }>(
      'INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado, fecha_inicio) VALUES ($1, $2, 2, now()) RETURNING id_asignacion',
      [idAssessment, candidato],
    );
    await pool.query(
      `INSERT INTO envios (id_asignacion, id_pregunta, id_lenguaje, id_estado, codigo_fuente, casos_exitosos, casos_totales, puntaje_obtenido)
       VALUES ($1, $2, 1, 1, 'codigo', 1, 2, 5)`,
      [rows[0]!.id_asignacion, pregunta.id],
    );
  }

  it('el listado indica tieneEnvios true solo si alguna asignación tiene envíos', async () => {
    const conEnvios = await nuevoAssessment(1);
    const sinEnvios = await nuevoAssessment(1);
    const soloAsignado = await nuevoAssessment(1);
    await conEnvio(conEnvios);
    await pool.query('INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado) VALUES ($1, $2, 1)', [soloAsignado, await nuevoUsuario(2)]);
    const lista = await consultas.listarAssessments();
    const tiene = (id: string) => lista.find((a) => a.id === id)!.tieneEnvios;
    expect(tiene(conEnvios)).toBe(true);
    expect(tiene(sinEnvios)).toBe(false);
    expect(tiene(soloAsignado)).toBe(false);
  });

  it('el detalle indica tieneEnvios según existan envíos de alguna asignación', async () => {
    const conEnvios = await nuevoAssessment(1);
    const sinEnvios = await nuevoAssessment(1);
    await conEnvio(conEnvios);
    expect((await consultas.obtenerAssessment(conEnvios))!.tieneEnvios).toBe(true);
    expect((await consultas.obtenerAssessment(sinEnvios))!.tieneEnvios).toBe(false);
  });
});
