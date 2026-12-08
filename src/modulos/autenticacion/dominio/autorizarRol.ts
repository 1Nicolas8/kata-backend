import { AccesoDenegado } from './errores.js';
import type { IdRol } from './roles.js';

export function autorizarRol(rolSesion: IdRol, rolesPermitidos: readonly IdRol[]): void {
  if (!rolesPermitidos.includes(rolSesion)) {
    throw new AccesoDenegado();
  }
}
