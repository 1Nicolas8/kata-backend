export interface PreguntaParaCompletitud {
  orden: number;
  casosVisibles: number;
  casosOcultos: number;
}

export function calcularFaltantes(cantidadDefinida: number, preguntas: readonly PreguntaParaCompletitud[]): string[] {
  const faltantes: string[] = [];
  const sinRegistrar = cantidadDefinida - preguntas.length;
  if (sinRegistrar > 0) {
    const sujeto = sinRegistrar === 1 ? 'Falta 1 pregunta' : `Faltan ${sinRegistrar} preguntas`;
    faltantes.push(`${sujeto} por registrar (hay ${preguntas.length} de ${cantidadDefinida}).`);
  }
  for (const pregunta of [...preguntas].sort((a, b) => a.orden - b.orden)) {
    if (pregunta.casosVisibles === 0) faltantes.push(`La pregunta ${pregunta.orden} no tiene casos de prueba visibles.`);
    if (pregunta.casosOcultos === 0) faltantes.push(`La pregunta ${pregunta.orden} no tiene casos de prueba ocultos.`);
  }
  return faltantes;
}
