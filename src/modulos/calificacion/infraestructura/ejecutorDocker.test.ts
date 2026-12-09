import { describe, expect, it } from 'vitest';
import { Lenguaje } from '../dominio/catalogos.js';
import {
  construirEntornoDocker,
  EjecutorDocker,
  RUTA_DOCKER_POR_DEFECTO,
  type OpcionesEjecutorDocker,
} from './ejecutorDocker.js';

const limites = {
  [Lenguaje.Java]: { memoriaMb: 512, procesos: 128 },
  [Lenguaje.JavaScript]: { memoriaMb: 256, procesos: 64 },
  [Lenguaje.Python]: { memoriaMb: 256, procesos: 64 },
};

function opciones(rutaDocker: string): OpcionesEjecutorDocker {
  return { rutaDocker, tiempoMaximoPorCasoMs: 1000, limitesPorLenguaje: limites };
}

describe('HU-R1-012 · Ejecución aislada: ruta fija del binario de Docker', () => {
  it('la ruta por defecto es absoluta', () => {
    expect(RUTA_DOCKER_POR_DEFECTO).toBe('/usr/bin/docker');
  });

  it('acepta una ruta absoluta', () => {
    expect(() => new EjecutorDocker(opciones('/usr/local/bin/docker'))).not.toThrow();
  });

  it('rechaza una ruta relativa con un mensaje claro', () => {
    expect(() => new EjecutorDocker(opciones('docker'))).toThrow(
      'La ruta del binario de Docker debe ser absoluta',
    );
  });

  it('rechaza una ruta vacía', () => {
    expect(() => new EjecutorDocker(opciones(''))).toThrow(
      'La ruta del binario de Docker debe ser absoluta',
    );
  });
});

describe('HU-R1-012 · Ejecución aislada: entorno del proceso de Docker', () => {
  it('fija el PATH y no copia el PATH heredado', () => {
    const entorno = construirEntornoDocker({ PATH: '/tmp/malicioso:/usr/bin' });
    expect(entorno.PATH).toBe('/usr/bin:/bin');
  });

  it('conserva DOCKER_HOST y HOME cuando existen', () => {
    const entorno = construirEntornoDocker({ DOCKER_HOST: 'unix:///var/run/docker.sock', HOME: '/home/x' });
    expect(entorno.DOCKER_HOST).toBe('unix:///var/run/docker.sock');
    expect(entorno.HOME).toBe('/home/x');
  });

  it('omite DOCKER_HOST y HOME cuando no existen', () => {
    const entorno = construirEntornoDocker({});
    expect(Object.keys(entorno)).toEqual(['PATH']);
  });

  it('no copia el resto del entorno', () => {
    const entorno = construirEntornoDocker({ SECRETO: 'x', JWT_LLAVE: 'y', HOME: '/h' });
    expect(entorno.SECRETO).toBeUndefined();
    expect(entorno.JWT_LLAVE).toBeUndefined();
  });
});
