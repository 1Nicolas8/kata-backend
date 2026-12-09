import { describe, expect, it } from 'vitest';
import { IdentificadorInvalido } from '../../administration/domain/errors.js';
import { AsignacionNoEncontrada, AssessmentFinalizado, AssessmentNoIniciado, GrabacionNoAceptada, UrlGrabacionInvalida } from '../domain/errors.js';
import type { ConfiguracionGrabacion } from '../domain/grabacion.js';
import { guardarUrlGrabacion, obtenerConfiguracionGrabacion } from './grabacion.js';
import type { AsignacionCandidato, PresentacionRepository } from './ports.js';

const idAsignacion = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idCandidato = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';
const configuracion: ConfiguracionGrabacion = { host: 'https://ph.example', token: 'token-de-prueba' };
const urlValida = 'https://ph.example/replay/abc';

function entorno(asignacion: Partial<AsignacionCandidato> | null) {
  const guardadas: string[] = [];
  const presentacionRepository = {
    buscarAsignacion: async (id: string, candidato: string) =>
      asignacion === null || id !== idAsignacion || candidato !== idCandidato
        ? null
        : ({
            id, idEstado: 2, fechaInicio: new Date(), fechaFin: null, nombre: 'n', descripcion: 'd', tiempoLimiteMin: 30,
            cantidadPreguntas: 1, assessmentActivo: true, grabacionAceptada: true, ...asignacion,
          } satisfies AsignacionCandidato),
    guardarUrlGrabacion: async (_id: string, _c: string, url: string) => {
      guardadas.push(url);
    },
  } as unknown as PresentacionRepository;
  return { presentacionRepository, guardadas };
}
const solicitud = { idAsignacion, idCandidato, url: urlValida };

describe('Grabación de la sesión · configuración pública', () => {
  it('con la configuración válida la grabación está habilitada y expone host y token públicos', () => {
    expect(obtenerConfiguracionGrabacion(configuracion)).toEqual({ habilitada: true, host: 'https://ph.example', token: 'token-de-prueba' });
  });

  it('sin configuración la grabación está deshabilitada y no expone nada más', () => {
    expect(obtenerConfiguracionGrabacion(null)).toEqual({ habilitada: false });
    expect(obtenerConfiguracionGrabacion(undefined)).toEqual({ habilitada: false });
  });
});

describe('Grabación de la sesión · guardar el enlace', () => {
  it('guarda la URL de una asignación propia En curso con aceptación registrada', async () => {
    const { presentacionRepository, guardadas } = entorno({});
    await guardarUrlGrabacion(solicitud, { presentacionRepository, configuracionGrabacion: configuracion });
    expect(guardadas).toEqual([urlValida]);
  });

  it.each([
    ['falta la URL', undefined],
    ['es de otro origen', 'https://otro.example/replay/abc'],
    ['no es https', 'http://ph.example/replay/abc'],
  ])('rechaza con UrlGrabacionInvalida cuando %s', async (_nombre, url) => {
    const { presentacionRepository, guardadas } = entorno({});
    await expect(
      guardarUrlGrabacion({ idAsignacion, idCandidato, url }, { presentacionRepository, configuracionGrabacion: configuracion }),
    ).rejects.toBeInstanceOf(UrlGrabacionInvalida);
    expect(guardadas).toEqual([]);
  });

  it('rechaza con UrlGrabacionInvalida si la grabación no está configurada', async () => {
    const { presentacionRepository } = entorno({});
    await expect(guardarUrlGrabacion(solicitud, { presentacionRepository, configuracionGrabacion: null })).rejects.toBeInstanceOf(
      UrlGrabacionInvalida,
    );
  });

  it('rechaza un identificador que no es UUID', async () => {
    const { presentacionRepository } = entorno({});
    await expect(
      guardarUrlGrabacion({ ...solicitud, idAsignacion: 'no-es-uuid' }, { presentacionRepository, configuracionGrabacion: configuracion }),
    ).rejects.toBeInstanceOf(IdentificadorInvalido);
  });

  it('responde AsignacionNoEncontrada si no existe o no es del candidato', async () => {
    const { presentacionRepository, guardadas } = entorno({});
    await expect(
      guardarUrlGrabacion({ ...solicitud, idCandidato: 'otro' }, { presentacionRepository, configuracionGrabacion: configuracion }),
    ).rejects.toBeInstanceOf(AsignacionNoEncontrada);
    expect(guardadas).toEqual([]);
  });

  it('responde AssessmentNoIniciado si está Pendiente y AssessmentFinalizado si ya finalizó', async () => {
    const pendiente = entorno({ idEstado: 1, fechaInicio: null, grabacionAceptada: false });
    await expect(guardarUrlGrabacion(solicitud, { presentacionRepository: pendiente.presentacionRepository, configuracionGrabacion: configuracion })).rejects.toBeInstanceOf(AssessmentNoIniciado);
    const finalizada = entorno({ idEstado: 3 });
    await expect(guardarUrlGrabacion(solicitud, { presentacionRepository: finalizada.presentacionRepository, configuracionGrabacion: configuracion })).rejects.toBeInstanceOf(AssessmentFinalizado);
    expect([...pendiente.guardadas, ...finalizada.guardadas]).toEqual([]);
  });

  it('responde GrabacionNoAceptada si la asignación En curso no tiene la aceptación registrada', async () => {
    const { presentacionRepository, guardadas } = entorno({ grabacionAceptada: false });
    await expect(guardarUrlGrabacion(solicitud, { presentacionRepository, configuracionGrabacion: configuracion })).rejects.toBeInstanceOf(GrabacionNoAceptada);
    expect(guardadas).toEqual([]);
  });
});
