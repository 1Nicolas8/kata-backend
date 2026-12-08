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
