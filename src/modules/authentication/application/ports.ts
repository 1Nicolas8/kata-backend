import type { IdRol } from '../domain/roles.js';

export interface UsuarioRegistrado {
  id: string;
  nombre: string;
  correo: string;
  hashClave: string;
  rol: IdRol;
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
