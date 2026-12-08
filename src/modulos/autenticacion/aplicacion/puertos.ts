import type { IdRol } from '../dominio/roles.js';

export interface UsuarioRegistrado {
  id: string;
  nombre: string;
  correo: string;
  hashClave: string;
  rol: IdRol;
}

export interface RepositorioUsuarios {
  buscarPorCorreo(correo: string): Promise<UsuarioRegistrado | null>;
}

export interface HasheadorClave {
  hashear(clave: string): Promise<string>;
  verificar(clave: string, hash: string): Promise<boolean>;
}

export interface SesionToken {
  sub: string;
  rol: IdRol;
}

export interface EmisorToken {
  emitir(sesion: SesionToken): Promise<string>;
  verificar(token: string): Promise<SesionToken>;
}
