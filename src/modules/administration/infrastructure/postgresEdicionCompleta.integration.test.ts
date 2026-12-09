import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { editarAssessmentCompleto } from '../application/editarAssessmentCompleto.js';
import type { PreguntaEditable } from '../application/ports.js';
import { AssessmentConEnvios, AssessmentNoEncontrado, CasoPruebaNoEncontrado, PreguntaIncompleta, PreguntaNoEncontrada } from '../domain/errors.js';
import { PostgresAssessmentRepository } from './postgresAssessmentRepository.js';
import { PostgresConsultasRepository } from './postgresConsultasRepository.js';

const urlBaseDatos = process.env['DATABASE_URL'];
const prefijo = `prueba-edcompleta-${process.pid}-${Date.now()}`;
const idInexistente = '00000000-0000-4000-8000-000000000000';

let pool: pg.Pool;
let assessments: PostgresAssessmentRepository;
let consultas: PostgresConsultasRepository;
let idAdmin: string;
let contador = 0;

const casosBase = [
  { entrada: '1 2', salidaEsperada: '3', esOculto: false },
  { entrada: '5 5', salidaEsperada: '10', esOculto: true },
];
const preguntaBase = (titulo: string) => ({
  titulo,
  descripcion: 'Descripción',
  puntaje: 10,
  lenguajes: [{ id: 1, plantillaCodigo: null }],
  casos: casosBase,
});

/** Assessment de 2 preguntas (A y B) con 2 casos cada una. */
async function escenario() {
  contador += 1;
  const creado = await assessments.crearCompleto({
    nombre: `${prefijo}-${contador}`,
    descripcion: 'Descripción',
    tiempoLimiteMin: 30,
    cantidadPreguntas: 2,
    creadoPor: idAdmin,
    preguntas: [preguntaBase('A'), preguntaBase('B')],
  });
  return { idAssessment: creado.id, nombre: `${prefijo}-${contador}`, detalle: (await consultas.obtenerAssessment(creado.id))! };
}

async function conEnvio(idAssessment: string, idPregunta: string): Promise<void> {
  contador += 1;
  const usuario = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena) VALUES (2, 'Candidato de Prueba', $1, 'hash-de-prueba')
     RETURNING id_usuario`,
    [`${prefijo}-${contador}@ejemplo.test`],
  );
  const asignacion = await pool.query<{ id_asignacion: string }>(
    `INSERT INTO asignaciones (id_evaluacion, id_candidato, id_estado, fecha_inicio) VALUES ($1, $2, 2, now()) RETURNING id_asignacion`,
    [idAssessment, usuario.rows[0]!.id_usuario],
  );
  await pool.query(
    `INSERT INTO envios (id_asignacion, id_pregunta, id_lenguaje, id_estado, codigo_fuente, casos_exitosos, casos_totales, puntaje_obtenido)
     VALUES ($1, $2, 1, 1, 'codigo', 1, 2, 5)`,
    [asignacion.rows[0]!.id_asignacion, idPregunta],
  );
}

async function limpiar(): Promise<void> {
  await pool.query(
    `DELETE FROM envios WHERE id_asignacion IN
       (SELECT a.id_asignacion FROM asignaciones a JOIN evaluaciones e ON e.id_evaluacion = a.id_evaluacion WHERE e.creado_por = $1)`,
    [idAdmin],
  );
  await pool.query('DELETE FROM evaluaciones WHERE creado_por = $1', [idAdmin]);
  await pool.query('DELETE FROM usuarios WHERE id_rol = 2 AND correo LIKE $1', [`${prefijo}-%@ejemplo.test`]);
}

beforeAll(async () => {
  if (!urlBaseDatos) {
    throw new Error('Falta la variable de entorno DATABASE_URL: las pruebas de PostgreSQL necesitan una conexión.');
  }
  pool = new pg.Pool({ connectionString: urlBaseDatos });
  assessments = new PostgresAssessmentRepository(pool);
  consultas = new PostgresConsultasRepository(pool);
  const usuario = await pool.query<{ id_usuario: string }>(
    `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena) VALUES (1, 'Admin de Prueba', $1, 'hash-de-prueba')
     RETURNING id_usuario`,
    [`${prefijo}-admin@ejemplo.test`],
  );
  idAdmin = usuario.rows[0]!.id_usuario;
});
afterEach(async () => {
  await limpiar();
});
afterAll(async () => {
  if (pool) {
    try {
      if (idAdmin !== undefined) await limpiar();
      await pool.query('DELETE FROM usuarios WHERE correo = $1', [`${prefijo}-admin@ejemplo.test`]);
    } finally {
      await pool.end();
    }
  }
});

const cambios = { nombre: 'Nuevo nombre', descripcion: 'Nueva descripción', tiempoLimiteMin: 45 };

describe('HU-R2-001 · Edición completa y atómica del assessment (PostgreSQL)', () => {
  it('deja las preguntas y los casos exactamente como se envían: actualiza, crea y elimina, con orden contiguo', async () => {
    const { idAssessment, detalle } = await escenario();
    const [a, b] = detalle.preguntas;
    const nueva: PreguntaEditable = { ...preguntaBase('Nueva primera'), lenguajes: [{ id: 2, plantillaCodigo: 'js()' }] };
    const conservada: PreguntaEditable = {
      id: a!.id,
      titulo: 'A editada',
      descripcion: 'Otra',
      puntaje: 20,
      lenguajes: [{ id: 3, plantillaCodigo: 'py()' }, { id: 1, plantillaCodigo: null }],
      casos: [
        { entrada: 'nuevo', salidaEsperada: 'n', esOculto: true },
        { id: a!.casos[1]!.id, entrada: 'editado', salidaEsperada: 'e', esOculto: false },
      ],
    };
    await assessments.actualizarCompleto(idAssessment, { ...cambios, preguntas: [nueva, conservada] });

    const resultado = (await consultas.obtenerAssessment(idAssessment))!;
    expect(resultado).toMatchObject({ ...cambios, cantidadPreguntas: 2, tieneEnvios: false });
    expect(resultado.preguntas.map((p) => [p.orden, p.titulo])).toEqual([[1, 'Nueva primera'], [2, 'A editada']]);
    expect(resultado.preguntas[0]!.lenguajes).toEqual([{ id: 2, nombre: 'JavaScript (Node.js)', plantillaCodigo: 'js()' }]);
    expect(resultado.preguntas[1]).toMatchObject({ id: a!.id, descripcion: 'Otra', puntaje: 20 });
    expect(resultado.preguntas[1]!.lenguajes).toEqual([
      { id: 1, nombre: 'Java', plantillaCodigo: null },
      { id: 3, nombre: 'Python', plantillaCodigo: 'py()' },
    ]);
    expect(resultado.preguntas[1]!.casos.map((c) => [c.orden, c.entrada, c.esOculto])).toEqual([[1, 'nuevo', true], [2, 'editado', false]]);
    expect(resultado.preguntas[1]!.casos[1]!.id).toBe(a!.casos[1]!.id);
    expect(resultado.preguntas[0]!.casos.map((c) => c.orden)).toEqual([1, 2]);

    const huerfanos = await pool.query(
      `SELECT (SELECT count(*)::int FROM preguntas WHERE id_pregunta = $1) AS preguntas,
              (SELECT count(*)::int FROM casos_prueba WHERE id_pregunta = $1) AS casos,
              (SELECT count(*)::int FROM casos_prueba WHERE id_caso = $2) AS caso_quitado`,
      [b!.id, a!.casos[0]!.id],
    );
    expect(huerfanos.rows[0]).toEqual({ preguntas: 0, casos: 0, caso_quitado: 0 });
  });

  it('reordena preguntas y casos existentes según el orden del arreglo sin chocar con las restricciones únicas', async () => {
    const { idAssessment, detalle } = await escenario();
    const [a, b] = detalle.preguntas;
    const reordenada = (p: typeof a): PreguntaEditable => ({
      id: p!.id,
      titulo: p!.titulo,
      descripcion: p!.descripcion,
      puntaje: p!.puntaje,
      lenguajes: [{ id: 1, plantillaCodigo: null }],
      casos: [...p!.casos].reverse().map((c) => ({ id: c.id, entrada: c.entrada, salidaEsperada: c.salidaEsperada, esOculto: c.esOculto })),
    });
    await assessments.actualizarCompleto(idAssessment, { ...cambios, preguntas: [reordenada(b), reordenada(a)] });
    const resultado = (await consultas.obtenerAssessment(idAssessment))!;
    expect(resultado.preguntas.map((p) => p.id)).toEqual([b!.id, a!.id]);
    expect(resultado.preguntas[0]!.casos.map((c) => c.id)).toEqual([b!.casos[1]!.id, b!.casos[0]!.id]);
    expect(resultado.preguntas[0]!.casos.map((c) => c.orden)).toEqual([1, 2]);
  });

  it('sin preguntas solo actualiza nombre, descripción y tiempo, sin tocar preguntas ni su cantidad', async () => {
    const { idAssessment, detalle } = await escenario();
    await assessments.actualizarCompleto(idAssessment, cambios);
    const resultado = (await consultas.obtenerAssessment(idAssessment))!;
    expect(resultado).toMatchObject({ ...cambios, cantidadPreguntas: 2 });
    expect(resultado.preguntas).toEqual(detalle.preguntas);
  });

  it('responde AssessmentNoEncontrado si no existe', async () => {
    await expect(assessments.actualizarCompleto(idInexistente, cambios)).rejects.toBeInstanceOf(AssessmentNoEncontrado);
  });

  it('rechaza una pregunta que pertenece a otro assessment y revierte todo (atomicidad)', async () => {
    const { idAssessment, detalle } = await escenario();
    const otro = await escenario();
    const ajena = otro.detalle.preguntas[0]!;
    const propia = detalle.preguntas[0]!;
    await expect(
      assessments.actualizarCompleto(idAssessment, {
        ...cambios,
        preguntas: [
          { ...preguntaBase('Cambio válido'), id: propia.id },
          { ...preguntaBase('Nueva'), },
          { ...preguntaBase('Ajena'), id: ajena.id },
        ],
      }),
    ).rejects.toBeInstanceOf(PreguntaNoEncontrada);
    expect((await consultas.obtenerAssessment(idAssessment))!).toEqual(detalle);
    expect((await consultas.obtenerAssessment(otro.idAssessment))!).toEqual(otro.detalle);
  });

  it('rechaza un caso que no pertenece a la pregunta (ni a una pregunta nueva) y revierte todo', async () => {
    const { idAssessment, detalle } = await escenario();
    const [a, b] = detalle.preguntas;
    await expect(
      assessments.actualizarCompleto(idAssessment, {
        ...cambios,
        preguntas: [{ ...preguntaBase('A'), id: a!.id, casos: [{ ...casosBase[0]!, id: b!.casos[0]!.id }, casosBase[1]!] }],
      }),
    ).rejects.toBeInstanceOf(CasoPruebaNoEncontrado);
    await expect(
      assessments.actualizarCompleto(idAssessment, {
        ...cambios,
        preguntas: [{ ...preguntaBase('Nueva'), casos: [{ ...casosBase[0]!, id: a!.casos[0]!.id }, casosBase[1]!] }],
      }),
    ).rejects.toBeInstanceOf(CasoPruebaNoEncontrado);
    expect((await consultas.obtenerAssessment(idAssessment))!).toEqual(detalle);
  });

  it('con una pregunta inválida al final de la lista no cambia nada (rollback del caso de uso completo)', async () => {
    const { idAssessment, detalle } = await escenario();
    const dependencies = { assessmentRepository: assessments, consultasRepository: consultas };
    await expect(
      editarAssessmentCompleto(
        {
          idAssessment,
          ...cambios,
          preguntas: [
            { ...preguntaBase('Primera'), id: detalle.preguntas[0]!.id },
            { ...preguntaBase('Segunda'), id: detalle.preguntas[1]!.id },
            { ...preguntaBase('Inválida'), casos: [casosBase[0]!] },
          ],
        },
        dependencies,
      ),
    ).rejects.toBeInstanceOf(PreguntaIncompleta);
    expect((await consultas.obtenerAssessment(idAssessment))!).toEqual(detalle);
  });

  it('un fallo a mitad de la escritura revierte las preguntas ya modificadas', async () => {
    const { idAssessment, detalle } = await escenario();
    await expect(
      assessments.actualizarCompleto(idAssessment, {
        ...cambios,
        preguntas: [
          { ...preguntaBase('Cambiada'), id: detalle.preguntas[0]!.id },
          { ...preguntaBase('Rompe'), lenguajes: [{ id: 99, plantillaCodigo: null }] },
        ],
      }),
    ).rejects.toThrow();
    expect((await consultas.obtenerAssessment(idAssessment))!).toEqual(detalle);
  });
});

describe('HU-R2-001 · Edición completa con envíos (PostgreSQL)', () => {
  it('permite cambiar solo nombre y descripción cuando el tiempo no cambia y se omiten las preguntas', async () => {
    const { idAssessment, detalle } = await escenario();
    await conEnvio(idAssessment, detalle.preguntas[0]!.id);
    await assessments.actualizarCompleto(idAssessment, { nombre: 'Solo nombre', descripcion: 'Solo descripción', tiempoLimiteMin: 30 });
    const resultado = (await consultas.obtenerAssessment(idAssessment))!;
    expect(resultado).toMatchObject({ nombre: 'Solo nombre', descripcion: 'Solo descripción', tiempoLimiteMin: 30, tieneEnvios: true });
    expect(resultado.preguntas).toEqual(detalle.preguntas);
  });

  it('responde ASSESSMENT_CON_ENVIOS y no modifica nada si cambia el tiempo', async () => {
    const { idAssessment, detalle } = await escenario();
    await conEnvio(idAssessment, detalle.preguntas[0]!.id);
    const antes = (await consultas.obtenerAssessment(idAssessment))!;
    await expect(assessments.actualizarCompleto(idAssessment, cambios)).rejects.toBeInstanceOf(AssessmentConEnvios);
    expect((await consultas.obtenerAssessment(idAssessment))!).toEqual(antes);
  });

  it('responde ASSESSMENT_CON_ENVIOS si se envían preguntas, aunque sean iguales, y no modifica nada', async () => {
    const { idAssessment, detalle } = await escenario();
    await conEnvio(idAssessment, detalle.preguntas[0]!.id);
    const antes = (await consultas.obtenerAssessment(idAssessment))!;
    const iguales: PreguntaEditable[] = antes.preguntas.map((p) => ({
      id: p.id,
      titulo: p.titulo,
      descripcion: p.descripcion,
      puntaje: p.puntaje,
      lenguajes: p.lenguajes.map((l) => ({ id: l.id, plantillaCodigo: l.plantillaCodigo })),
      casos: p.casos.map((c) => ({ id: c.id, entrada: c.entrada, salidaEsperada: c.salidaEsperada, esOculto: c.esOculto })),
    }));
    await expect(
      assessments.actualizarCompleto(idAssessment, { nombre: 'Otro', descripcion: 'Otra', tiempoLimiteMin: 30, preguntas: iguales }),
    ).rejects.toBeInstanceOf(AssessmentConEnvios);
    expect((await consultas.obtenerAssessment(idAssessment))!).toEqual(antes);
  });
});
