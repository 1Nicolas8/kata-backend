import { describe, expect, it } from 'vitest';
import { AssessmentInactivo } from '../../administration/domain/errors.js';
import { AsignacionNoEncontrada, AssessmentFinalizado, AssessmentNoIniciado, GrabacionNoAceptada } from '../domain/errors.js';
import { IdentificadorInvalido } from '../../administration/domain/errors.js';
import { iniciarAssessment, obtenerDetalleAssessment } from './detalleAssessment.js';
import type { AsignacionCandidato, PreguntaAsignada, PresentacionRepository } from './ports.js';

const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const otroCandidato = '11111111-1111-4111-8111-111111111111';
const inicio = new Date('2030-01-01T10:00:00.000Z');

const preguntas: PreguntaAsignada[] = [
  {
    id: 'p1', orden: 1, titulo: 'Suma', descripcion: 'Suma dos números', puntaje: 10, respondida: true, puntajeObtenido: 5, lenguajes: [{ id: 1, plantillaCodigo: 'class Main {}' }, { id: 2, plantillaCodigo: null }, { id: 3, plantillaCodigo: 'print()' }],
    casos: [
      { entrada: '1 2', salidaEsperada: '3', esOculto: false },
      { entrada: 'SECRETO-ENTRADA-1', salidaEsperada: 'SECRETO-ESPERADA-1', esOculto: true },
      { entrada: 'SECRETO-ENTRADA-2', salidaEsperada: 'SECRETO-ESPERADA-2', esOculto: true },
    ],
  },
  {
    id: 'p2', orden: 2, titulo: 'Resta', descripcion: 'Resta dos números', puntaje: 20, respondida: false, puntajeObtenido: 0, lenguajes: [{ id: 2, plantillaCodigo: null }, { id: 3, plantillaCodigo: null }],
    casos: [{ entrada: '5 2', salidaEsperada: '3', esOculto: false }],
  },
];

function entorno(inicial: { idEstado: number; fechaInicio: Date | null; grabacionAceptada?: boolean }, propietario = idCandidato, assessmentActivo = true) {
  const estado = { grabacionAceptada: false, ...inicial };
  const aceptaciones: Date[] = [];
  const llamadas: string[] = [];
  const presentacionRepository: PresentacionRepository = {
    listarAsignaciones: async () => [],
    buscarAsignacion: async (id, candidato) => {
      llamadas.push(`buscar:${id}:${candidato}`);
      if (id !== idAsignacion || candidato !== propietario) return null;
      const asignacion: AsignacionCandidato = {
        id, ...estado, nombre: 'Algoritmos', descripcion: 'Desc', tiempoLimiteMin: 30, cantidadPreguntas: 2, fechaFin: null, assessmentActivo,
      };
      return asignacion;
    },
    listarPreguntas: async () => preguntas,
    iniciar: async (_id, _c, ahora) => {
      llamadas.push('iniciar');
      if (estado.idEstado === 1) {
        estado.idEstado = 2;
        estado.fechaInicio = ahora;
        estado.grabacionAceptada = true;
        aceptaciones.push(ahora);
      }
    },
    guardarUrlGrabacion: async () => undefined,
    finalizar: async (_id, _c, fechaFin) => {
      llamadas.push(`finalizar:${fechaFin.toISOString()}`);
      estado.idEstado = 3;
    },
  };
  return { presentacionRepository, llamadas, estado, aceptaciones };
}
const en = (segundos: number) => () => new Date(inicio.getTime() + segundos * 1000);

describe('HU-R1-009 · Inicio del assessment', () => {
  it('registra la hora de inicio, pasa a En curso y muestra tiempo restante, preguntas y puntaje acumulado', async () => {
    const { presentacionRepository, llamadas } = entorno({ idEstado: 1, fechaInicio: null });
    const detalle = await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(0) });
    expect(llamadas).toContain('iniciar');
    expect(detalle).toMatchObject({
      id: idAsignacion, estado: 'En curso', fechaInicio: inicio.toISOString(), tiempoRestanteSegundos: 1800, puntajeAcumulado: 5,
    });
    expect(detalle.preguntas).toHaveLength(2);
  });

  it('iniciar de nuevo un assessment ya iniciado no reinicia la hora de inicio (RN-006)', async () => {
    const { presentacionRepository, estado } = entorno({ idEstado: 1, fechaInicio: null });
    await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(0) });
    const segundo = await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(600) });
    expect(estado.fechaInicio).toEqual(inicio);
    expect(segundo.fechaInicio).toBe(inicio.toISOString());
    expect(segundo.tiempoRestanteSegundos).toBe(1200);
  });

  it('rechaza un identificador que no es UUID', async () => {
    const { presentacionRepository } = entorno({ idEstado: 1, fechaInicio: null });
    await expect(
      iniciarAssessment({ idAsignacion: 'no-es-uuid', idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(0) }),
    ).rejects.toBeInstanceOf(IdentificadorInvalido);
  });
});

describe('Grabación de la sesión · aviso obligatorio al iniciar', () => {
  it.each([[false], [undefined]])('iniciar con aceptaGrabacion %s responde GrabacionNoAceptada y no inicia nada', async (aceptaGrabacion) => {
    const { presentacionRepository, llamadas, estado } = entorno({ idEstado: 1, fechaInicio: null });
    await expect(
      iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion }, { presentacionRepository, clock: en(0) }),
    ).rejects.toBeInstanceOf(GrabacionNoAceptada);
    expect(llamadas).not.toContain('iniciar');
    expect(estado.idEstado).toBe(1);
  });

  it('al iniciar registra la aceptación con la hora del reloj inyectado y el detalle lo indica', async () => {
    const { presentacionRepository, aceptaciones } = entorno({ idEstado: 1, fechaInicio: null });
    const detalle = await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(0) });
    expect(aceptaciones).toEqual([inicio]);
    expect(detalle.grabacionAceptada).toBe(true);
  });

  it('iniciar de nuevo no cambia la fecha de aceptación original', async () => {
    const { presentacionRepository, aceptaciones } = entorno({ idEstado: 1, fechaInicio: null });
    await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(0) });
    await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(600) });
    expect(aceptaciones).toEqual([inicio]);
  });

  it('el detalle por consulta indica si la grabación fue aceptada para poder reanudarla', async () => {
    const aceptada = entorno({ idEstado: 2, fechaInicio: inicio, grabacionAceptada: true });
    expect((await obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository: aceptada.presentacionRepository, clock: en(10) })).grabacionAceptada).toBe(true);
    const sinAceptar = entorno({ idEstado: 2, fechaInicio: inicio });
    expect((await obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository: sinAceptar.presentacionRepository, clock: en(10) })).grabacionAceptada).toBe(false);
  });
});

describe('HU-R1-009 · Reanudación del assessment', () => {
  it('calcula el tiempo restante desde la hora de inicio, sin reiniciar el temporizador', async () => {
    const { presentacionRepository, llamadas } = entorno({ idEstado: 2, fechaInicio: inicio });
    const detalle = await obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(900) });
    expect(detalle.tiempoRestanteSegundos).toBe(900);
    expect(detalle.fechaInicio).toBe(inicio.toISOString());
    expect(llamadas).not.toContain('iniciar');
  });

  it('a un segundo del final aún muestra 1 segundo', async () => {
    const { presentacionRepository } = entorno({ idEstado: 2, fechaInicio: inicio });
    const detalle = await obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(1799) });
    expect(detalle.tiempoRestanteSegundos).toBe(1);
    expect(detalle.estado).toBe('En curso');
  });

  it('iniciar un assessment En curso devuelve el detalle sin tocar la hora de inicio', async () => {
    const { presentacionRepository, estado } = entorno({ idEstado: 2, fechaInicio: inicio });
    const detalle = await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(300) });
    expect(estado.fechaInicio).toEqual(inicio);
    expect(detalle.tiempoRestanteSegundos).toBe(1500);
  });
});

describe('HU-R1-009 · Estado de las preguntas', () => {
  it('indica para cada pregunta Sin responder o Respondida y el puntaje obtenido', async () => {
    const { presentacionRepository } = entorno({ idEstado: 2, fechaInicio: inicio });
    const detalle = await obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(10) });
    expect(detalle.preguntas.map((p) => [p.id, p.estado, p.puntajeObtenido])).toEqual([
      ['p1', 'Respondida', 5],
      ['p2', 'Sin responder', 0],
    ]);
    expect(detalle.puntajeAcumulado).toBe(5);
  });
});

describe('HU-R1-006 · Caso de prueba oculto (vista del candidato)', () => {
  it('el detalle incluye solo los casos visibles y ninguna cadena de los ocultos', async () => {
    const { presentacionRepository } = entorno({ idEstado: 2, fechaInicio: inicio });
    const detalle = await obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(10) });
    expect(detalle.preguntas[0]!.casosVisibles).toEqual([{ entrada: '1 2', salidaEsperada: '3' }]);
    expect(JSON.stringify(detalle)).not.toContain('SECRETO');
    expect(JSON.stringify(detalle)).not.toMatch(/oculto/i);
  });
});

describe('HU-R1-009 · Lenguajes permitidos de cada pregunta (con plantilla de código, HU-R1-005)', () => {
  it('cada pregunta incluye sus lenguajes permitidos con id y nombre del catálogo', async () => {
    const { presentacionRepository } = entorno({ idEstado: 2, fechaInicio: inicio });
    const detalle = await obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(10) });
    expect(detalle.preguntas[0]!.lenguajes).toEqual([
      { id: 1, nombre: 'Java', plantillaCodigo: 'class Main {}' },
      { id: 2, nombre: 'JavaScript', plantillaCodigo: null },
      { id: 3, nombre: 'Python', plantillaCodigo: 'print()' },
    ]);
    expect(detalle.preguntas[1]!.lenguajes).toEqual([
      { id: 2, nombre: 'JavaScript', plantillaCodigo: null },
      { id: 3, nombre: 'Python', plantillaCodigo: null },
    ]);
  });

  it('iniciar devuelve el mismo detalle con los lenguajes y sigue sin exponer casos ocultos', async () => {
    const { presentacionRepository } = entorno({ idEstado: 1, fechaInicio: null });
    const detalle = await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(0) });
    expect(detalle.preguntas[1]!.lenguajes).toEqual([
      { id: 2, nombre: 'JavaScript', plantillaCodigo: null },
      { id: 3, nombre: 'Python', plantillaCodigo: null },
    ]);
    expect(JSON.stringify(detalle)).not.toContain('SECRETO');
  });
});

describe('HU-R1-009 · Assessment finalizado', () => {
  it('no permite resolverlo: ni iniciar ni ver el detalle', async () => {
    const { presentacionRepository } = entorno({ idEstado: 3, fechaInicio: inicio });
    const dependencies = { presentacionRepository, clock: en(10) };
    await expect(iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, dependencies)).rejects.toBeInstanceOf(AssessmentFinalizado);
    await expect(obtenerDetalleAssessment({ idAsignacion, idCandidato }, dependencies)).rejects.toBeInstanceOf(AssessmentFinalizado);
  });
});

describe('HU-R1-009 · Detalle de un assessment Pendiente', () => {
  it('no muestra el detalle hasta que se inicie', async () => {
    const { presentacionRepository } = entorno({ idEstado: 1, fechaInicio: null });
    await expect(
      obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(0) }),
    ).rejects.toBeInstanceOf(AssessmentNoIniciado);
  });
});

describe('HU-R1-010 · Tiempo agotado', () => {
  it('finaliza automáticamente al consultar con el tiempo vencido, con fecha fin igual al límite, y dirige a resultados', async () => {
    const { presentacionRepository, llamadas, estado } = entorno({ idEstado: 2, fechaInicio: inicio });
    await expect(
      obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(5000) }),
    ).rejects.toBeInstanceOf(AssessmentFinalizado);
    expect(llamadas).toContain(`finalizar:${en(1800)().toISOString()}`);
    expect(estado.idEstado).toBe(3);
  });

  it('también finaliza al intentar iniciar con el tiempo vencido', async () => {
    const { presentacionRepository, estado } = entorno({ idEstado: 2, fechaInicio: inicio });
    await expect(
      iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(1800) }),
    ).rejects.toBeInstanceOf(AssessmentFinalizado);
    expect(estado.idEstado).toBe(3);
  });
});

describe('HU-R1-009 · Solo assessments propios (detalle)', () => {
  it('una asignación de otro candidato se trata como inexistente y nunca se inicia', async () => {
    const { presentacionRepository, llamadas } = entorno({ idEstado: 1, fechaInicio: null }, otroCandidato);
    await expect(
      iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(0) }),
    ).rejects.toBeInstanceOf(AsignacionNoEncontrada);
    await expect(
      obtenerDetalleAssessment({ idAsignacion, idCandidato }, { presentacionRepository, clock: en(0) }),
    ).rejects.toBeInstanceOf(AsignacionNoEncontrada);
    expect(llamadas).not.toContain('iniciar');
  });
});

describe('HU-R2-002 · Inicio de un assessment desactivado', () => {
  it('no permite iniciar un assessment desactivado que no se había iniciado', async () => {
    const { presentacionRepository, llamadas } = entorno({ idEstado: 1, fechaInicio: null }, idCandidato, false);
    await expect(iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(0) })).rejects.toBeInstanceOf(
      AssessmentInactivo,
    );
    expect(llamadas).not.toContain('iniciar');
  });

  it('las asignaciones ya iniciadas siguen su curso aunque el assessment se desactive', async () => {
    const { presentacionRepository } = entorno({ idEstado: 2, fechaInicio: inicio }, idCandidato, false);
    const detalle = await iniciarAssessment({ idAsignacion, idCandidato, aceptaGrabacion: true }, { presentacionRepository, clock: en(300) });
    expect(detalle.estado).toBe('En curso');
  });
});
