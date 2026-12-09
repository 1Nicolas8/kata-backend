import pg from 'pg';
import { registrarUsuario } from '../src/modules/authentication/application/registrarUsuario.js';
import { Rol } from '../src/modules/authentication/domain/roles.js';
import { BcryptPasswordHasher } from '../src/modules/authentication/infrastructure/bcryptPasswordHasher.js';
import { PostgresUsuarioRepository } from '../src/modules/authentication/infrastructure/postgresUsuarioRepository.js';
import { readAdminConfig } from './adminConfig.js';

async function principal(): Promise<void> {
  const configuracion = readAdminConfig(process.env);
  const pool = new pg.Pool({ connectionString: configuracion.urlBaseDatos });
  try {
    const usuario = await registrarUsuario(
      {
        nombre: configuracion.nombre,
        correo: configuracion.correo,
        clave: configuracion.clave,
        rol: Rol.Administrador,
      },
      {
        usuarioRepository: new PostgresUsuarioRepository(pool),
        passwordHasher: new BcryptPasswordHasher(),
      },
    );
    console.log(`Administrador creado: ${usuario.correo}`);
  } finally {
    await pool.end();
  }
}

principal().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Error inesperado.');
  process.exitCode = 1;
});
