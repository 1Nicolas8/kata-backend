export const EstadoEnvio = {
  Calificado: 1,
  ErrorCompilacion: 2,
  TiempoExcedido: 3,
  MemoriaExcedida: 4,
} as const;

export const Lenguaje = {
  Java: 1,
  JavaScript: 2,
  Python: 3,
} as const;

export type IdEstadoEnvio = (typeof EstadoEnvio)[keyof typeof EstadoEnvio];
export type IdLenguaje = (typeof Lenguaje)[keyof typeof Lenguaje];

const nombresLenguaje: Readonly<Record<IdLenguaje, string>> = {
  [Lenguaje.Java]: 'Java',
  [Lenguaje.JavaScript]: 'JavaScript',
  [Lenguaje.Python]: 'Python',
};

export function nombreLenguaje(idLenguaje: number): string {
  return nombresLenguaje[idLenguaje as IdLenguaje];
}

export const nombresEstadoEnvio: Readonly<Record<IdEstadoEnvio, string>> = {
  [EstadoEnvio.Calificado]: 'Calificado',
  [EstadoEnvio.ErrorCompilacion]: 'Error de compilación',
  [EstadoEnvio.TiempoExcedido]: 'Tiempo excedido',
  [EstadoEnvio.MemoriaExcedida]: 'Memoria excedida',
};
