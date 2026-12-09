export interface AsignacionCandidato {
  id: string;
  idEstado: number;
  fechaInicio: Date | null;
  fechaFin: Date | null;
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  cantidadPreguntas: number;
  /** Estado activo del assessment: uno desactivado no puede iniciarse ni mostrarse mientras la asignación siga Pendiente. */
  assessmentActivo: boolean;
  /** Verdadero si el candidato aceptó el aviso de grabación al iniciar. */
  grabacionAceptada: boolean;
}

export interface CasoPreguntaAsignada {
  entrada: string;
  salidaEsperada: string;
  esOculto: boolean;
}

export interface PreguntaAsignada {
  id: string;
  orden: number;
  titulo: string;
  descripcion: string;
  puntaje: number;
  respondida: boolean;
  puntajeObtenido: number;
  /** Lenguajes permitidos con su plantilla de código, ordenados por id. */
  lenguajes: ReadonlyArray<{ id: number; plantillaCodigo: string | null }>;
  casos: readonly CasoPreguntaAsignada[];
}

export interface PresentacionRepository {
  listarAsignaciones(idCandidato: string): Promise<AsignacionCandidato[]>;
  buscarAsignacion(idAsignacion: string, idCandidato: string): Promise<AsignacionCandidato | null>;
  listarPreguntas(idAsignacion: string, idCandidato: string): Promise<PreguntaAsignada[]>;
  /** Registra la hora de inicio y la aceptación de la grabación (misma hora) y pasa a En curso solo si la asignación sigue Pendiente. */
  iniciar(idAsignacion: string, idCandidato: string, ahora: Date): Promise<void>;
  /** Guarda el enlace de la grabación solo si la asignación está En curso y tiene la aceptación registrada. */
  guardarUrlGrabacion(idAsignacion: string, idCandidato: string, url: string): Promise<void>;
  /** Pasa a Finalizada solo si la asignación está En curso. */
  finalizar(idAsignacion: string, idCandidato: string, fechaFin: Date): Promise<void>;
}

export type Clock = () => Date;

export interface CasoEjecutable {
  id: string;
  entrada: string;
  salidaEsperada: string;
  esOculto: boolean;
}

export interface PreguntaEjecutable {
  id: string;
  puntaje: number;
  lenguajesPermitidos: readonly number[];
  casos: readonly CasoEjecutable[];
}

export interface ResultadoCasoARegistrar {
  idCaso: string;
  exitoso: boolean;
  salidaObtenida: string | null;
  error: string | null;
  tiempoMs: number | null;
}

export interface EnvioARegistrar {
  idAsignacion: string;
  idPregunta: string;
  idLenguaje: number;
  idEstado: number;
  codigoFuente: string;
  salidaCompilacion: string | null;
  casosExitosos: number;
  casosTotales: number;
  puntajeObtenido: number;
  resultados: readonly ResultadoCasoARegistrar[];
}

export interface EnvioRepository {
  /** Devuelve la pregunta con todos sus casos solo si pertenece al assessment de una asignación del candidato. */
  buscarPreguntaEjecutable(idAsignacion: string, idCandidato: string, idPregunta: string): Promise<PreguntaEjecutable | null>;
  /** Inserta el envío y sus resultados por caso en una sola transacción y devuelve el id del envío. */
  registrarEnvio(envio: EnvioARegistrar): Promise<string>;
}

export interface CierreAutomaticoRepository {
  /**
   * Cierra con una sola sentencia idempotente las asignaciones En curso cuyo tiempo venció; la fecha fin es la hora
   * real de vencimiento. Devuelve cuántas cerró.
   */
  finalizarVencidos(ahora: Date): Promise<number>;
}

export interface ResultadoPregunta {
  id: string;
  orden: number;
  titulo: string;
  /** Puntaje máximo de la pregunta. */
  puntaje: number;
  /** Verdadero si la pregunta tiene al menos un envío. */
  respondida: boolean;
  /** Casos exitosos del último envío (0 si no hay envíos). */
  casosExitosos: number;
  /** Casos totales (visibles y ocultos) del último envío, o de la pregunta si no hay envíos. */
  casosTotales: number;
  puntajeObtenido: number;
}

export interface ResultadoRepository {
  /** Una fila por pregunta del assessment de la asignación del candidato, con los datos de su último envío. */
  listarResultadosPreguntas(idAsignacion: string, idCandidato: string): Promise<ResultadoPregunta[]>;
}
