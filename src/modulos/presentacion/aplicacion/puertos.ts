export interface AsignacionCandidato {
  id: string;
  idEstado: number;
  fechaInicio: Date | null;
  nombre: string;
  descripcion: string;
  tiempoLimiteMin: number;
  cantidadPreguntas: number;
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
  casos: readonly CasoPreguntaAsignada[];
}

export interface RepositorioPresentacion {
  listarAsignaciones(idCandidato: string): Promise<AsignacionCandidato[]>;
  buscarAsignacion(idAsignacion: string, idCandidato: string): Promise<AsignacionCandidato | null>;
  listarPreguntas(idAsignacion: string): Promise<PreguntaAsignada[]>;
  /** Registra la hora de inicio y pasa a En curso solo si la asignación sigue Pendiente. */
  iniciar(idAsignacion: string, idCandidato: string, ahora: Date): Promise<void>;
  /** Pasa a Finalizada solo si la asignación está En curso. */
  finalizar(idAsignacion: string, idCandidato: string, fechaFin: Date): Promise<void>;
}

export type Reloj = () => Date;
