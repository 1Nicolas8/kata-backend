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

export interface RepositorioAssessments {
  crear(assessment: NuevoAssessment): Promise<AssessmentCreado>;
}

export interface NuevaPregunta {
  idAssessment: string;
  titulo: string;
  descripcion: string;
  puntaje: number;
  lenguajes: readonly number[];
}

export interface PreguntaCreada extends NuevaPregunta {
  id: string;
  orden: number;
}

export interface RepositorioPreguntas {
  crear(pregunta: NuevaPregunta): Promise<PreguntaCreada>;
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

export interface RepositorioCasosPrueba {
  crear(caso: NuevoCasoPrueba): Promise<CasoPruebaCreado>;
}

export interface AsignacionCreada {
  id: string;
  idAssessment: string;
  idCandidato: string;
  estado: 'Pendiente';
}

export interface RepositorioAsignaciones {
  asignar(idAssessment: string, idsCandidatos: readonly string[]): Promise<AsignacionCreada[]>;
}

export interface CandidatoListado {
  id: string;
  nombre: string;
  correo: string;
  activo: boolean;
  fechaCreacion: string;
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
}

export interface CasoPruebaDetalle {
  id: string;
  orden: number;
  entrada: string;
  salidaEsperada: string;
  esOculto: boolean;
}

export interface PreguntaDetalle {
  id: string;
  orden: number;
  titulo: string;
  descripcion: string;
  puntaje: number;
  lenguajes: number[];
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
}

export interface AssessmentDetalle extends AssessmentDetalleBase {
  faltantes: string[];
}

export interface RepositorioConsultasAdministrador {
  listarCandidatos(): Promise<CandidatoListado[]>;
  listarAssessments(): Promise<AssessmentListado[]>;
  obtenerAssessment(idAssessment: string): Promise<AssessmentDetalleBase | null>;
}
