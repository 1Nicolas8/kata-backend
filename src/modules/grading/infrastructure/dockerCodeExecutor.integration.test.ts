import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { Lenguaje } from '../domain/catalogs.js';
import type { ResultadoCaso, ResultadoEjecucion } from '../application/codeExecutor.js';
import { DockerCodeExecutor, RUTA_DOCKER_POR_DEFECTO, type DockerCodeExecutorOptions } from './dockerCodeExecutor.js';

const rutaDocker = process.env.RUTA_DOCKER ?? RUTA_DOCKER_POR_DEFECTO;

const testOptions: DockerCodeExecutorOptions = {
  rutaDocker,
  tiempoMaximoPorCasoMs: 1000,
  limitesPorLenguaje: {
    [Lenguaje.Java]: { memoriaMb: 512, procesos: 128 },
    [Lenguaje.JavaScript]: { memoriaMb: 256, procesos: 64 },
    [Lenguaje.Python]: { memoriaMb: 256, procesos: 64 },
  },
};

function crearEjecutor(): DockerCodeExecutor {
  return new DockerCodeExecutor(testOptions);
}

function casosDe(resultado: ResultadoEjecucion): ResultadoCaso[] {
  if (resultado.tipo !== 'ejecutado') {
    throw new Error(`Se esperaba tipo ejecutado y se obtuvo ${resultado.tipo}`);
  }
  return resultado.casos;
}

function contenedoresSandbox(): string[] {
  const salida = execFileSync(
    rutaDocker,
    ['ps', '-a', '--filter', 'name=kata-sandbox-', '--format', '{{.Names}}'],
    { encoding: 'utf-8' },
  );
  return salida.split('\n').filter((linea) => linea.trim() !== '');
}

describe('HU-R1-011 · Ejecución exitosa', () => {
  it('devuelve las salidas obtenidas de cada caso con terminación normal', async () => {
    const resultado = await crearEjecutor().ejecutar({
      codigo: 'a, b = map(int, input().split())\nprint(a + b)\n',
      lenguaje: Lenguaje.Python,
      casos: [
        { entrada: '1 2\n', salidaEsperada: '3' },
        { entrada: '10 20\n', salidaEsperada: '30' },
      ],
    });
    const casos = casosDe(resultado);
    expect(casos.map((caso) => caso.salidaObtenida.trim())).toEqual(['3', '30']);
    expect(casos.map((caso) => caso.terminacion)).toEqual(['normal', 'normal']);
  }, 30_000);
});

describe('HU-R1-011 · Error de compilación', () => {
  it('devuelve errorCompilacion con el archivo y la línea del error', async () => {
    const codigo = [
      'public class Main {',
      '  public static void main(String[] args) {',
      '    int a = 1;',
      '    int b = 2;',
      '    int c = a + b',
      '    System.out.println(c);',
      '  }',
      '}',
      '',
    ].join('\n');
    const resultado = await crearEjecutor().ejecutar({
      codigo,
      lenguaje: Lenguaje.Java,
      casos: [{ entrada: '', salidaEsperada: '3' }],
    });
    expect(resultado.tipo).toBe('errorCompilacion');
    if (resultado.tipo === 'errorCompilacion') {
      expect(resultado.mensaje).toContain('Main.java:5');
    }
  }, 60_000);
});

describe('HU-R1-011 · Error en tiempo de ejecución', () => {
  it('termina el caso con errorEjecucion y conserva el error', async () => {
    const resultado = await crearEjecutor().ejecutar({
      codigo: 'print(1 / 0)\n',
      lenguaje: Lenguaje.Python,
      casos: [{ entrada: '', salidaEsperada: '' }],
    });
    const [caso] = casosDe(resultado);
    expect(caso?.terminacion).toBe('errorEjecucion');
    expect(caso?.error).toContain('ZeroDivisionError');
  }, 30_000);
});

describe('HU-R1-011 · Tiempo de ejecución excedido', () => {
  it('termina el caso con tiempoExcedido sin esperar más de unos pocos segundos', async () => {
    const inicio = Date.now();
    const resultado = await crearEjecutor().ejecutar({
      codigo: 'while (true) {}\n',
      lenguaje: Lenguaje.JavaScript,
      casos: [{ entrada: '', salidaEsperada: '' }],
    });
    const duracionMs = Date.now() - inicio;
    const [caso] = casosDe(resultado);
    expect(caso?.terminacion).toBe('tiempoExcedido');
    expect(duracionMs).toBeLessThan(8000);
  }, 30_000);
});

describe('HU-R1-013 · Aislamiento de la ejecución', () => {
  it('impide abrir una conexión de red desde el código del candidato', async () => {
    const resultado = await crearEjecutor().ejecutar({
      codigo: [
        'import socket',
        "socket.create_connection(('1.1.1.1', 53), timeout=3)",
        "print('conectado')",
        '',
      ].join('\n'),
      lenguaje: Lenguaje.Python,
      casos: [{ entrada: '', salidaEsperada: '' }],
    });
    const [caso] = casosDe(resultado);
    expect(caso?.terminacion).toBe('errorEjecucion');
    expect(caso?.salidaObtenida).not.toContain('conectado');
  }, 30_000);

  it('impide escribir un archivo en la raíz del sistema de archivos', async () => {
    const resultado = await crearEjecutor().ejecutar({
      codigo: ["open('/archivo.txt', 'w').write('x')", "print('escrito')", ''].join('\n'),
      lenguaje: Lenguaje.Python,
      casos: [{ entrada: '', salidaEsperada: '' }],
    });
    const [caso] = casosDe(resultado);
    expect(caso?.terminacion).toBe('errorEjecucion');
    expect(caso?.salidaObtenida).not.toContain('escrito');
  }, 30_000);
});

describe('HU-R1-013 · Consumo de recursos excedido', () => {
  it('termina el caso con memoriaExcedida al reservar más memoria que el límite', async () => {
    const resultado = await crearEjecutor().ejecutar({
      codigo: ['datos = bytearray(600 * 1024 * 1024)', 'print(len(datos))', ''].join('\n'),
      lenguaje: Lenguaje.Python,
      casos: [{ entrada: '', salidaEsperada: '' }],
    });
    const [caso] = casosDe(resultado);
    expect(caso?.terminacion).toBe('memoriaExcedida');
  }, 30_000);
});

describe('ADR-003 · Contenedor efímero', () => {
  it('no deja ningún contenedor kata-sandbox-* después de ejecutar un envío', async () => {
    await crearEjecutor().ejecutar({
      codigo: "print('hola')\n",
      lenguaje: Lenguaje.Python,
      casos: [{ entrada: '', salidaEsperada: 'hola' }],
    });
    expect(contenedoresSandbox()).toEqual([]);
  }, 30_000);
});

describe('Seguridad · Salida limitada', () => {
  it('limita a 64 KB la salida capturada de un caso que imprime sin fin', async () => {
    const resultado = await crearEjecutor().ejecutar({
      codigo: ['while True:', "    print('x' * 1000)", ''].join('\n'),
      lenguaje: Lenguaje.Python,
      casos: [{ entrada: '', salidaEsperada: '' }],
    });
    const [caso] = casosDe(resultado);
    expect(caso?.terminacion).toBe('tiempoExcedido');
    expect(Buffer.byteLength(caso?.salidaObtenida ?? '', 'utf-8')).toBeLessThanOrEqual(64 * 1024);
  }, 30_000);
});
