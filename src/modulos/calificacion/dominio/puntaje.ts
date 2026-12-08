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
  if (casosTotales === 0) {
    throw new Error('La pregunta debe tener al menos un caso de prueba');
  }
  return {
    porcentajeCasosExitosos: (casosAprobados / casosTotales) * 100,
    puntaje: (puntajePregunta * casosAprobados) / casosTotales,
    preguntaCorrecta: casosAprobados === casosTotales,
  };
}
