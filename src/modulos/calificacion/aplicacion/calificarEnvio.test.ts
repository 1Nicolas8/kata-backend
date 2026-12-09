import { describe, expect, it } from 'vitest';
import { EstadoEnvio, Lenguaje } from '../dominio/catalogos.js';
import { calificarEnvio } from './calificarEnvio.js';
import type { EjecutorCodigo, EnvioEjecutable, ResultadoCaso } from './ejecutorCodigo.js';

describe('HU-R1-012 · Envío con error de compilación', () => {
  const ejecutorConErrorDeCompilacion: EjecutorCodigo = {
    ejecutar: async () => ({ tipo: 'errorCompilacion', mensaje: 'error: ; esperado' }),
  };

  const solicitud = {
    codigo: 'int main( {',
    lenguaje: Lenguaje.Java,
    casosPrueba: [
      { entrada: '1', salidaEsperada: '1', esOculto: false },
      { entrada: '2', salidaEsperada: '2', esOculto: false },
    ],
    puntajePregunta: 10,
  };

  it('registra el envío con 0% de casos exitosos y estado Error de compilación', async () => {
    const resultado = await calificarEnvio(solicitud, ejecutorConErrorDeCompilacion);
    expect(resultado.estadoEnvio).toBe(EstadoEnvio.ErrorCompilacion);
    expect(resultado.porcentajeCasosExitosos).toBe(0);
    expect(resultado.puntaje).toBe(0);
  });

  it('conserva el mensaje del error de compilación para mostrarlo al candidato', async () => {
    const resultado = await calificarEnvio(solicitud, ejecutorConErrorDeCompilacion);
    expect(resultado.mensajeError).toBe('error: ; esperado');
  });
});

type Terminacion = 'normal' | 'errorEjecucion' | 'tiempoExcedido' | 'memoriaExcedida';

function resultadoCaso(salidaObtenida: string, terminacion: Terminacion = 'normal'): ResultadoCaso {
  return { salidaObtenida, tiempoMs: 1, terminacion };
}

function ejecutorConCasos(casos: ResultadoCaso[]) {
  const llamadas: EnvioEjecutable[] = [];
  const ejecutor: EjecutorCodigo = {
    ejecutar: async (envio) => {
      llamadas.push(envio);
      return { tipo: 'ejecutado', casos };
    },
  };
  return { ejecutor, llamadas };
}

function solicitudCon(casos: { entrada: string; salidaEsperada: string; esOculto?: boolean }[]) {
  return {
    codigo: 'print(1)',
    lenguaje: Lenguaje.Python,
    casosPrueba: casos.map((c) => ({ esOculto: false, ...c })),
    puntajePregunta: 10,
  };
}

const cincoVisibles = [1, 2, 3, 4, 5].map((n) => ({
  entrada: `e${n}`,
  salidaEsperada: `s${n}`,
}));

describe('HU-R1-012 · Envío y calificación', () => {
  it('con 5 casos y 4 exitosos da 80%, 4 exitosos, 1 fallido, puntaje proporcional y estado Calificado', async () => {
    const { ejecutor } = ejecutorConCasos([
      resultadoCaso('s1'),
      resultadoCaso('s2'),
      resultadoCaso('s3'),
      resultadoCaso('s4'),
      resultadoCaso('otra'),
    ]);
    const r = await calificarEnvio(solicitudCon(cincoVisibles), ejecutor);
    expect(r.porcentajeCasosExitosos).toBe(80);
    expect(r.casosEjecutados).toBe(5);
    expect(r.casosExitosos).toBe(4);
    expect(r.casosFallidos).toBe(1);
    expect(r.puntaje).toBe(8);
    expect(r.estadoEnvio).toBe(EstadoEnvio.Calificado);
    expect(r.preguntaCorrecta).toBe(false);
  });

  it('con todos los casos exitosos da 100% y la pregunta es correcta', async () => {
    const { ejecutor } = ejecutorConCasos(cincoVisibles.map((c) => resultadoCaso(c.salidaEsperada)));
    const r = await calificarEnvio(solicitudCon(cincoVisibles), ejecutor);
    expect(r.porcentajeCasosExitosos).toBe(100);
    expect(r.puntaje).toBe(10);
    expect(r.preguntaCorrecta).toBe(true);
  });

  it('la comparación ignora los espacios en blanco al inicio y al final', async () => {
    const { ejecutor } = ejecutorConCasos([resultadoCaso('  s1\n')]);
    const r = await calificarEnvio(solicitudCon([{ entrada: 'e1', salidaEsperada: 's1' }]), ejecutor);
    expect(r.casosExitosos).toBe(1);
    expect(r.casosVisibles[0]?.exitoso).toBe(true);
  });

  it('un caso con error de ejecución cuenta como fallido', async () => {
    const { ejecutor } = ejecutorConCasos([resultadoCaso('s1', 'errorEjecucion')]);
    const r = await calificarEnvio(solicitudCon([{ entrada: 'e1', salidaEsperada: 's1' }]), ejecutor);
    expect(r.casosExitosos).toBe(0);
    expect(r.casosFallidos).toBe(1);
    expect(r.casosVisibles[0]?.exitoso).toBe(false);
  });

  it('invoca al puerto una sola vez con todos los casos, sin la marca de oculto', async () => {
    const casos = [
      { entrada: 'e1', salidaEsperada: 's1' },
      { entrada: 'e2', salidaEsperada: 's2', esOculto: true },
    ];
    const { ejecutor, llamadas } = ejecutorConCasos([resultadoCaso('s1'), resultadoCaso('s2')]);
    await calificarEnvio(solicitudCon(casos), ejecutor);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]?.casos).toEqual([
      { entrada: 'e1', salidaEsperada: 's1' },
      { entrada: 'e2', salidaEsperada: 's2' },
    ]);
  });

  it('informa la entrada, la salida esperada y la obtenida de cada caso visible', async () => {
    const { ejecutor } = ejecutorConCasos([resultadoCaso('x')]);
    const r = await calificarEnvio(solicitudCon([{ entrada: 'e1', salidaEsperada: 's1' }]), ejecutor);
    expect(r.casosVisibles).toEqual([
      { entrada: 'e1', salidaEsperada: 's1', salidaObtenida: 'x', exitoso: false },
    ]);
  });
});

describe('HU-R1-012 · Resultado de casos ocultos', () => {
  const casos = [
    { entrada: 'visible-in', salidaEsperada: 'visible-out' },
    { entrada: 'SECRETO-ENTRADA-1', salidaEsperada: 'SECRETO-ESPERADA-1', esOculto: true },
    { entrada: 'SECRETO-ENTRADA-2', salidaEsperada: 'SECRETO-ESPERADA-2', esOculto: true },
    { entrada: 'SECRETO-ENTRADA-3', salidaEsperada: 'SECRETO-ESPERADA-3', esOculto: true },
  ];
  const obtenidas = [
    resultadoCaso('visible-out'),
    resultadoCaso('SECRETO-ESPERADA-1'),
    resultadoCaso('SECRETO-OBTENIDA-2'),
    resultadoCaso('SECRETO-ESPERADA-3'),
  ];

  it('informa cuántos casos ocultos fueron exitosos', async () => {
    const { ejecutor } = ejecutorConCasos(obtenidas);
    const r = await calificarEnvio(solicitudCon(casos), ejecutor);
    expect(r.casosOcultos).toEqual({ total: 3, exitosos: 2 });
    expect(r.casosEjecutados).toBe(4);
    expect(r.casosExitosos).toBe(3);
    expect(r.casosFallidos).toBe(1);
    expect(r.porcentajeCasosExitosos).toBe(75);
  });

  it('no muestra entrada ni salidas de los casos ocultos', async () => {
    const { ejecutor } = ejecutorConCasos(obtenidas);
    const r = await calificarEnvio(solicitudCon(casos), ejecutor);
    expect(r.casosVisibles).toHaveLength(1);
    // `resultadosCasos` es el registro interno para persistir; todo lo demás es lo que puede ver el candidato.
    const { resultadosCasos: _interno, ...paraElCandidato } = r;
    expect(JSON.stringify(paraElCandidato)).not.toContain('SECRETO');
  });
});

describe('Estado del envío · Terminación de los casos', () => {
  const casos = [
    { entrada: 'e1', salidaEsperada: 's1' },
    { entrada: 'e2', salidaEsperada: 's2' },
  ];

  it('un caso con tiempo excedido da estado Tiempo excedido', async () => {
    const { ejecutor } = ejecutorConCasos([resultadoCaso('s1'), resultadoCaso('', 'tiempoExcedido')]);
    const r = await calificarEnvio(solicitudCon(casos), ejecutor);
    expect(r.estadoEnvio).toBe(EstadoEnvio.TiempoExcedido);
    expect(r.casosExitosos).toBe(1);
    expect(r.puntaje).toBe(5);
  });

  it('un caso con memoria excedida da estado Memoria excedida', async () => {
    const { ejecutor } = ejecutorConCasos([resultadoCaso('s1'), resultadoCaso('', 'memoriaExcedida')]);
    const r = await calificarEnvio(solicitudCon(casos), ejecutor);
    expect(r.estadoEnvio).toBe(EstadoEnvio.MemoriaExcedida);
  });

  it('si hay ambos, prevalece Memoria excedida', async () => {
    const { ejecutor } = ejecutorConCasos([
      resultadoCaso('', 'tiempoExcedido'),
      resultadoCaso('', 'memoriaExcedida'),
    ]);
    const r = await calificarEnvio(solicitudCon(casos), ejecutor);
    expect(r.estadoEnvio).toBe(EstadoEnvio.MemoriaExcedida);
  });
});

describe('RN-002 · Pregunta sin casos de prueba', () => {
  it('rechaza con el mensaje de la regla y no llama al puerto', async () => {
    const { ejecutor, llamadas } = ejecutorConCasos([]);
    await expect(calificarEnvio(solicitudCon([]), ejecutor)).rejects.toThrow(
      'La pregunta debe tener al menos un caso de prueba',
    );
    expect(llamadas).toHaveLength(0);
  });
});

describe('HU-R1-012 · Envío con error de compilación · Campos de detalle', () => {
  it('trae los contadores en 0, sin casos visibles y con el total de ocultos', async () => {
    const ejecutor: EjecutorCodigo = {
      ejecutar: async () => ({ tipo: 'errorCompilacion', mensaje: 'x' }),
    };
    const casos = [
      { entrada: 'a', salidaEsperada: 'b' },
      { entrada: 'c', salidaEsperada: 'd', esOculto: true },
    ];
    const r = await calificarEnvio(solicitudCon(casos), ejecutor);
    expect(r.casosEjecutados).toBe(0);
    expect(r.casosExitosos).toBe(0);
    expect(r.casosFallidos).toBe(0);
    expect(r.casosVisibles).toEqual([]);
    expect(r.casosOcultos).toEqual({ total: 1, exitosos: 0 });
    expect(r.preguntaCorrecta).toBe(false);
  });
});

describe('HU-R1-011 · Error en tiempo de ejecución', () => {
  it('conserva el error generado por la ejecución en el caso visible', async () => {
    const { ejecutor } = ejecutorConCasos([{ salidaObtenida: '', error: 'ZeroDivisionError', tiempoMs: 3, terminacion: 'errorEjecucion' }]);
    const r = await calificarEnvio(solicitudCon([{ entrada: 'e1', salidaEsperada: 's1' }]), ejecutor);
    expect(r.casosVisibles).toEqual([
      { entrada: 'e1', salidaEsperada: 's1', salidaObtenida: '', exitoso: false, error: 'ZeroDivisionError' },
    ]);
  });
});

describe('HU-R1-012 · Resultado por caso para el registro del envío', () => {
  it('devuelve el resultado de cada caso, ocultos incluidos, en el orden de la solicitud', async () => {
    const { ejecutor } = ejecutorConCasos([
      resultadoCaso('s1'),
      { salidaObtenida: 'mal', error: 'fallo', tiempoMs: 7, terminacion: 'errorEjecucion' },
    ]);
    const r = await calificarEnvio(
      solicitudCon([
        { entrada: 'e1', salidaEsperada: 's1' },
        { entrada: 'e2', salidaEsperada: 's2', esOculto: true },
      ]),
      ejecutor,
    );
    expect(r.resultadosCasos).toEqual([
      { exitoso: true, salidaObtenida: 's1', tiempoMs: 1 },
      { exitoso: false, salidaObtenida: 'mal', error: 'fallo', tiempoMs: 7 },
    ]);
  });
});
