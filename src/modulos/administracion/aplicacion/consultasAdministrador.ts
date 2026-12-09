import { calcularFaltantes } from '../dominio/completitudAssessment.js';
import { AssessmentNoEncontrado, IdentificadorInvalido } from '../dominio/errores.js';
import { esUuid } from '../dominio/identificador.js';
import type {
  AssessmentDetalle,
  AssessmentListado,
  CandidatoListado,
  RepositorioConsultasAdministrador,
} from './puertos.js';

type Dependencias = { repositorioConsultas: RepositorioConsultasAdministrador };

export async function listarCandidatos({ repositorioConsultas }: Dependencias): Promise<CandidatoListado[]> {
  const candidatos = await repositorioConsultas.listarCandidatos();
  return candidatos.map(({ id, nombre, correo, activo, fechaCreacion }) => ({ id, nombre, correo, activo, fechaCreacion }));
}

export function listarAssessments({ repositorioConsultas }: Dependencias): Promise<AssessmentListado[]> {
  return repositorioConsultas.listarAssessments();
}

export async function obtenerDetalleAssessment(
  idAssessment: string,
  { repositorioConsultas }: Dependencias,
): Promise<AssessmentDetalle> {
  if (!esUuid(idAssessment)) throw new IdentificadorInvalido('idAssessment');
  const detalle = await repositorioConsultas.obtenerAssessment(idAssessment);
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
