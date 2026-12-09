import pg from 'pg';
import { programarCierreAutomatico } from './cierreAutomatico.js';
import { apagarOrdenadamente } from './apagado.js';
import { crearApp } from './app.js';
import { leerConfiguracionServidor } from './configuracionServidor.js';
import { RepositorioAsignacionesPostgres } from './modulos/administracion/infraestructura/repositorioAsignacionesPostgres.js';
import { RepositorioAssessmentsPostgres } from './modulos/administracion/infraestructura/repositorioAssessmentsPostgres.js';
import { RepositorioCasosPruebaPostgres } from './modulos/administracion/infraestructura/repositorioCasosPruebaPostgres.js';
import { RepositorioConsultasPostgres } from './modulos/administracion/infraestructura/repositorioConsultasPostgres.js';
import { RepositorioPreguntasPostgres } from './modulos/administracion/infraestructura/repositorioPreguntasPostgres.js';
import { EjecutorLimitado } from './modulos/calificacion/aplicacion/ejecutorLimitado.js';
import { Lenguaje } from './modulos/calificacion/dominio/catalogos.js';
import { EjecutorDocker, RUTA_DOCKER_POR_DEFECTO, type OpcionesEjecutorDocker } from './modulos/calificacion/infraestructura/ejecutorDocker.js';
import { finalizarVencidos } from './modulos/presentacion/aplicacion/finalizarVencidos.js';
import { RepositorioCierreAutomaticoPostgres } from './modulos/presentacion/infraestructura/repositorioCierreAutomaticoPostgres.js';
import { RepositorioEnviosPostgres } from './modulos/presentacion/infraestructura/repositorioEnviosPostgres.js';
import { RepositorioResultadosPostgres } from './modulos/presentacion/infraestructura/repositorioResultadosPostgres.js';
import { RepositorioPresentacionPostgres } from './modulos/presentacion/infraestructura/repositorioPresentacionPostgres.js';
import { EmisorJwt } from './modulos/autenticacion/infraestructura/emisorJwt.js';
import { HasheadorBcrypt } from './modulos/autenticacion/infraestructura/hasheadorBcrypt.js';
import { RepositorioUsuariosPostgres } from './modulos/autenticacion/infraestructura/repositorioUsuariosPostgres.js';

// Límites iniciales del sandbox (se ajustan midiendo): 5 s por caso; Java necesita más memoria y procesos.
const opcionesSandbox: OpcionesEjecutorDocker = {
  rutaDocker: process.env.RUTA_DOCKER ?? RUTA_DOCKER_POR_DEFECTO,
  tiempoMaximoPorCasoMs: 5000,
  limitesPorLenguaje: {
    [Lenguaje.Java]: { memoriaMb: 512, procesos: 128 },
    [Lenguaje.JavaScript]: { memoriaMb: 256, procesos: 64 },
    [Lenguaje.Python]: { memoriaMb: 256, procesos: 64 },
  },
};

function arrancar(): void {
  const configuracion = leerConfiguracionServidor(process.env);
  const pool = new pg.Pool({ connectionString: configuracion.urlBaseDatos });
  const app = crearApp({
    repositorioUsuarios: new RepositorioUsuariosPostgres(pool),
    repositorioAssessments: new RepositorioAssessmentsPostgres(pool),
    repositorioPreguntas: new RepositorioPreguntasPostgres(pool),
    repositorioCasosPrueba: new RepositorioCasosPruebaPostgres(pool),
    repositorioAsignaciones: new RepositorioAsignacionesPostgres(pool),
    repositorioConsultas: new RepositorioConsultasPostgres(pool),
    repositorioPresentacion: new RepositorioPresentacionPostgres(pool),
    repositorioEnvios: new RepositorioEnviosPostgres(pool),
    repositorioResultados: new RepositorioResultadosPostgres(pool),
    ejecutor: new EjecutorLimitado(new EjecutorDocker(opcionesSandbox)),
    hasheador: new HasheadorBcrypt(),
    emisorToken: new EmisorJwt({ llave: configuracion.llaveJwt, reloj: () => new Date() }),
  });
  const servidor = app.listen(configuracion.puerto, () => {
    console.log(`Servidor escuchando en el puerto ${configuracion.puerto}`);
  });
  const repositorioCierre = new RepositorioCierreAutomaticoPostgres(pool);
  const detenerCierreAutomatico = programarCierreAutomatico({
    ejecutar: () => finalizarVencidos({ repositorioCierre, reloj: () => new Date() }),
    alError: (error) => console.error(error instanceof Error ? error.message : 'Error en el cierre automático.'),
  });
  const apagar = (): void => {
    apagarOrdenadamente({ servidor, pool, detenerCierreAutomatico }).then(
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
