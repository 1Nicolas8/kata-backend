export const EstadoAsignacion = {
  Pendiente: 1,
  EnCurso: 2,
  Finalizada: 3,
} as const;

export type NombreEstadoAsignacion = 'Pendiente' | 'En curso' | 'Finalizada';

const nombres: Readonly<Record<number, NombreEstadoAsignacion>> = {
  [EstadoAsignacion.Pendiente]: 'Pendiente',
  [EstadoAsignacion.EnCurso]: 'En curso',
  [EstadoAsignacion.Finalizada]: 'Finalizada',
};

export function nombreEstado(idEstado: number): NombreEstadoAsignacion {
  const nombre = nombres[idEstado];
  if (nombre === undefined) throw new Error(`Estado de asignación desconocido: ${idEstado}.`);
  return nombre;
}
