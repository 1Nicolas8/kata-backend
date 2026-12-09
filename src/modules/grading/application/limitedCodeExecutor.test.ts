import { describe, expect, it } from 'vitest';
import { Lenguaje } from '../domain/catalogs.js';
import type { CodeExecutor, EnvioEjecutable, ResultadoEjecucion } from './codeExecutor.js';
import { LimitedCodeExecutor } from './limitedCodeExecutor.js';

const envio = (codigo: string): EnvioEjecutable => ({ codigo, lenguaje: Lenguaje.Python, casos: [] });

/** Ejecutor doble lento: cada ejecución queda pendiente hasta que la prueba la libera. */
function ejecutorLento() {
  let activas = 0;
  let maximoActivas = 0;
  const iniciadas: string[] = [];
  const terminadas: string[] = [];
  const pendientes: Array<{ codigo: string; liberar: (r: ResultadoEjecucion) => void; fallar: (e: Error) => void }> = [];
  const executor: CodeExecutor = {
    ejecutar: (e) =>
      new Promise<ResultadoEjecucion>((resolver, rechazar) => {
        activas += 1;
        maximoActivas = Math.max(maximoActivas, activas);
        iniciadas.push(e.codigo);
        pendientes.push({
          codigo: e.codigo,
          liberar: (r) => {
            activas -= 1;
            terminadas.push(e.codigo);
            resolver(r);
          },
          fallar: (err) => {
            activas -= 1;
            terminadas.push(e.codigo);
            rechazar(err);
          },
        });
      }),
  };
  const liberarSiguiente = (): void => {
    pendientes.shift()!.liberar({ tipo: 'ejecutado', casos: [] });
  };
  return { executor, iniciadas, terminadas, pendientes, liberarSiguiente, maximo: () => maximoActivas };
}
const turno = () => new Promise((r) => setTimeout(r, 0));

describe('HU-R1-013 · Concurrencia del entorno aislado', () => {
  it('nunca ejecuta más de N envíos a la vez y encola el resto', async () => {
    const lento = ejecutorLento();
    const limitado = new LimitedCodeExecutor(lento.executor, 2);
    const todas = ['a', 'b', 'c', 'd', 'e'].map((c) => limitado.ejecutar(envio(c)));
    await turno();
    expect(lento.iniciadas).toEqual(['a', 'b']);
    lento.liberarSiguiente();
    await turno();
    expect(lento.iniciadas).toEqual(['a', 'b', 'c']);
    while (lento.terminadas.length < 5) {
      lento.liberarSiguiente();
      await turno();
    }
    await Promise.all(todas);
    expect(lento.maximo()).toBe(2);
  });

  it('atiende a los envíos en cola en orden de llegada', async () => {
    const lento = ejecutorLento();
    const limitado = new LimitedCodeExecutor(lento.executor, 1);
    const todas = ['a', 'b', 'c'].map((c) => limitado.ejecutar(envio(c)));
    while (lento.terminadas.length < 3) {
      await turno();
      lento.liberarSiguiente();
    }
    await Promise.all(todas);
    expect(lento.iniciadas).toEqual(['a', 'b', 'c']);
    expect(lento.terminadas).toEqual(['a', 'b', 'c']);
  });

  it('por defecto permite 2 ejecuciones simultáneas', async () => {
    const lento = ejecutorLento();
    const limitado = new LimitedCodeExecutor(lento.executor);
    ['a', 'b', 'c'].forEach((c) => void limitado.ejecutar(envio(c)));
    await turno();
    expect(lento.iniciadas).toEqual(['a', 'b']);
  });

  it('devuelve el resultado del ejecutor real', async () => {
    const resultado: ResultadoEjecucion = { tipo: 'errorCompilacion', mensaje: 'boom' };
    const limitado = new LimitedCodeExecutor({ ejecutar: async () => resultado }, 2);
    await expect(limitado.ejecutar(envio('x'))).resolves.toBe(resultado);
  });

  it('libera el cupo cuando una ejecución falla y propaga el error', async () => {
    const lento = ejecutorLento();
    const limitado = new LimitedCodeExecutor(lento.executor, 1);
    const primera = limitado.ejecutar(envio('a'));
    const segunda = limitado.ejecutar(envio('b'));
    await turno();
    lento.pendientes.shift()!.fallar(new Error('Docker caído'));
    await expect(primera).rejects.toThrow('Docker caído');
    await turno();
    expect(lento.iniciadas).toEqual(['a', 'b']);
    lento.liberarSiguiente();
    await expect(segunda).resolves.toEqual({ tipo: 'ejecutado', casos: [] });
  });

  it.each([0, -1, 1.5, Number.NaN])('rechaza un máximo inválido (%s)', (maximo) => {
    expect(() => new LimitedCodeExecutor({ ejecutar: async () => ({ tipo: 'ejecutado', casos: [] }) }, maximo)).toThrow();
  });
});
