import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../authentication/domain/errors.js';
import { IdentificadorInvalido } from '../../administration/domain/errors.js';
import type { CodeExecutor, EnvioEjecutable, ResultadoCaso, ResultadoEjecucion } from '../../grading/application/codeExecutor.js';
import { EstadoEnvio, Lenguaje } from '../../grading/domain/catalogs.js';
import {
  AsignacionNoEncontrada,
  AssessmentFinalizado,
  AssessmentNoIniciado,
  CodigoDemasiadoLargo,
  CodigoVacio,
  LenguajeNoPermitidoEnPregunta,
  PreguntaNoEncontradaEnAsignacion,
  PreguntaSinCasos,
  TiempoAgotado,
} from '../domain/errors.js';
import { ejecutarCodigo, MAXIMO_CARACTERES_CODIGO, type SolicitudCodigo } from './ejecutarCodigo.js';
import { enviarRespuesta } from './enviarRespuesta.js';
import type { EnvioARegistrar, PreguntaEjecutable, PreguntaAsignada, EnvioRepository, PresentacionRepository } from './ports.js';

const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const idPregunta = '9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d';
const inicio = new Date('2030-01-01T10:00:00.000Z');
const en = (segundos: number) => () => new Date(inicio.getTime() + segundos * 1000);

const pregunta: PreguntaEjecutable = {
  id: idPregunta,
  puntaje: 10,
  lenguajesPermitidos: [Lenguaje.JavaScript, Lenguaje.Python],
  casos: [
    { id: 'c1', entrada: '1 2', salidaEsperada: '3', esOculto: false },
    { id: 'c2', entrada: 'SECRETO-ENTRADA-1', salidaEsperada: 'SECRETO-ESPERADA-1', esOculto: true },
    { id: 'c3', entrada: 'SECRETO-ENTRADA-2', salidaEsperada: 'SECRETO-ESPERADA-2', esOculto: true },
  ],
};

const caso = (salidaObtenida: string, extra: Partial<ResultadoCaso> = {}): ResultadoCaso => ({
  salidaObtenida, tiempoMs: 4, terminacion: 'normal', ...extra,
});

function entorno(
  options: { idEstado?: number; segundos?: number; propietario?: string; pregunta?: PreguntaEjecutable | null; resultado?: ResultadoEjecucion } = {},
) {
  const { idEstado = 2, segundos = 600, propietario = idCandidato, resultado } = options;
  const preguntaDoble = options.pregunta === undefined ? pregunta : options.pregunta;
  const llamadas: EnvioEjecutable[] = [];
  const registrados: EnvioARegistrar[] = [];
  const finalizadas: string[] = [];
  const preguntasListadas: PreguntaAsignada[] = [
    { id: idPregunta, orden: 1, titulo: 't', descripcion: 'd', puntaje: 10, respondida: true, puntajeObtenido: 6.5, lenguajes: [{ id: 1, plantillaCodigo: null }], casos: [] },
    { id: 'otra', orden: 2, titulo: 't', descripcion: 'd', puntaje: 10, respondida: true, puntajeObtenido: 2, lenguajes: [{ id: 1, plantillaCodigo: null }], casos: [] },
  ];
  const presentacionRepository: PresentacionRepository = {
    listarAsignaciones: async () => [],
    buscarAsignacion: async (id, candidato) =>
      candidato === propietario
        ? { id, idEstado, fechaInicio: idEstado === 1 ? null : inicio, nombre: 'n', descripcion: 'd', tiempoLimiteMin: 30, cantidadPreguntas: 1, fechaFin: null, assessmentActivo: true, grabacionAceptada: false }
        : null,
    listarPreguntas: async () => preguntasListadas,
    iniciar: async () => undefined,
    guardarUrlGrabacion: async () => undefined,
    finalizar: async (id) => {
      finalizadas.push(id);
    },
  };
  const buscarPreguntaEjecutable = vi.fn(async (_a: string, _c: string, id: string) => (id === idPregunta ? preguntaDoble : null));
  const envioRepository: EnvioRepository = {
    buscarPreguntaEjecutable,
    registrarEnvio: async (envio) => {
      registrados.push(envio);
      return `envio-${registrados.length}`;
    },
  };
  const executor: CodeExecutor = {
    ejecutar: async (envio) => {
      llamadas.push(envio);
      return (
        resultado ?? { tipo: 'ejecutado', casos: envio.casos.map((c, i) => (i === 0 ? caso('3') : caso(c.salidaEsperada))) }
      );
    },
  };
  const dependencies = { presentacionRepository, envioRepository, executor, clock: en(segundos) };
  return { dependencies, llamadas, registrados, finalizadas, buscarPreguntaEjecutable };
}

const solicitud = (extra: Partial<SolicitudCodigo> = {}): SolicitudCodigo => ({
  idAsignacion, idCandidato, idPregunta, idLenguaje: Lenguaje.Python, codigo: 'print(3)', ...extra,
});

describe('HU-R1-011 · Ejecución exitosa', () => {
  it('ejecuta solo los casos visibles y muestra entrada, esperada, obtenida y si fue exitoso', async () => {
    const { dependencies, llamadas, registrados } = entorno();
    const r = await ejecutarCodigo(solicitud(), dependencies);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toEqual({ codigo: 'print(3)', lenguaje: Lenguaje.Python, casos: [{ entrada: '1 2', salidaEsperada: '3' }] });
    expect(r).toEqual({
      compilacionExitosa: true,
      estado: 'Calificado',
      casos: [{ entrada: '1 2', salidaEsperada: '3', salidaObtenida: '3', exitoso: true }],
      tiempoRestanteSegundos: 1200,
    });
    expect(JSON.stringify(r)).not.toContain('SECRETO');
    expect(registrados).toEqual([]);
  });
  it('un caso con salida distinta se informa como no exitoso', async () => {
    const { dependencies } = entorno({ resultado: { tipo: 'ejecutado', casos: [caso('4')] } });
    const r = await ejecutarCodigo(solicitud(), dependencies);
    expect(r.casos).toEqual([{ entrada: '1 2', salidaEsperada: '3', salidaObtenida: '4', exitoso: false }]);
  });
});

describe('HU-R1-011 · Error de compilación', () => {
  it('muestra Error de compilación con el mensaje', async () => {
    const { dependencies } = entorno({ resultado: { tipo: 'errorCompilacion', mensaje: 'línea 3: ; esperado' } });
    const r = await ejecutarCodigo(solicitud(), dependencies);
    expect(r).toEqual({ compilacionExitosa: false, estado: 'Error de compilación', mensajeError: 'línea 3: ; esperado', casos: [], tiempoRestanteSegundos: 1200 });
  });
});

describe('HU-R1-011 · Error en tiempo de ejecución', () => {
  it('muestra el error generado por la ejecución', async () => {
    const { dependencies } = entorno({
      resultado: { tipo: 'ejecutado', casos: [{ salidaObtenida: '', error: 'ZeroDivisionError', tiempoMs: 2, terminacion: 'errorEjecucion' }] },
    });
    const r = await ejecutarCodigo(solicitud(), dependencies);
    expect(r.compilacionExitosa).toBe(true);
    expect(r.casos).toEqual([{ entrada: '1 2', salidaEsperada: '3', salidaObtenida: '', exitoso: false, error: 'ZeroDivisionError' }]);
  });
});

describe('HU-R1-011 · Tiempo de ejecución excedido', () => {
  it('informa que se excedió el tiempo permitido', async () => {
    const { dependencies } = entorno({
      resultado: { tipo: 'ejecutado', casos: [{ salidaObtenida: '', tiempoMs: 5000, terminacion: 'tiempoExcedido' }] },
    });
    const r = await ejecutarCodigo(solicitud(), dependencies);
    expect(r.estado).toBe('Tiempo excedido');
    expect(r.casos[0]?.exitoso).toBe(false);
  });
});

describe('HU-R1-011 · Código vacío', () => {
  it.each(['', '   ', '\n\t  \n'])('impide la ejecución con el código %j', async (codigo) => {
    const { dependencies, llamadas } = entorno();
    await expect(ejecutarCodigo(solicitud({ codigo }), dependencies)).rejects.toBeInstanceOf(CodigoVacio);
    expect(llamadas).toEqual([]);
  });
  it('exige el código y el lenguaje', async () => {
    const { dependencies } = entorno();
    await expect(ejecutarCodigo(solicitud({ codigo: undefined }), dependencies)).rejects.toMatchObject({
      camposFaltantes: ['codigo'],
    });
    await expect(ejecutarCodigo(solicitud({ idLenguaje: undefined }), dependencies)).rejects.toBeInstanceOf(CamposObligatorios);
    await expect(ejecutarCodigo(solicitud({ idLenguaje: Number.NaN }), dependencies)).rejects.toMatchObject({
      camposFaltantes: ['idLenguaje'],
    });
  });
});

describe('HU-R1-011 · Selección de lenguaje', () => {
  it('rechaza un lenguaje no permitido para la pregunta sin ejecutar', async () => {
    const { dependencies, llamadas } = entorno();
    await expect(ejecutarCodigo(solicitud({ idLenguaje: Lenguaje.Java }), dependencies)).rejects.toBeInstanceOf(
      LenguajeNoPermitidoEnPregunta,
    );
    await expect(ejecutarCodigo(solicitud({ idLenguaje: 99 }), dependencies)).rejects.toBeInstanceOf(LenguajeNoPermitidoEnPregunta);
    expect(llamadas).toEqual([]);
  });
});

describe('HU-R1-011 · Límite de tamaño del código', () => {
  it('acepta exactamente el máximo de caracteres', async () => {
    const { dependencies, llamadas } = entorno();
    await ejecutarCodigo(solicitud({ codigo: 'a'.repeat(MAXIMO_CARACTERES_CODIGO) }), dependencies);
    expect(llamadas).toHaveLength(1);
  });
  it('rechaza un carácter más del máximo antes de ejecutar', async () => {
    const { dependencies, llamadas, buscarPreguntaEjecutable } = entorno();
    await expect(
      ejecutarCodigo(solicitud({ codigo: 'a'.repeat(MAXIMO_CARACTERES_CODIGO + 1) }), dependencies),
    ).rejects.toBeInstanceOf(CodigoDemasiadoLargo);
    expect(llamadas).toEqual([]);
    expect(buscarPreguntaEjecutable).not.toHaveBeenCalled();
  });
});

describe('HU-R1-011 · Propiedad, pertenencia y tiempo', () => {
  it('una asignación ajena se trata como inexistente', async () => {
    const { dependencies, llamadas } = entorno({ propietario: 'otro' });
    await expect(ejecutarCodigo(solicitud(), dependencies)).rejects.toBeInstanceOf(AsignacionNoEncontrada);
    expect(llamadas).toEqual([]);
  });
  it('una pregunta que no es del assessment se trata como inexistente', async () => {
    const { dependencies, llamadas } = entorno();
    await expect(
      ejecutarCodigo(solicitud({ idPregunta: '11111111-1111-4111-8111-111111111111' }), dependencies),
    ).rejects.toBeInstanceOf(PreguntaNoEncontradaEnAsignacion);
    expect(llamadas).toEqual([]);
  });
  it('rechaza identificadores que no son UUID', async () => {
    const { dependencies } = entorno();
    await expect(ejecutarCodigo(solicitud({ idPregunta: 'x' }), dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
    await expect(ejecutarCodigo(solicitud({ idAsignacion: 'x' }), dependencies)).rejects.toBeInstanceOf(IdentificadorInvalido);
  });
  it('con el tiempo agotado rechaza, finaliza el assessment y no ejecuta', async () => {
    const { dependencies, llamadas, finalizadas } = entorno({ segundos: 1800 });
    await expect(ejecutarCodigo(solicitud(), dependencies)).rejects.toBeInstanceOf(TiempoAgotado);
    expect(finalizadas).toEqual([idAsignacion]);
    expect(llamadas).toEqual([]);
  });
  it('con el assessment no iniciado o finalizado rechaza sin ejecutar', async () => {
    const pendiente = entorno({ idEstado: 1 });
    await expect(ejecutarCodigo(solicitud(), pendiente.dependencies)).rejects.toBeInstanceOf(AssessmentNoIniciado);
    const finalizado = entorno({ idEstado: 3 });
    await expect(ejecutarCodigo(solicitud(), finalizado.dependencies)).rejects.toBeInstanceOf(AssessmentFinalizado);
    expect(pendiente.llamadas.concat(finalizado.llamadas)).toEqual([]);
  });
});

describe('HU-R1-012 · Envío y calificación', () => {
  it('ejecuta los casos visibles y ocultos, registra el envío y actualiza el puntaje acumulado', async () => {
    const { dependencies, llamadas, registrados } = entorno({
      resultado: { tipo: 'ejecutado', casos: [caso('3'), caso('SECRETO-ESPERADA-1'), caso('mal', { error: 'fallo', terminacion: 'errorEjecucion' })] },
    });
    const r = await enviarRespuesta(solicitud(), dependencies);
    expect(llamadas[0]?.casos).toHaveLength(3);
    expect(registrados).toHaveLength(1);
    expect(registrados[0]).toEqual({
      idAsignacion,
      idPregunta,
      idLenguaje: Lenguaje.Python,
      idEstado: EstadoEnvio.Calificado,
      codigoFuente: 'print(3)',
      salidaCompilacion: null,
      casosExitosos: 2,
      casosTotales: 3,
      puntajeObtenido: (10 * 2) / 3,
      resultados: [
        { idCaso: 'c1', exitoso: true, salidaObtenida: '3', error: null, tiempoMs: 4 },
        { idCaso: 'c2', exitoso: true, salidaObtenida: 'SECRETO-ESPERADA-1', error: null, tiempoMs: 4 },
        { idCaso: 'c3', exitoso: false, salidaObtenida: 'mal', error: 'fallo', tiempoMs: 4 },
      ],
    });
    expect(r).toMatchObject({
      idEnvio: 'envio-1',
      estado: 'Calificado',
      porcentajeCasosExitosos: (2 / 3) * 100,
      puntaje: (10 * 2) / 3,
      preguntaCorrecta: false,
      casosEjecutados: 3,
      casosExitosos: 2,
      casosFallidos: 1,
      puntajeAcumulado: 8.5,
    });
  });
});

describe('HU-R1-012 · Resultado de casos ocultos', () => {
  it('informa cuántos ocultos fueron exitosos sin mostrar su entrada ni su salida', async () => {
    const { dependencies } = entorno({
      resultado: { tipo: 'ejecutado', casos: [caso('3'), caso('SECRETO-ESPERADA-1'), caso('mal')] },
    });
    const r = await enviarRespuesta(solicitud(), dependencies);
    expect(r.casosOcultos).toEqual({ total: 2, exitosos: 1 });
    expect(r.casosVisibles).toEqual([{ entrada: '1 2', salidaEsperada: '3', salidaObtenida: '3', exitoso: true }]);
    expect(JSON.stringify(r)).not.toContain('SECRETO');
  });
});

describe('HU-R1-012 · Reenvío de respuesta', () => {
  it('registra cada envío como un registro nuevo (RN-003, RN-011)', async () => {
    const { dependencies, registrados } = entorno();
    const primero = await enviarRespuesta(solicitud({ codigo: 'print(1)' }), dependencies);
    const segundo = await enviarRespuesta(solicitud({ codigo: 'print(2)' }), dependencies);
    expect(registrados.map((e) => e.codigoFuente)).toEqual(['print(1)', 'print(2)']);
    expect(primero.idEnvio).not.toBe(segundo.idEnvio);
  });
});

describe('HU-R1-012 · Envío con error de compilación', () => {
  it('registra el envío con 0% de casos exitosos y muestra el error de compilación', async () => {
    const { dependencies, registrados } = entorno({ resultado: { tipo: 'errorCompilacion', mensaje: 'línea 1: error' } });
    const r = await enviarRespuesta(solicitud(), dependencies);
    expect(registrados).toEqual([
      {
        idAsignacion, idPregunta, idLenguaje: Lenguaje.Python, idEstado: EstadoEnvio.ErrorCompilacion, codigoFuente: 'print(3)',
        salidaCompilacion: 'línea 1: error', casosExitosos: 0, casosTotales: 3, puntajeObtenido: 0, resultados: [],
      },
    ]);
    expect(r).toMatchObject({ estado: 'Error de compilación', mensajeError: 'línea 1: error', porcentajeCasosExitosos: 0, puntaje: 0 });
  });
});

describe('HU-R1-012 · Estado del envío por límites', () => {
  it('registra el estado Tiempo excedido cuando un caso excede el tiempo', async () => {
    const { dependencies, registrados } = entorno({
      resultado: { tipo: 'ejecutado', casos: [caso('3'), { salidaObtenida: '', tiempoMs: 5000, terminacion: 'tiempoExcedido' }, caso('x')] },
    });
    const r = await enviarRespuesta(solicitud(), dependencies);
    expect(registrados[0]?.idEstado).toBe(EstadoEnvio.TiempoExcedido);
    expect(r.estado).toBe('Tiempo excedido');
  });
});

describe('HU-R1-012 · Validaciones previas al envío', () => {
  it('no ejecuta ni registra con código vacío, lenguaje no permitido, pregunta ajena o tiempo agotado', async () => {
    const base = entorno();
    await expect(enviarRespuesta(solicitud({ codigo: ' ' }), base.dependencies)).rejects.toBeInstanceOf(CodigoVacio);
    await expect(enviarRespuesta(solicitud({ idLenguaje: Lenguaje.Java }), base.dependencies)).rejects.toBeInstanceOf(
      LenguajeNoPermitidoEnPregunta,
    );
    await expect(
      enviarRespuesta(solicitud({ codigo: 'a'.repeat(MAXIMO_CARACTERES_CODIGO + 1) }), base.dependencies),
    ).rejects.toBeInstanceOf(CodigoDemasiadoLargo);
    await expect(
      enviarRespuesta(solicitud({ idPregunta: '11111111-1111-4111-8111-111111111111' }), base.dependencies),
    ).rejects.toBeInstanceOf(PreguntaNoEncontradaEnAsignacion);
    const vencido = entorno({ segundos: 1800 });
    await expect(enviarRespuesta(solicitud(), vencido.dependencies)).rejects.toBeInstanceOf(TiempoAgotado);
    expect(base.llamadas.concat(vencido.llamadas)).toEqual([]);
    expect(base.registrados.concat(vencido.registrados)).toEqual([]);
  });
});

describe('Pregunta sin casos de prueba', () => {
  const sinCasos: PreguntaEjecutable = { ...pregunta, casos: [] };
  const soloOcultos: PreguntaEjecutable = { ...pregunta, casos: [pregunta.casos[1]!] };

  it('ejecutar una pregunta sin casos lanza PreguntaSinCasos sin invocar al ejecutor', async () => {
    const { dependencies, llamadas } = entorno({ pregunta: sinCasos });
    await expect(ejecutarCodigo(solicitud(), dependencies)).rejects.toBeInstanceOf(PreguntaSinCasos);
    expect(llamadas).toEqual([]);
  });
  it('ejecutar una pregunta sin casos visibles lanza PreguntaSinCasos sin invocar al ejecutor', async () => {
    const { dependencies, llamadas } = entorno({ pregunta: soloOcultos });
    await expect(ejecutarCodigo(solicitud(), dependencies)).rejects.toBeInstanceOf(PreguntaSinCasos);
    expect(llamadas).toEqual([]);
  });
  it('enviar una pregunta sin casos lanza PreguntaSinCasos sin ejecutar ni registrar', async () => {
    const { dependencies, llamadas, registrados } = entorno({ pregunta: sinCasos });
    await expect(enviarRespuesta(solicitud(), dependencies)).rejects.toBeInstanceOf(PreguntaSinCasos);
    expect(llamadas).toEqual([]);
    expect(registrados).toEqual([]);
  });
  it('enviar una pregunta con solo casos ocultos sí se califica', async () => {
    const { dependencies, registrados } = entorno({ pregunta: soloOcultos });
    await enviarRespuesta(solicitud(), dependencies);
    expect(registrados).toHaveLength(1);
  });
});

describe('HU-R1-010 · Tiempo restante en las respuestas de ejecutar y enviar', () => {
  it('ejecutar informa el tiempo restante en segundos calculado con el reloj', async () => {
    const { dependencies } = entorno({ segundos: 600 });
    const r = await ejecutarCodigo(solicitud(), dependencies);
    expect(r.tiempoRestanteSegundos).toBe(1200);
  });

  it('enviar informa el tiempo restante en segundos calculado con el reloj', async () => {
    const { dependencies } = entorno({ segundos: 600 });
    const r = await enviarRespuesta(solicitud(), dependencies);
    expect(r.tiempoRestanteSegundos).toBe(1200);
  });

  it('a un segundo del final informa 1 y sigue aceptando la acción', async () => {
    const { dependencies } = entorno({ segundos: 1799 });
    expect((await ejecutarCodigo(solicitud(), dependencies)).tiempoRestanteSegundos).toBe(1);
    expect((await enviarRespuesta(solicitud(), dependencies)).tiempoRestanteSegundos).toBe(1);
  });

  it('se calcula al terminar la ejecución: descuenta lo que tardó el sandbox y nunca es negativo', async () => {
    const base = entorno({ segundos: 1790 });
    let segundos = 1790;
    const executor: CodeExecutor = {
      ejecutar: async (envio) => {
        segundos = 1900;
        return base.dependencies.executor.ejecutar(envio);
      },
    };
    const dependencies = { ...base.dependencies, executor, clock: () => en(segundos)() };
    expect((await ejecutarCodigo(solicitud(), dependencies)).tiempoRestanteSegundos).toBe(0);
    segundos = 1790;
    expect((await enviarRespuesta(solicitud(), dependencies)).tiempoRestanteSegundos).toBe(0);
  });

  it('no agrega nada más: las demás propiedades de la respuesta siguen igual y no expone casos ocultos', async () => {
    const { dependencies } = entorno();
    const ejecutada = await ejecutarCodigo(solicitud(), dependencies);
    const enviada = await enviarRespuesta(solicitud(), dependencies);
    expect(Object.keys(ejecutada).sort()).toEqual(['casos', 'compilacionExitosa', 'estado', 'tiempoRestanteSegundos']);
    expect(Object.keys(enviada).sort()).toEqual([
      'casosEjecutados', 'casosExitosos', 'casosFallidos', 'casosOcultos', 'casosVisibles', 'estado', 'idEnvio',
      'porcentajeCasosExitosos', 'preguntaCorrecta', 'puntaje', 'puntajeAcumulado', 'tiempoRestanteSegundos',
    ]);
    expect(JSON.stringify([ejecutada, enviada])).not.toContain('SECRETO');
  });

  it('con error de compilación también informa el tiempo restante', async () => {
    const { dependencies } = entorno({ resultado: { tipo: 'errorCompilacion', mensaje: 'x' } as ResultadoEjecucion });
    expect((await ejecutarCodigo(solicitud(), dependencies)).tiempoRestanteSegundos).toBe(1200);
  });
});
