import type pg from 'pg';
import type {
  CandidatoEstado,
  CuentaRepository,
  NuevoUsuario,
  UsuarioRepository,
  UsuarioRegistrado,
} from '../application/ports.js';
import { CorreoYaRegistrado } from '../domain/errors.js';
import { Rol, type IdRol } from '../domain/roles.js';

const VIOLACION_UNICIDAD = '23505';

interface FilaUsuario {
  id_usuario: string;
  id_rol: number;
  nombre: string;
  correo: string;
  hash_contrasena: string;
  activo: boolean;
}

function aUsuario(fila: FilaUsuario): UsuarioRegistrado {
  return {
    id: fila.id_usuario,
    nombre: fila.nombre,
    correo: fila.correo,
    hashClave: fila.hash_contrasena,
    rol: fila.id_rol as IdRol,
    activo: fila.activo,
  };
}

export class PostgresUsuarioRepository implements UsuarioRepository, CuentaRepository {
  constructor(private readonly pool: pg.Pool) {}

  async buscarPorCorreo(correo: string): Promise<UsuarioRegistrado | null> {
    const { rows } = await this.pool.query<FilaUsuario>(
      `SELECT id_usuario, id_rol, nombre, correo, hash_contrasena, activo
         FROM usuarios
        WHERE lower(correo) = lower($1)`,
      [correo],
    );
    const fila = rows[0];
    return fila ? aUsuario(fila) : null;
  }

  async estaActiva(idUsuario: string): Promise<boolean> {
    const { rows } = await this.pool.query<{ activo: boolean }>(
      'SELECT activo FROM usuarios WHERE id_usuario = $1',
      [idUsuario],
    );
    return rows[0]?.activo === true;
  }

  async cambiarEstadoCandidato(idCandidato: string, activo: boolean): Promise<CandidatoEstado | null> {
    const { rows } = await this.pool.query<{ id_usuario: string; nombre: string; correo: string; activo: boolean }>(
      `UPDATE usuarios SET activo = $2
        WHERE id_usuario = $1 AND id_rol = $3
        RETURNING id_usuario, nombre, correo, activo`,
      [idCandidato, activo, Rol.Candidato],
    );
    const fila = rows[0];
    return fila ? { id: fila.id_usuario, nombre: fila.nombre, correo: fila.correo, activo: fila.activo } : null;
  }

  async crear(usuario: NuevoUsuario): Promise<UsuarioRegistrado> {
    try {
      const { rows } = await this.pool.query<FilaUsuario>(
        `INSERT INTO usuarios (id_rol, nombre, correo, hash_contrasena)
         VALUES ($1, $2, $3, $4)
         RETURNING id_usuario, id_rol, nombre, correo, hash_contrasena, activo`,
        [usuario.rol, usuario.nombre, usuario.correo, usuario.hashClave],
      );
      return aUsuario(rows[0]!);
    } catch (error) {
      if ((error as { code?: string }).code === VIOLACION_UNICIDAD) throw new CorreoYaRegistrado();
      throw error;
    }
  }
}
