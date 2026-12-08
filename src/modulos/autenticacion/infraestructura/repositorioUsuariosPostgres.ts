import type pg from 'pg';
import type {
  NuevoUsuario,
  RepositorioUsuarios,
  UsuarioRegistrado,
} from '../aplicacion/puertos.js';
import { CorreoYaRegistrado } from '../dominio/errores.js';
import type { IdRol } from '../dominio/roles.js';

const VIOLACION_UNICIDAD = '23505';

interface FilaUsuario {
  id_usuario: string;
  id_rol: number;
  nombre: string;
  correo: string;
  hash_contrasena: string;
}

function aUsuario(fila: FilaUsuario): UsuarioRegistrado {
  return {
    id: fila.id_usuario,
    nombre: fila.nombre,
    correo: fila.correo,
    hashClave: fila.hash_contrasena,
    rol: fila.id_rol as IdRol,
  };
}

export class RepositorioUsuariosPostgres implements RepositorioUsuarios {
  constructor(private readonly pool: pg.Pool) {}

  async buscarPorCorreo(correo: string): Promise<UsuarioRegistrado | null> {
    const { rows } = await this.pool.query<FilaUsuario>(
      `SELECT id_usuario, id_rol, nombre, correo, hash_contrasena
         FROM usuarios
        WHERE lower(correo) = lower($1) AND activo`,
      [correo],
    );
    const fila = rows[0];
    return fila ? aUsuario(fila) : null;
  }

  async crear(usuario: NuevoUsuario): Promise<UsuarioRegistrado> {
    try {
      const { rows } = await this.pool.query<FilaUsuario>(
        `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena)
         VALUES ($1, $2, $3, $4)
         RETURNING id_usuario, id_rol, nombre, correo, hash_contrasena`,
        [usuario.rol, usuario.nombre, usuario.correo, usuario.hashClave],
      );
      return aUsuario(rows[0]!);
    } catch (error) {
      if ((error as { code?: string }).code === VIOLACION_UNICIDAD) throw new CorreoYaRegistrado();
      throw error;
    }
  }
}
