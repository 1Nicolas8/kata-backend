import pg from 'pg';
import { scheduleAutoClose } from './autoCloseScheduler.js';
import { shutdownGracefully } from './shutdown.js';
import { crearApp } from './app.js';
import { readServerConfig } from './serverConfig.js';
import { PostgresAsignacionRepository } from './modules/administration/infrastructure/postgresAsignacionRepository.js';
import { PostgresAssessmentRepository } from './modules/administration/infrastructure/postgresAssessmentRepository.js';
import { PostgresCasoPruebaRepository } from './modules/administration/infrastructure/postgresCasoPruebaRepository.js';
import { PostgresConsultasRepository } from './modules/administration/infrastructure/postgresConsultasRepository.js';
import { PostgresResultadosAdministradorRepository } from './modules/administration/infrastructure/postgresResultadosAdministradorRepository.js';
import { PostgresPreguntaRepository } from './modules/administration/infrastructure/postgresPreguntaRepository.js';
import { LimitedCodeExecutor } from './modules/grading/application/limitedCodeExecutor.js';
import { Lenguaje } from './modules/grading/domain/catalogs.js';
import { DockerCodeExecutor, RUTA_DOCKER_POR_DEFECTO, type DockerCodeExecutorOptions } from './modules/grading/infrastructure/dockerCodeExecutor.js';
import { finalizarVencidos } from './modules/presentation/application/finalizarVencidos.js';
import { PostgresCierreAutomaticoRepository } from './modules/presentation/infrastructure/postgresCierreAutomaticoRepository.js';
import { PostgresEnvioRepository } from './modules/presentation/infrastructure/postgresEnvioRepository.js';
import { PostgresResultadoRepository } from './modules/presentation/infrastructure/postgresResultadoRepository.js';
import { PostgresPresentacionRepository } from './modules/presentation/infrastructure/postgresPresentacionRepository.js';
import { JwtTokenIssuer } from './modules/authentication/infrastructure/jwtTokenIssuer.js';
import { BcryptPasswordHasher } from './modules/authentication/infrastructure/bcryptPasswordHasher.js';
import { PostgresUsuarioRepository } from './modules/authentication/infrastructure/postgresUsuarioRepository.js';

// Límites iniciales del sandbox (se ajustan midiendo): 5 s por caso; Java necesita más memoria y procesos.
const sandboxOptions: DockerCodeExecutorOptions = {
  rutaDocker: process.env.RUTA_DOCKER ?? RUTA_DOCKER_POR_DEFECTO,
  tiempoMaximoPorCasoMs: 5000,
  limitesPorLenguaje: {
    [Lenguaje.Java]: { memoriaMb: 512, procesos: 128 },
    [Lenguaje.JavaScript]: { memoriaMb: 256, procesos: 64 },
    [Lenguaje.Python]: { memoriaMb: 256, procesos: 64 },
  },
};

function arrancar(): void {
  const configuracion = readServerConfig(process.env);
  const pool = new pg.Pool({ connectionString: configuracion.urlBaseDatos });
  const usuarioRepository = new PostgresUsuarioRepository(pool);
  const cierreAutomaticoRepository = new PostgresCierreAutomaticoRepository(pool);
  const app = crearApp({
    docsHabilitados: configuracion.docsHabilitados,
    configuracionGrabacion: configuracion.grabacion,
    usuarioRepository,
    cuentaRepository: usuarioRepository,
    assessmentRepository: new PostgresAssessmentRepository(pool),
    preguntaRepository: new PostgresPreguntaRepository(pool),
    casoPruebaRepository: new PostgresCasoPruebaRepository(pool),
    asignacionRepository: new PostgresAsignacionRepository(pool),
    consultasRepository: new PostgresConsultasRepository(pool),
    presentacionRepository: new PostgresPresentacionRepository(pool),
    envioRepository: new PostgresEnvioRepository(pool),
    resultadoRepository: new PostgresResultadoRepository(pool),
    resultadosRepository: new PostgresResultadosAdministradorRepository(pool),
    cierreAutomaticoRepository,
    executor: new LimitedCodeExecutor(new DockerCodeExecutor(sandboxOptions)),
    passwordHasher: new BcryptPasswordHasher(),
    tokenIssuer: new JwtTokenIssuer({ llave: configuracion.llaveJwt, clock: () => new Date() }),
  });
  const servidor = app.listen(configuracion.puerto, () => {
    console.log(`Servidor escuchando en el puerto ${configuracion.puerto}`);
  });
  const detenerCierreAutomatico = scheduleAutoClose({
    ejecutar: () => finalizarVencidos({ cierreAutomaticoRepository, clock: () => new Date() }),
    alError: (error) => console.error(error instanceof Error ? error.message : 'Error en el cierre automático.'),
  });
  const apagar = (): void => {
    shutdownGracefully({ servidor, pool, detenerCierreAutomatico }).then(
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
