import pg from 'pg';
import { apagarOrdenadamente } from './apagado.js';
import { crearApp } from './app.js';
import { leerConfiguracionServidor } from './configuracionServidor.js';
import { RepositorioAsignacionesPostgres } from './modulos/administracion/infraestructura/repositorioAsignacionesPostgres.js';
import { RepositorioAssessmentsPostgres } from './modulos/administracion/infraestructura/repositorioAssessmentsPostgres.js';
import { RepositorioCasosPruebaPostgres } from './modulos/administracion/infraestructura/repositorioCasosPruebaPostgres.js';
import { RepositorioPreguntasPostgres } from './modulos/administracion/infraestructura/repositorioPreguntasPostgres.js';
import { RepositorioPresentacionPostgres } from './modulos/presentacion/infraestructura/repositorioPresentacionPostgres.js';
import { EmisorJwt } from './modulos/autenticacion/infraestructura/emisorJwt.js';
import { HasheadorBcrypt } from './modulos/autenticacion/infraestructura/hasheadorBcrypt.js';
import { RepositorioUsuariosPostgres } from './modulos/autenticacion/infraestructura/repositorioUsuariosPostgres.js';

function arrancar(): void {
  const configuracion = leerConfiguracionServidor(process.env);
  const pool = new pg.Pool({ connectionString: configuracion.urlBaseDatos });
  const app = crearApp({
    repositorioUsuarios: new RepositorioUsuariosPostgres(pool),
    repositorioAssessments: new RepositorioAssessmentsPostgres(pool),
    repositorioPreguntas: new RepositorioPreguntasPostgres(pool),
    repositorioCasosPrueba: new RepositorioCasosPruebaPostgres(pool),
    repositorioAsignaciones: new RepositorioAsignacionesPostgres(pool),
    repositorioPresentacion: new RepositorioPresentacionPostgres(pool),
    hasheador: new HasheadorBcrypt(),
    emisorToken: new EmisorJwt({ llave: configuracion.llaveJwt, reloj: () => new Date() }),
  });
  const servidor = app.listen(configuracion.puerto, () => {
    console.log(`Servidor escuchando en el puerto ${configuracion.puerto}`);
  });
  const apagar = (): void => {
    apagarOrdenadamente({ servidor, pool }).then(
      () => {
        process.exitCode = 0;
      },
      (error: unknown) => {
        console.error(error instanceof Error ? error.message : 'Error al apagar el servidor.');
        process.exitCode = 1;
      },
    );
  };
  process.once('SIGTERM', apagar);
  process.once('SIGINT', apagar);
}

try {
  arrancar();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Error inesperado.');
  process.exitCode = 1;
}
