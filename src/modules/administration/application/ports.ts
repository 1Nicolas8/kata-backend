export interface NuevoAssessment {
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  cantidadPreguntas: number;
  creadoPor: string;
}

export interface AssessmentCreado {
  id: string;
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  cantidadPreguntas: number;
  activo: boolean;
}

export interface LenguajePregunta {
  id: number;
  plantillaCodigo: string | null;
}

export interface NuevoCasoDePregunta {
  entrada: string;
  salidaEsperada: string;
  esOculto: boolean;
}

export interface NuevaPreguntaCompleta {
  titulo: string;
  descripcion: string;
  puntaje: number;
  lenguajes: readonly LenguajePregunta[];
  casos: readonly NuevoCasoDePregunta[];
}

export interface NuevoAssessmentCompleto extends NuevoAssessment {
  preguntas: readonly NuevaPreguntaCompleta[];
}

export interface AssessmentCompletoCreado extends AssessmentCreado {
  preguntas: Array<{ id: string; orden: number }>;
}

export interface DatosAssessmentEditable {
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  cantidadPreguntas: number;
}

export interface CasoEditable extends NuevoCasoDePregunta {
  /** Ausente: caso nuevo. Presente: debe pertenecer a la pregunta. */
  id?: string;
}

export interface PreguntaEditable {
  /** Ausente: pregunta nueva. Presente: debe pertenecer al assessment. */
  id?: string;
  titulo: string;
  descripcion: string;
  puntaje: number;
  lenguajes: readonly LenguajePregunta[];
  casos: readonly CasoEditable[];
}

export interface ActualizacionAssessmentCompleto {
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  /** Estado final de las preguntas; si se omite, no se tocan las preguntas ni su cantidad. */
  preguntas?: readonly PreguntaEditable[];
}

export interface AssessmentRepository {
  crear(assessment: NuevoAssessment): Promise<AssessmentCreado>;
  /**
   * Actualiza el assessment y, si vienen `preguntas`, las deja exactamente como se envían (crea, actualiza y elimina
   * preguntas y casos; `orden` 1..n; lenguajes reemplazados; `cantidadPreguntas` = número de preguntas), todo en una
   * transacción con el assessment bloqueado. Lanza `AssessmentNoEncontrado`, `PreguntaNoEncontrada`, `CasoPruebaNoEncontrado`
   * o, si tiene envíos y se envían `preguntas` o cambia el tiempo límite, `AssessmentConEnvios`.
   */
  actualizarCompleto(idAssessment: string, datos: ActualizacionAssessmentCompleto): Promise<void>;
  /**
   * Actualiza el assessment en una transacción. Lanza `AssessmentNoEncontrado`, `CantidadPreguntasInferiorARegistradas`
   * o, si tiene envíos y cambia el tiempo límite o la cantidad de preguntas, `AssessmentConEnvios`.
   */
  actualizar(idAssessment: string, datos: DatosAssessmentEditable): Promise<AssessmentCreado>;
  /** Elimina el assessment y, en cascada, sus preguntas, casos y asignaciones. Lanza `AssessmentConEnvios` si tiene envíos. */
  eliminar(idAssessment: string): Promise<void>;
  /** Activa o desactiva el assessment. Lanza `AssessmentNoEncontrado`. */
  cambiarEstado(idAssessment: string, activo: boolean): Promise<AssessmentCreado>;
  /** Inserta el assessment con todas sus preguntas, lenguajes y casos en una sola transacción. */
  crearCompleto(assessment: NuevoAssessmentCompleto): Promise<AssessmentCompletoCreado>;
}

export interface NuevaPregunta {
  idAssessment: string;
  titulo: string;
  descripcion: string;
  puntaje: number;
  lenguajes: readonly LenguajePregunta[];
}

export interface PreguntaCreada extends NuevaPregunta {
  id: string;
  orden: number;
}

export interface DatosPreguntaEditable {
  titulo: string;
  descripcion: string;
  puntaje: number;
  lenguajes: readonly LenguajePregunta[];
}

export interface PreguntaRepository {
  crear(pregunta: NuevaPregunta): Promise<PreguntaCreada>;
  /** Reemplaza los datos y los lenguajes. Lanza `PreguntaNoEncontrada` o `AssessmentConEnvios`. */
  actualizar(idPregunta: string, datos: DatosPreguntaEditable): Promise<PreguntaCreada>;
  /** Elimina la pregunta con sus casos y deja el `orden` de las restantes contiguo. Lanza `PreguntaNoEncontrada` o `AssessmentConEnvios`. */
  eliminar(idPregunta: string): Promise<void>;
}

export interface NuevoCasoPrueba {
  idPregunta: string;
  entrada: string;
  salidaEsperada: string;
  esOculto: boolean;
}

export interface CasoPruebaCreado extends NuevoCasoPrueba {
  id: string;
  orden: number;
}

export interface CasoPruebaRepository {
  crear(caso: NuevoCasoPrueba): Promise<CasoPruebaCreado>;
  /** Lanza `CasoPruebaNoEncontrado` o `AssessmentConEnvios`. */
  actualizar(idCaso: string, datos: NuevoCasoDePregunta): Promise<CasoPruebaCreado>;
  /** Lanza `CasoPruebaNoEncontrado` o `AssessmentConEnvios`. */
  eliminar(idCaso: string): Promise<void>;
}

export interface AsignacionCreada {
  id: string;
  idAssessment: string;
  idCandidato: string;
  estado: 'Pendiente';
}

export interface AsignacionRepository {
  asignar(idAssessment: string, idsCandidatos: readonly string[]): Promise<AsignacionCreada[]>;
}

export interface CandidatoListado {
  id: string;
  nombre: string;
  correo: string;
  activo: boolean;
  fechaCreacion: string;
  cantidadAssessmentsAsignados: number;
}

export interface AssessmentListado {
  id: string;
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  cantidadPreguntas: number;
  preguntasRegistradas: number;
  completo: boolean;
  activo: boolean;
  tieneEnvios: boolean;
}

export interface CasoPruebaDetalle {
  id: string;
  orden: number;
  entrada: string;
  salidaEsperada: string;
  esOculto: boolean;
}

export interface LenguajeDetalle extends LenguajePregunta {
  nombre: string;
}

export interface PreguntaDetalle {
  id: string;
  orden: number;
  titulo: string;
  descripcion: string;
  puntaje: number;
  lenguajes: LenguajeDetalle[];
  casos: CasoPruebaDetalle[];
}

export interface AssessmentDetalleBase {
  id: string;
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  cantidadPreguntas: number;
  activo: boolean;
  preguntas: PreguntaDetalle[];
  asignados: string[];
  tieneEnvios: boolean;
}

export interface AssessmentDetalle extends AssessmentDetalleBase {
  faltantes: string[];
}

export interface AdministradorConsultasRepository {
  /** Con `busqueda` filtra por nombre o correo sin distinguir mayúsculas ni acentos. */
  listarCandidatos(busqueda?: string): Promise<CandidatoListado[]>;
  listarAssessments(): Promise<AssessmentListado[]>;
  obtenerAssessment(idAssessment: string): Promise<AssessmentDetalleBase | null>;
}

export interface FiltroResultados {
  idAssessment?: string;
  idCandidato?: string;
}

export interface ResultadoAsignacionFila {
  idAsignacion: string;
  candidato: { id: string; nombre: string; correo: string };
  assessment: { id: string; nombre: string };
  idEstado: number;
  fechaInicio: Date;
  fechaFin: Date | null;
  tiempoLimiteMin: number;
  puntajeObtenido: number;
  puntajeMaximo: number;
  fechaAceptacionGrabacion: Date | null;
  urlGrabacion: string | null;
}

export interface ResultadoPreguntaFila {
  id: string;
  titulo: string;
  orden: number;
  puntajeMaximo: number;
  /** Lenguaje del envío calificado (el último de la pregunta); `null` si no hay envíos. */
  idLenguaje: number | null;
  casosExitosos: number;
  casosTotales: number;
  puntajeObtenido: number;
  cantidadEnvios: number;
}

export interface ResultadoDetalleFila {
  cabecera: ResultadoAsignacionFila;
  preguntas: ResultadoPreguntaFila[];
}

export interface EnvioHistorialFila {
  id: string;
  fechaEnvio: Date;
  idLenguaje: number;
  idEstado: number;
  casosExitosos: number;
  casosTotales: number;
  puntajeObtenido: number;
  esCalificado: boolean;
}

export interface CasoEnvioDetalle {
  entrada: string;
  salidaEsperada: string;
  salidaObtenida: string | null;
  exitoso: boolean;
  error: string | null;
  tiempoMs: number | null;
  esOculto: boolean;
}

export interface EnvioDetalleFila {
  id: string;
  idAsignacion: string;
  idPregunta: string;
  codigoFuente: string;
  idLenguaje: number;
  idEstado: number;
  fechaEnvio: Date;
  salidaCompilacion: string | null;
  casosExitosos: number;
  casosTotales: number;
  puntajeObtenido: number;
  casos: CasoEnvioDetalle[];
}

export interface ResultadosAdministradorRepository {
  /** Asignaciones iniciadas (En curso o Finalizada), de la más reciente a la más antigua. */
  listarResultados(filtro: FiltroResultados): Promise<ResultadoAsignacionFila[]>;
  /** `null` si la asignación no existe o no ha sido iniciada. */
  buscarResultado(idAsignacion: string): Promise<ResultadoDetalleFila | null>;
  /** Todos los envíos de la pregunta en la asignación, del más reciente al más antiguo. */
  listarEnvios(idAsignacion: string, idPregunta: string): Promise<EnvioHistorialFila[]>;
  buscarEnvio(idEnvio: string): Promise<EnvioDetalleFila | null>;
}
