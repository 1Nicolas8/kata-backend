import { calcularFaltantes } from '../domain/completitudAssessment.js';
import { AssessmentNoEncontrado, IdentificadorInvalido } from '../domain/errors.js';
import { esUuid } from '../domain/identifier.js';
import type {
  AssessmentDetalle,
  AssessmentListado,
  CandidatoListado,
  AdministradorConsultasRepository,
} from './ports.js';

type Dependencies = { consultasRepository: AdministradorConsultasRepository };

export async function listarCandidatos({ consultasRepository }: Dependencies): Promise<CandidatoListado[]> {
  const candidatos = await consultasRepository.listarCandidatos();
  return candidatos.map(({ id, nombre, correo, activo, fechaCreacion }) => ({ id, nombre, correo, activo, fechaCreacion }));
}

export function listarAssessments({ consultasRepository }: Dependencies): Promise<AssessmentListado[]> {
  return consultasRepository.listarAssessments();
}

export async function obtenerDetalleAssessment(
  idAssessment: string,
  { consultasRepository }: Dependencies,
): Promise<AssessmentDetalle> {
  if (!esUuid(idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const detalle = await consultasRepository.obtenerAssessment(idAssessment);
  if (detalle === null) throw new AssessmentNoEncontrado();
  const faltantes = calcularFaltantes(
    detalle.cantidadPreguntas,
    detalle.preguntas.map((p) => ({
      orden: p.orden,
      casosVisibles: p.casos.filter((c) => !c.esOculto).length,
      casosOcultos: p.casos.filter((c) => c.esOculto).length,
    })),
  );
  return { ...detalle, faltantes };
}
