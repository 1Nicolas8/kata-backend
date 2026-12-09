import { EstadoEnvio, type IdEstadoEnvio, IdLenguaje } from '../dominio/catalogos.js';
import { calcularResultadoPregunta } from '../dominio/puntaje.js';
import { salidasCoinciden } from '../dominio/validacionSalida.js';
import type { CasoPrueba, EjecutorCodigo, ResultadoCaso } from './ejecutorCodigo.js';

export interface CasoPruebaSolicitud extends CasoPrueba {
  esOculto: boolean;
}

export interface SolicitudEnvio {
  codigo: string;
  lenguaje: IdLenguaje;
  casosPrueba: CasoPruebaSolicitud[];
  puntajePregunta: number;
}

export interface CasoVisibleResultado {
  entrada: string;
  salidaEsperada: string;
  salidaObtenida: string;
  exitoso: boolean;
  error?: string;
}

/** Resultado de cada caso en el mismo orden de `casosPrueba` (incluye los ocultos: solo para uso interno). */
export interface ResultadoCasoCalificado {
  exitoso: boolean;
  salidaObtenida: string;
  error?: string;
  tiempoMs: number;
}

export interface ResultadoEnvio {
  estadoEnvio: IdEstadoEnvio;
  porcentajeCasosExitosos: number;
  puntaje: number;
  preguntaCorrecta: boolean;
  mensajeError?: string;
  casosEjecutados: number;
  casosExitosos: number;
  casosFallidos: number;
  casosVisibles: CasoVisibleResultado[];
  casosOcultos: { total: number; exitosos: number };
  resultadosCasos: ResultadoCasoCalificado[];
}

function determinarEstado(resultados: ResultadoCaso[]): IdEstadoEnvio {
  if (resultados.some((r) => r.terminacion === 'memoriaExcedida')) {
    return EstadoEnvio.MemoriaExcedida;
  }
  if (resultados.some((r) => r.terminacion === 'tiempoExcedido')) {
    return EstadoEnvio.TiempoExcedido;
  }
  return EstadoEnvio.Calificado;
}

export async function calificarEnvio(
  solicitud: SolicitudEnvio,
  ejecutor: EjecutorCodigo,
): Promise<ResultadoEnvio> {
  const { casosPrueba } = solicitud;
  if (casosPrueba.length === 0) {
    throw new Error('La pregunta debe tener al menos un caso de prueba');
  }
  const resultado = await ejecutor.ejecutar({
    codigo: solicitud.codigo,
    lenguaje: solicitud.lenguaje,
    casos: casosPrueba.map(({ entrada, salidaEsperada }) => ({ entrada, salidaEsperada })),
  });
  if (resultado.tipo === 'errorCompilacion') {
    return {
      estadoEnvio: EstadoEnvio.ErrorCompilacion,
      porcentajeCasosExitosos: 0,
      puntaje: 0,
      preguntaCorrecta: false,
      mensajeError: resultado.mensaje,
      casosEjecutados: 0,
      casosExitosos: 0,
      casosFallidos: 0,
      casosVisibles: [],
      casosOcultos: { total: casosPrueba.filter((c) => c.esOculto).length, exitosos: 0 },
      resultadosCasos: [],
    };
  }

  const casosVisibles: CasoVisibleResultado[] = [];
  const resultadosCasos: ResultadoCasoCalificado[] = [];
  let totalOcultos = 0;
  let exitososOcultos = 0;
  let exitosos = 0;
  casosPrueba.forEach((caso, i) => {
    const obtenido = resultado.casos[i];
    const salidaObtenida = obtenido?.salidaObtenida ?? '';
    const exitoso =
      obtenido?.terminacion === 'normal' && salidasCoinciden(salidaObtenida, caso.salidaEsperada);
    if (exitoso) exitosos++;
    resultadosCasos.push({
      exitoso,
      salidaObtenida,
      ...(obtenido?.error === undefined ? {} : { error: obtenido.error }),
      tiempoMs: obtenido?.tiempoMs ?? 0,
    });
    if (caso.esOculto) {
      totalOcultos++;
      if (exitoso) exitososOcultos++;
    } else {
      casosVisibles.push({
        entrada: caso.entrada,
        salidaEsperada: caso.salidaEsperada,
        salidaObtenida,
        exitoso,
        ...(obtenido?.error === undefined ? {} : { error: obtenido.error }),
      });
    }
  });

  const total = casosPrueba.length;
  const { porcentajeCasosExitosos, puntaje, preguntaCorrecta } = calcularResultadoPregunta(
    exitosos,
    total,
    solicitud.puntajePregunta,
  );
  return {
    estadoEnvio: determinarEstado(resultado.casos),
    porcentajeCasosExitosos,
    puntaje,
    preguntaCorrecta,
    casosEjecutados: total,
    casosExitosos: exitosos,
    casosFallidos: total - exitosos,
    casosVisibles,
    casosOcultos: { total: totalOcultos, exitosos: exitososOcultos },
    resultadosCasos,
  };
}
