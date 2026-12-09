import { describe, expect, it, vi } from 'vitest';
import { CamposObligatorios } from '../../autenticacion/dominio/errores.js';
import { AsignacionDuplicada, AssessmentIncompleto, IdentificadorInvalido } from '../dominio/errores.js';
import { asignarAssessment } from './asignarAssessment.js';
import type { RepositorioAsignaciones } from './puertos.js';

const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const candidatoA = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const candidatoB = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function preparar(falla?: Error) {
  const asignar = vi.fn(async (id: string, candidatos: readonly string[]) => {
    if (falla) throw falla;
    return candidatos.map((idCandidato, i) => ({
      id: `a-${i + 1}`,
      idAssessment: id,
      idCandidato,
      estado: 'Pendiente' as const,
    }));
  });
  const repositorioAsignaciones: RepositorioAsignaciones = { asignar };
  return { asignar, dependencias: { repositorioAsignaciones } };
}

describe('HU-R1-007 · Asignación exitosa', () => {
  it('registra la asignación del assessment al candidato con estado Pendiente', async () => {
    const { dependencias, asignar } = preparar();
    const resultado = await asignarAssessment({ idAssessment, idsCandidatos: [candidatoA] }, dependencias);
    expect(resultado).toEqual([{ id: 'a-1', idAssessment, idCandidato: candidatoA, estado: 'Pendiente' }]);
    expect(asignar).toHaveBeenCalledWith(idAssessment, [candidatoA]);
  });

  it('asigna a varios candidatos en una sola operación y descarta repetidos de la lista', async () => {
    const { dependencias, asignar } = preparar();
    const resultado = await asignarAssessment(
      { idAssessment, idsCandidatos: [candidatoA, candidatoB, candidatoA] },
      dependencias,
    );
    expect(resultado).toHaveLength(2);
    expect(asignar).toHaveBeenCalledWith(idAssessment, [candidatoA, candidatoB]);
  });
});

describe('HU-R1-007 · Asignación duplicada', () => {
  it('propaga AsignacionDuplicada cuando el repositorio detecta que ya existe', async () => {
    const { dependencias } = preparar(new AsignacionDuplicada());
    await expect(asignarAssessment({ idAssessment, idsCandidatos: [candidatoA] }, dependencias)).rejects.toBeInstanceOf(
      AsignacionDuplicada,
    );
  });
});

describe('HU-R1-007 · Assessment incompleto', () => {
  it('propaga AssessmentIncompleto con lo que falta completar', async () => {
    const { dependencias } = preparar(new AssessmentIncompleto(['Falta 1 pregunta por registrar (hay 1 de 2).']));
    const error = await asignarAssessment({ idAssessment, idsCandidatos: [candidatoA] }, dependencias).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(AssessmentIncompleto);
    expect((error as AssessmentIncompleto).faltantes).toEqual(['Falta 1 pregunta por registrar (hay 1 de 2).']);
  });
});

describe('HU-R1-007 · Validación de la solicitud', () => {
  it('rechaza un idAssessment que no es UUID sin consultar', async () => {
    const { dependencias, asignar } = preparar();
    await expect(asignarAssessment({ idAssessment: 'x', idsCandidatos: [candidatoA] }, dependencias)).rejects.toBeInstanceOf(
      IdentificadorInvalido,
    );
    expect(asignar).not.toHaveBeenCalled();
  });

  it.each([[undefined], [[]]])('exige al menos un candidato (%j)', async (lista) => {
    const { dependencias, asignar } = preparar();
    await expect(asignarAssessment({ idAssessment, idsCandidatos: lista }, dependencias)).rejects.toBeInstanceOf(
      CamposObligatorios,
    );
    expect(asignar).not.toHaveBeenCalled();
  });

  it.each([[['no-uuid']], [[42]], [[candidatoA, null]]])('rechaza identificadores de candidato inválidos (%j)', async (lista) => {
    const { dependencias, asignar } = preparar();
    await expect(asignarAssessment({ idAssessment, idsCandidatos: lista }, dependencias)).rejects.toBeInstanceOf(
      IdentificadorInvalido,
    );
    expect(asignar).not.toHaveBeenCalled();
  });
});
