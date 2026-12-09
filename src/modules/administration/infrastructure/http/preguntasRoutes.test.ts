import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';
import type {
  NuevaPregunta,
  NuevoCasoPrueba,
  CasoPruebaRepository,
  PreguntaRepository,
} from '../../application/ports.js';
import { AssessmentNoEncontrado, LimitePreguntasAlcanzado, PreguntaNoEncontrada } from '../../domain/errors.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const tokenIssuer = new JwtTokenIssuer({ llave, clock: () => new Date('2030-01-01T10:00:00Z') });
const usuarioRepository: UsuarioRepository = {
  buscarPorCorreo: async () => null,
  crear: async () => {
    throw new Error('no se usa');
  },
};
const passwordHasher: PasswordHasher = { hashear: async (c) => `hash:${c}`, verificar: async () => false };
const idAssessment = '3f2b8c9e-1a4d-4e7b-9c6a-5d8e2f1a7b30';
const idPregunta = '7c1d0e52-8b3f-4a69-b2d4-0e9f6a3c5d18';

const noSeUsa = async (): Promise<never> => {
  throw new Error('no se usa');
};

const servidores: Server[] = [];
async function levantar(falla?: Error) {
  const preguntas: NuevaPregunta[] = [];
  const casos: NuevoCasoPrueba[] = [];
  const preguntaRepository: PreguntaRepository = {
    actualizar: noSeUsa,
    eliminar: noSeUsa,
    crear: async (nueva) => {
      if (falla) throw falla;
      preguntas.push(nueva);
      return { id: 'p-1', orden: preguntas.length, ...nueva };
    },
  };
  const casoPruebaRepository: CasoPruebaRepository = {
    actualizar: noSeUsa,
    eliminar: noSeUsa,
    crear: async (nuevo) => {
      if (falla) throw falla;
      casos.push(nuevo);
      return { id: 'c-1', orden: casos.length, ...nuevo };
    },
  };
  const app = crearApp({
    usuarioRepository,
    passwordHasher,
    tokenIssuer: tokenIssuer,
    preguntaRepository,
    casoPruebaRepository,
  });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return { preguntas, casos, base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` };
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

const tokenDe = (rol: IdRol) => tokenIssuer.emitir({ sub: 'u-admin', rol });
async function enviar(url: string, cuerpo: unknown, token?: string): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(cuerpo),
  });
}
const rutaPreguntas = (base: string, id = idAssessment) => `${base}/api/administracion/assessments/${id}/preguntas`;
const rutaCasos = (base: string, id = idPregunta) => `${base}/api/administracion/preguntas/${id}/casos-prueba`;

const validaPregunta = {
  titulo: 'Suma de dos números',
  descripcion: 'Lee dos enteros e imprime su suma.',
  puntaje: 10,
  lenguajes: [{ id: 1 }, { id: 3, plantillaCodigo: 'def main():\n    pass\n' }],
};
const validoCaso = { entrada: '2 3', salidaEsperada: '5', esOculto: true };

interface CuerpoError {
  codigo: string;
  campos?: string[];
}

describe('HU-R1-005 · Creación de pregunta (HTTP)', () => {
  it('responde 201 con la pregunta creada asociada al assessment de la ruta', async () => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(rutaPreguntas(base), validaPregunta, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(201);
    const esperada = {
      ...validaPregunta,
      lenguajes: [{ id: 1, plantillaCodigo: null }, { id: 3, plantillaCodigo: 'def main():\n    pass\n' }],
    };
    expect(await respuesta.json()).toEqual({ id: 'p-1', orden: 1, idAssessment, ...esperada });
    expect(preguntas).toEqual([{ idAssessment, ...esperada }]);
  });

  it('ignora un idAssessment enviado en el cuerpo', async () => {
    const { base, preguntas } = await levantar();
    await enviar(rutaPreguntas(base), { ...validaPregunta, idAssessment: 'otro' }, await tokenDe(Rol.Administrador));
    expect(preguntas[0]?.idAssessment).toBe(idAssessment);
  });

  it('responde 401 sin token', async () => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(rutaPreguntas(base), validaPregunta);
    expect(respuesta.status).toBe(401);
    expect(preguntas).toHaveLength(0);
  });

  it('responde 403 a un candidato', async () => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(rutaPreguntas(base), validaPregunta, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
    expect(preguntas).toHaveLength(0);
  });

  it('responde 404 ASSESSMENT_NO_ENCONTRADO cuando el assessment no existe', async () => {
    const { base } = await levantar(new AssessmentNoEncontrado());
    const respuesta = await enviar(rutaPreguntas(base), validaPregunta, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('ASSESSMENT_NO_ENCONTRADO');
  });

  it('responde 400 IDENTIFICADOR_INVALIDO cuando el id del assessment no es UUID', async () => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(rutaPreguntas(base, 'no-es-uuid'), validaPregunta, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('IDENTIFICADOR_INVALIDO');
    expect(preguntas).toHaveLength(0);
  });
});

describe('HU-R1-005 · Campos obligatorios (HTTP)', () => {
  it('responde 400 CAMPOS_OBLIGATORIOS listando los campos omitidos', async () => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(rutaPreguntas(base), { titulo: 'X', puntaje: 5 }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as CuerpoError;
    expect(cuerpo.codigo).toBe('CAMPOS_OBLIGATORIOS');
    expect(cuerpo.campos).toEqual(['descripcion', 'lenguajes']);
    expect(preguntas).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS cuando no se selecciona ningún lenguaje', async () => {
    const { base } = await levantar();
    const respuesta = await enviar(
      rutaPreguntas(base),
      { ...validaPregunta, lenguajes: [] },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).campos).toEqual(['lenguajes']);
  });

  it('trata lenguajes que no es un arreglo como omitido', async () => {
    const { base } = await levantar();
    const respuesta = await enviar(
      rutaPreguntas(base),
      { ...validaPregunta, lenguajes: 'java' },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).campos).toEqual(['lenguajes']);
  });
});

describe('HU-R1-005 · Puntaje inválido (HTTP)', () => {
  it.each([[0], [-3], [1.5], ['10'], [32768]])('un puntaje %j responde 400 VALORES_NUMERICOS_INVALIDOS', async (puntaje) => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(rutaPreguntas(base), { ...validaPregunta, puntaje }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as CuerpoError;
    expect(cuerpo.codigo).toBe('VALORES_NUMERICOS_INVALIDOS');
    expect(cuerpo.campos).toEqual(['puntaje']);
    expect(preguntas).toHaveLength(0);
  });
});

describe('HU-R1-005 · Límite de preguntas (HTTP)', () => {
  it('responde 409 LIMITE_PREGUNTAS_ALCANZADO cuando el assessment ya tiene la cantidad definida', async () => {
    const { base } = await levantar(new LimitePreguntasAlcanzado(3));
    const respuesta = await enviar(rutaPreguntas(base), validaPregunta, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(409);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('LIMITE_PREGUNTAS_ALCANZADO');
  });
});

describe('HU-R1-005 · Lenguajes permitidos y título (HTTP)', () => {
  it('responde 400 LENGUAJE_NO_PERMITIDO con un lenguaje fuera del catálogo', async () => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(
      rutaPreguntas(base),
      { ...validaPregunta, lenguajes: [{ id: 1 }, { id: 9 }] },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('LENGUAJE_NO_PERMITIDO');
    expect(preguntas).toHaveLength(0);
  });

  it('responde 400 TITULO_INVALIDO con un título de más de 150 caracteres', async () => {
    const { base } = await levantar();
    const respuesta = await enviar(
      rutaPreguntas(base),
      { ...validaPregunta, titulo: 'a'.repeat(151) },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('TITULO_INVALIDO');
  });
});

describe('HU-R1-005 · Plantilla de código por lenguaje (HTTP)', () => {
  it('guarda la plantilla tal cual y responde null cuando es null o se omite', async () => {
    const { base, preguntas } = await levantar();
    const plantilla = '  linea 1\n\tlinea 2  ';
    const respuesta = await enviar(
      rutaPreguntas(base),
      { ...validaPregunta, lenguajes: [{ id: 1, plantillaCodigo: plantilla }, { id: 2, plantillaCodigo: null }, { id: 3 }] },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(201);
    expect(preguntas[0]?.lenguajes).toEqual([
      { id: 1, plantillaCodigo: plantilla },
      { id: 2, plantillaCodigo: null },
      { id: 3, plantillaCodigo: null },
    ]);
    expect(((await respuesta.json()) as { lenguajes: unknown }).lenguajes).toEqual(preguntas[0]?.lenguajes);
  });

  it('responde 400 PLANTILLA_DEMASIADO_LARGA con más de 20 000 caracteres', async () => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(
      rutaPreguntas(base),
      { ...validaPregunta, lenguajes: [{ id: 1, plantillaCodigo: 'a'.repeat(20001) }] },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('PLANTILLA_DEMASIADO_LARGA');
    expect(preguntas).toHaveLength(0);
  });

  it('responde 400 PLANTILLA_INVALIDA cuando la plantilla no es texto', async () => {
    const { base, preguntas } = await levantar();
    const respuesta = await enviar(
      rutaPreguntas(base),
      { ...validaPregunta, lenguajes: [{ id: 1, plantillaCodigo: 42 }] },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('PLANTILLA_INVALIDA');
    expect(preguntas).toHaveLength(0);
  });

  it('responde 400 LENGUAJE_NO_PERMITIDO con la forma anterior (lista de números)', async () => {
    const { base } = await levantar();
    const respuesta = await enviar(rutaPreguntas(base), { ...validaPregunta, lenguajes: [1, 3] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('LENGUAJE_NO_PERMITIDO');
  });
});

describe('HU-R1-006 · Registro de caso de prueba (HTTP)', () => {
  it('responde 201 con el caso asociado a la pregunta de la ruta', async () => {
    const { base, casos } = await levantar();
    const respuesta = await enviar(rutaCasos(base), validoCaso, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(201);
    expect(await respuesta.json()).toEqual({ id: 'c-1', orden: 1, idPregunta, ...validoCaso });
    expect(casos).toEqual([{ idPregunta, ...validoCaso }]);
  });

  it('usa entrada vacía cuando se omite', async () => {
    const { base, casos } = await levantar();
    await enviar(rutaCasos(base), { salidaEsperada: 'hola', esOculto: false }, await tokenDe(Rol.Administrador));
    expect(casos[0]?.entrada).toBe('');
  });

  it('responde 401 sin token y 403 a un candidato', async () => {
    const { base, casos } = await levantar();
    expect((await enviar(rutaCasos(base), validoCaso)).status).toBe(401);
    expect((await enviar(rutaCasos(base), validoCaso, await tokenDe(Rol.Candidato))).status).toBe(403);
    expect(casos).toHaveLength(0);
  });

  it('responde 404 PREGUNTA_NO_ENCONTRADA cuando la pregunta no existe', async () => {
    const { base } = await levantar(new PreguntaNoEncontrada());
    const respuesta = await enviar(rutaCasos(base), validoCaso, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(404);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('PREGUNTA_NO_ENCONTRADA');
  });

  it('responde 400 IDENTIFICADOR_INVALIDO cuando el id de la pregunta no es UUID', async () => {
    const { base, casos } = await levantar();
    const respuesta = await enviar(rutaCasos(base, '123'), validoCaso, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).codigo).toBe('IDENTIFICADOR_INVALIDO');
    expect(casos).toHaveLength(0);
  });
});

describe('HU-R1-006 · Salida esperada obligatoria (HTTP)', () => {
  it('responde 400 CAMPOS_OBLIGATORIOS sin salida esperada', async () => {
    const { base, casos } = await levantar();
    const respuesta = await enviar(rutaCasos(base), { entrada: '1', esOculto: false }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as CuerpoError;
    expect(cuerpo.codigo).toBe('CAMPOS_OBLIGATORIOS');
    expect(cuerpo.campos).toEqual(['salidaEsperada']);
    expect(casos).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS cuando esOculto falta o no es booleano', async () => {
    const { base, casos } = await levantar();
    const token = await tokenDe(Rol.Administrador);
    for (const esOculto of [undefined, 'si', 1]) {
      const respuesta = await enviar(rutaCasos(base), { salidaEsperada: '5', esOculto }, token);
      expect(respuesta.status).toBe(400);
      expect(((await respuesta.json()) as CuerpoError).campos).toEqual(['esOculto']);
    }
    expect(casos).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS cuando la entrada no es texto', async () => {
    const { base, casos } = await levantar();
    const respuesta = await enviar(
      rutaCasos(base),
      { ...validoCaso, entrada: 42 },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as CuerpoError).campos).toEqual(['entrada']);
    expect(casos).toHaveLength(0);
  });
});
