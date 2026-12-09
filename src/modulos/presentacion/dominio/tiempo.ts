export function calcularTiempoRestanteSegundos(fechaInicio: Date, tiempoLimiteMin: number, ahora: Date): number {
  const restanteMs = tiempoLimiteMin * 60_000 - (ahora.getTime() - fechaInicio.getTime());
  return Math.max(0, Math.ceil(restanteMs / 1000));
}

export function fechaLimite(fechaInicio: Date, tiempoLimiteMin: number): Date {
  return new Date(fechaInicio.getTime() + tiempoLimiteMin * 60_000);
}
