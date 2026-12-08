import pg from 'pg';
import { crearApp } from './app.js';
import { leerConfiguracionServidor } from './configuracionServidor.js';
import { EmisorJwt } from './modulos/autenticacion/infraestructura/emisorJwt.js';
import { HasheadorBcrypt } from './modulos/autenticacion/infraestructura/hasheadorBcrypt.js';
import { RepositorioUsuariosPostgres } from './modulos/autenticacion/infraestructura/repositorioUsuariosPostgres.js';

function arrancar(): void {
  const configuracion = leerConfiguracionServidor(process.env);
  const pool = new pg.Pool({ connectionString: configuracion.urlBaseDatos });
  const app = crearApp({
    repositorioUsuarios: new RepositorioUsuariosPostgres(pool),
    hasheador: new HasheadorBcrypt(),
    emisorToken: new EmisorJwt({ llave: configuracion.llaveJwt, reloj: () => new Date() }),
  });
  app.listen(configuracion.puerto, () => {
    console.log(`Servidor escuchando en el puerto ${configuracion.puerto}`);
  });
}

try {
  arrancar();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Error inesperado.');
  process.exitCode = 1;
}
