import pg from 'pg';
import { registrarUsuario } from '../src/modulos/autenticacion/aplicacion/registrarUsuario.js';
import { Rol } from '../src/modulos/autenticacion/dominio/roles.js';
import { HasheadorBcrypt } from '../src/modulos/autenticacion/infraestructura/hasheadorBcrypt.js';
import { RepositorioUsuariosPostgres } from '../src/modulos/autenticacion/infraestructura/repositorioUsuariosPostgres.js';
import { leerConfiguracionAdministrador } from './configuracionAdministrador.js';

async function principal(): Promise<void> {
  const configuracion = leerConfiguracionAdministrador(process.env);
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
        repositorioUsuarios: new RepositorioUsuariosPostgres(pool),
        hasheador: new HasheadorBcrypt(),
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
