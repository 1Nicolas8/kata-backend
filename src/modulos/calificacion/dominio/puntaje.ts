export interface ResultadoPregunta {
  porcentajeCasosExitosos: number;
  puntaje: number;
  preguntaCorrecta: boolean;
}

export function calcularResultadoPregunta(
  casosAprobados: number,
  casosTotales: number,
  puntajePregunta: number,
): ResultadoPregunta {
  throw new Error('No implementado');
}
