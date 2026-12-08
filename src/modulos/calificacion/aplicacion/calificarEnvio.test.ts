import { describe, expect, it } from 'vitest';
import { EstadoEnvio, Lenguaje } from '../dominio/catalogos.js';
import { calificarEnvio } from './calificarEnvio.js';
import type { EjecutorCodigo } from './ejecutorCodigo.js';

describe('HU-R1-012 · Envío con error de compilación', () => {
  const ejecutorConErrorDeCompilacion: EjecutorCodigo = {
    ejecutar: async () => ({ tipo: 'errorCompilacion', mensaje: 'error: ; esperado' }),
  };

  const solicitud = {
    codigo: 'int main( {',
    lenguaje: Lenguaje.Java,
    casosPrueba: [
      { entrada: '1', salidaEsperada: '1' },
      { entrada: '2', salidaEsperada: '2' },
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
