import type { IdRol } from '../domain/roles.js';

export interface UsuarioRegistrado {
  id: string;
  nombre: string;
  correo: string;
  hashClave: string;
  rol: IdRol;
  activo: boolean;
}

export interface NuevoUsuario {
  nombre: string;
  correo: string;
  hashClave: string;
  rol: IdRol;
}

export interface UsuarioRepository {
  buscarPorCorreo(correo: string): Promise<UsuarioRegistrado | null>;
  /** Lanza CorreoYaRegistrado si el correo ya existe (sin distinguir mayúsculas). */
  crear(usuario: NuevoUsuario): Promise<UsuarioRegistrado>;
}

export interface CandidatoEstado {
  id: string;
  nombre: string;
  correo: string;
  activo: boolean;
}

export interface CuentaRepository {
  /** Una cuenta inexistente cuenta como inactiva. */
  estaActiva(idUsuario: string): Promise<boolean>;
  /** Devuelve null si no existe o no es candidato (un administrador no se desactiva por esta vía). */
  cambiarEstadoCandidato(idCandidato: string, activo: boolean): Promise<CandidatoEstado | null>;
}

export interface PasswordHasher {
  hashear(clave: string): Promise<string>;
  verificar(clave: string, hash: string): Promise<boolean>;
}

export interface SesionToken {
  sub: string;
  rol: IdRol;
}

export interface TokenIssuer {
  emitir(sesion: SesionToken): Promise<string>;
  verificar(token: string): Promise<SesionToken>;
}
