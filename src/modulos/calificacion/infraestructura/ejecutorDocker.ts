import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Lenguaje, type IdLenguaje } from '../dominio/catalogos.js';
import type {
  CasoPrueba,
  EjecutorCodigo,
  EnvioEjecutable,
  ResultadoCaso,
  ResultadoEjecucion,
} from '../aplicacion/ejecutorCodigo.js';

export interface LimitesLenguaje {
  memoriaMb: number;
  procesos: number;
}

export const RUTA_DOCKER_POR_DEFECTO = '/usr/bin/docker';

// El proceso hijo no hereda el entorno: PATH fijo y solo lo necesario para ubicar el demonio.
export function construirEntornoDocker(entorno: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const resultado: NodeJS.ProcessEnv = { PATH: '/usr/bin:/bin' };
  if (entorno.DOCKER_HOST) resultado.DOCKER_HOST = entorno.DOCKER_HOST;
  if (entorno.HOME) resultado.HOME = entorno.HOME;
  return resultado;
}

export interface OpcionesEjecutorDocker {
  rutaDocker: string;
  tiempoMaximoPorCasoMs: number;
  limitesPorLenguaje: Record<IdLenguaje, LimitesLenguaje>;
}

interface ConfiguracionLenguaje {
  imagen: string;
  archivo: string;
  compilar?: string[];
  ejecutar: string[];
}

// Lista cerrada: el lenguaje se traduce a imagen, archivo y comandos constantes.
const configuracionPorLenguaje: Record<IdLenguaje, ConfiguracionLenguaje> = {
  [Lenguaje.Java]: {
    imagen: 'kata-sandbox-java:1',
    archivo: 'Main.java',
    compilar: ['javac', '-d', '/work', '/work/Main.java'],
    ejecutar: ['java', '-cp', '/work', 'Main'],
  },
  [Lenguaje.JavaScript]: {
    imagen: 'kata-sandbox-javascript:1',
    archivo: 'main.js',
    ejecutar: ['node', '/work/main.js'],
  },
  [Lenguaje.Python]: {
    imagen: 'kata-sandbox-python:1',
    archivo: 'main.py',
    ejecutar: ['python3', '/work/main.py'],
  },
};

const LIMITE_SALIDA_BYTES = 64 * 1024;
const MARGEN_CONTROL_MS = 3000;
const TIEMPO_COMPILACION_S = 30;

interface ResultadoProceso {
  codigoSalida: number | null;
  stdout: string;
  stderr: string;
  controlDisparado: boolean;
}

class Captura {
  private partes: Buffer[] = [];
  private bytes = 0;

  agregar(trozo: Buffer): void {
    const disponible = LIMITE_SALIDA_BYTES - this.bytes;
    if (disponible <= 0) return;
    const parte = trozo.length > disponible ? trozo.subarray(0, disponible) : trozo;
    this.partes.push(parte);
    this.bytes += parte.length;
  }

  texto(): string {
    return Buffer.concat(this.partes).toString('utf-8');
  }
}

function ejecutarDocker(
  rutaDocker: string,
  argumentos: string[],
  opciones: { stdin?: string; controlMs?: number; alExpirarControl?: () => void } = {},
): Promise<ResultadoProceso> {
  return new Promise((resolver) => {
    const proceso = spawn(rutaDocker, argumentos, {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: construirEntornoDocker(process.env),
    });
    const stdout = new Captura();
    const stderr = new Captura();
    let controlDisparado = false;
    let temporizador: NodeJS.Timeout | undefined;

    proceso.stdout.on('data', (trozo: Buffer) => stdout.agregar(trozo));
    proceso.stderr.on('data', (trozo: Buffer) => stderr.agregar(trozo));
    proceso.stdin.on('error', () => undefined);

    if (opciones.controlMs !== undefined) {
      temporizador = setTimeout(() => {
        controlDisparado = true;
        opciones.alExpirarControl?.();
        proceso.kill('SIGKILL');
      }, opciones.controlMs);
    }

    const terminar = (codigoSalida: number | null, error?: string): void => {
      if (temporizador) clearTimeout(temporizador);
      if (error) stderr.agregar(Buffer.from(error));
      resolver({
        codigoSalida,
        stdout: stdout.texto(),
        stderr: stderr.texto(),
        controlDisparado,
      });
    };
    proceso.on('error', (error) => terminar(null, error.message));
    proceso.on('close', (codigo) => terminar(codigo));

    proceso.stdin.end(opciones.stdin ?? '');
  });
}

export class EjecutorDocker implements EjecutorCodigo {
  constructor(private readonly opciones: OpcionesEjecutorDocker) {
    if (!path.isAbsolute(opciones.rutaDocker)) {
      throw new Error('La ruta del binario de Docker debe ser absoluta');
    }
  }

  async ejecutar(envio: EnvioEjecutable): Promise<ResultadoEjecucion> {
    const configuracion = configuracionPorLenguaje[envio.lenguaje];
    const limites = this.opciones.limitesPorLenguaje[envio.lenguaje];
    if (!configuracion || !limites) {
      throw new Error('Lenguaje no soportado');
    }
    const nombre = `kata-sandbox-${randomUUID()}`;

    try {
      await this.crearContenedor(nombre, configuracion.imagen, limites);

      const entrega = await ejecutarDocker(
        this.opciones.rutaDocker,
        ['exec', '-i', nombre, 'sh', '-c', `cat > /work/${configuracion.archivo}`],
        { stdin: envio.codigo },
      );
      if (entrega.codigoSalida !== 0) {
        throw new Error(`No se pudo entregar el código al contenedor: ${entrega.stderr}`);
      }

      if (configuracion.compilar) {
        const compilacion = await ejecutarDocker(
        this.opciones.rutaDocker,
          [
            'exec',
            '-i',
            nombre,
            'timeout',
            '-s',
            'KILL',
            String(TIEMPO_COMPILACION_S),
            ...configuracion.compilar,
          ],
          {
            controlMs: (TIEMPO_COMPILACION_S + 3) * 1000,
            alExpirarControl: () => void ejecutarDocker(this.opciones.rutaDocker, ['rm', '-f', nombre]),
          },
        );
        if (compilacion.codigoSalida !== 0) {
          return {
            tipo: 'errorCompilacion',
            mensaje: compilacion.stderr || compilacion.stdout,
          };
        }
      }

      const casos: ResultadoCaso[] = [];
      let contenedorEliminado = false;
      let memoriaYaExcedida = false;
      for (const caso of envio.casos) {
        if (contenedorEliminado) {
          // Decisión: si el control de seguridad eliminó el contenedor, los casos
          // restantes ya no pueden ejecutarse y se marcan como tiempoExcedido.
          casos.push({
            salidaObtenida: '',
            error: 'Ejecución interrumpida por el control de seguridad',
            tiempoMs: 0,
            terminacion: 'tiempoExcedido',
          });
          continue;
        }
        const resultado = await this.ejecutarCaso(nombre, configuracion, caso, memoriaYaExcedida);
        if (resultado.caso.terminacion === 'memoriaExcedida') memoriaYaExcedida = true;
        if (resultado.contenedorEliminado) contenedorEliminado = true;
        casos.push(resultado.caso);
      }
      return { tipo: 'ejecutado', casos };
    } finally {
      await ejecutarDocker(this.opciones.rutaDocker, ['rm', '-f', nombre]);
    }
  }

  private async crearContenedor(
    nombre: string,
    imagen: string,
    limites: LimitesLenguaje,
  ): Promise<void> {
    const memoria = `${limites.memoriaMb}m`;
    const creacion = await ejecutarDocker(this.opciones.rutaDocker, [
      'create',
      '--name',
      nombre,
      '--network',
      'none',
      '--memory',
      memoria,
      '--memory-swap',
      memoria,
      '--cpus',
      '0.5',
      '--pids-limit',
      String(limites.procesos),
      '--read-only',
      '--tmpfs',
      '/tmp:rw,size=16m',
      '--tmpfs',
      '/work:rw,size=16m,uid=10001,gid=10001',
      '--cap-drop',
      'ALL',
      '--security-opt',
      'no-new-privileges',
      '--user',
      '10001:10001',
      '-w',
      '/work',
      imagen,
      'sleep',
      '3600',
    ]);
    if (creacion.codigoSalida !== 0) {
      throw new Error(`No se pudo crear el contenedor: ${creacion.stderr}`);
    }
    const arranque = await ejecutarDocker(this.opciones.rutaDocker, ['start', nombre]);
    if (arranque.codigoSalida !== 0) {
      throw new Error(`No se pudo arrancar el contenedor: ${arranque.stderr}`);
    }
  }

  private async ejecutarCaso(
    nombre: string,
    configuracion: ConfiguracionLenguaje,
    caso: CasoPrueba,
    memoriaYaExcedida: boolean,
  ): Promise<{
    caso: ResultadoCaso;
    contenedorEliminado: boolean;
  }> {
    const maximoMs = this.opciones.tiempoMaximoPorCasoMs;
    const segundos = Math.max(1, Math.ceil(maximoMs / 1000));
    let contenedorEliminado = false;
    const inicio = Date.now();
    const proceso = await ejecutarDocker(
        this.opciones.rutaDocker,
      ['exec', '-i', nombre, 'timeout', '-s', 'KILL', String(segundos), ...configuracion.ejecutar],
      {
        stdin: caso.entrada,
        controlMs: segundos * 1000 + MARGEN_CONTROL_MS,
        alExpirarControl: () => {
          contenedorEliminado = true;
          void ejecutarDocker(this.opciones.rutaDocker, ['rm', '-f', nombre]);
        },
      },
    );
    const tiempoMs = Date.now() - inicio;

    let terminacion: ResultadoCaso['terminacion'] = 'normal';
    if (proceso.controlDisparado) {
      terminacion = 'tiempoExcedido';
    } else if (proceso.codigoSalida === 137) {
      const oom = await this.fueOomKilled(nombre);
      const excedioTiempo = tiempoMs >= segundos * 1000;
      // OOMKilled es persistente en el contenedor: tras una primera memoria excedida
      // se distingue por el tiempo transcurrido.
      terminacion = oom && !(memoriaYaExcedida && excedioTiempo) ? 'memoriaExcedida' : 'tiempoExcedido';
    } else if (proceso.codigoSalida !== 0) {
      terminacion = 'errorEjecucion';
    }

    const resultado: ResultadoCaso = {
      salidaObtenida: proceso.stdout,
      tiempoMs,
      terminacion,
    };
    if (terminacion === 'errorEjecucion' || (terminacion !== 'normal' && proceso.stderr)) {
      resultado.error = proceso.stderr;
    }
    return { caso: resultado, contenedorEliminado };
  }

  private async fueOomKilled(nombre: string): Promise<boolean> {
    const inspeccion = await ejecutarDocker(this.opciones.rutaDocker, [
      'inspect',
      '--format',
      '{{.State.OOMKilled}}',
      nombre,
    ]);
    return inspeccion.stdout.trim() === 'true';
  }
}
