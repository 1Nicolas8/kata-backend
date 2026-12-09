import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { crearApp } from '../../../../app.js';
import type { PasswordHasher, UsuarioRepository } from '../../../authentication/application/ports.js';
import { Rol, type IdRol } from '../../../authentication/domain/roles.js';
import { JwtTokenIssuer } from '../../../authentication/infrastructure/jwtTokenIssuer.js';
import type { NuevoAssessment, NuevoAssessmentCompleto, AssessmentRepository } from '../../application/ports.js';

const llave = 'llave-de-prueba-con-al-menos-32-bytes!!';
const tokenIssuer = new JwtTokenIssuer({ llave, clock: () => new Date('2030-01-01T10:00:00Z') });
const usuarioRepository: UsuarioRepository = {
  buscarPorCorreo: async () => null,
  crear: async () => {
    throw new Error('no se usa');
  },
};
const passwordHasher: PasswordHasher = { hashear: async (c) => `hash:${c}`, verificar: async () => false };

const noSeUsa = async (): Promise<never> => {
  throw new Error('no se usa');
};

const servidores: Server[] = [];
async function levantar() {
  const guardados: NuevoAssessment[] = [];
  const completos: NuevoAssessmentCompleto[] = [];
  const assessmentRepository: AssessmentRepository = {
    actualizar: noSeUsa,
    actualizarCompleto: noSeUsa,
    eliminar: noSeUsa,
    cambiarEstado: noSeUsa,
    crear: async (nuevo) => {
      guardados.push(nuevo);
      const { creadoPor: _creadoPor, ...datos } = nuevo;
      return { id: `a-${guardados.length}`, ...datos, activo: true };
    },
    crearCompleto: async (nuevo) => {
      completos.push(nuevo);
      const { creadoPor: _creadoPor, preguntas, ...datos } = nuevo;
      return { id: 'a-c', ...datos, activo: true, preguntas: preguntas.map((_p, i) => ({ id: `p-${i + 1}`, orden: i + 1 })) };
    },
  };
  const app = crearApp({ usuarioRepository, passwordHasher, tokenIssuer: tokenIssuer, assessmentRepository });
  const servidor = await new Promise<Server>((resolver) => {
    const s = app.listen(0, '127.0.0.1', () => resolver(s));
  });
  servidores.push(servidor);
  return { guardados, completos, base: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` };
}
afterEach(async () => {
  await Promise.all(servidores.splice(0).map((s) => new Promise((r) => s.close(r))));
});

const tokenDe = (rol: IdRol, sub = 'u-admin') => tokenIssuer.emitir({ sub, rol });
async function crear(base: string, cuerpo: unknown, token?: string): Promise<Response> {
  return fetch(`${base}/api/administracion/assessments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(cuerpo),
  });
}
const valido = { nombre: 'Evaluación Java', descripcion: 'Lógica', tiempoLimiteMin: 60, cantidadPreguntas: 3 };

describe('HU-R1-004 · Creación de assessment (HTTP)', () => {
  it('responde 201 con el assessment y lo guarda a nombre del administrador de la sesión', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, valido, await tokenDe(Rol.Administrador, 'u-77'));
    expect(respuesta.status).toBe(201);
    expect(await respuesta.json()).toEqual({ id: 'a-1', ...valido, activo: true });
    expect(guardados).toEqual([{ ...valido, creadoPor: 'u-77' }]);
  });

  it('ignora un creadoPor enviado en el cuerpo', async () => {
    const { base, guardados } = await levantar();
    await crear(base, { ...valido, creadoPor: 'otro' }, await tokenDe(Rol.Administrador, 'u-77'));
    expect(guardados[0]?.creadoPor).toBe('u-77');
  });
});

describe('HU-R1-004 · Campos obligatorios (HTTP)', () => {
  it('responde 400 CAMPOS_OBLIGATORIOS listando los campos omitidos', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, { nombre: 'X', tiempoLimiteMin: 10 }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as { codigo: string; campos: string[] };
    expect(cuerpo.codigo).toBe('CAMPOS_OBLIGATORIOS');
    expect(cuerpo.campos).toEqual(['descripcion', 'cantidadPreguntas']);
    expect(guardados).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS con un cuerpo vacío', async () => {
    const { base } = await levantar();
    const respuesta = await crear(base, {}, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { campos: string[] }).campos).toEqual([
      'nombre',
      'descripcion',
      'tiempoLimiteMin',
      'cantidadPreguntas',
    ]);
  });
});

describe('HU-R1-004 · Valores numéricos inválidos (HTTP)', () => {
  it.each([
    ['cero', 0],
    ['negativo', -3],
    ['texto', '10'],
  ])('responde 400 VALORES_NUMERICOS_INVALIDOS con un tiempo límite %s', async (_n, valor) => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, { ...valido, tiempoLimiteMin: valor }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as { codigo: string; campos: string[] };
    expect(cuerpo.codigo).toBe('VALORES_NUMERICOS_INVALIDOS');
    expect(cuerpo.campos).toEqual(['tiempoLimiteMin']);
    expect(guardados).toHaveLength(0);
  });

  it('responde 400 con una cantidad de preguntas menor o igual a cero', async () => {
    const { base } = await levantar();
    const respuesta = await crear(base, { ...valido, cantidadPreguntas: 0 }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { campos: string[] }).campos).toEqual(['cantidadPreguntas']);
  });

  it('responde 400 NOMBRE_INVALIDO con un nombre de más de 150 caracteres', async () => {
    const { base } = await levantar();
    const respuesta = await crear(base, { ...valido, nombre: 'n'.repeat(151) }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('NOMBRE_INVALIDO');
  });
});

describe('HU-R1-001 · Acceso no autorizado por rol (HTTP) aplicado a la creación de assessments', () => {
  it('responde 403 a un candidato y no crea nada', async () => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, valido, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
    expect(guardados).toHaveLength(0);
  });

  it('responde 401 sin token', async () => {
    const { base, guardados } = await levantar();
    expect((await crear(base, valido)).status).toBe(401);
    expect(guardados).toHaveLength(0);
  });
});

describe('HU-R1-004 · Tope de valores numéricos (HTTP)', () => {
  it.each([
    ['tiempo límite 601', { tiempoLimiteMin: 601 }, ['tiempoLimiteMin']],
    ['cantidad de preguntas 51', { cantidadPreguntas: 51 }, ['cantidadPreguntas']],
    ['tiempo límite 40000', { tiempoLimiteMin: 40000 }, ['tiempoLimiteMin']],
  ])('%s responde 400 VALORES_NUMERICOS_INVALIDOS', async (_nombre, cambio, campos) => {
    const { base, guardados } = await levantar();
    const respuesta = await crear(base, { ...valido, ...cambio }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as { codigo: string; campos: string[] };
    expect(cuerpo.codigo).toBe('VALORES_NUMERICOS_INVALIDOS');
    expect(cuerpo.campos).toEqual(campos);
    expect(guardados).toHaveLength(0);
  });

  it('acepta 600 minutos y 50 preguntas', async () => {
    const { base } = await levantar();
    const respuesta = await crear(
      base,
      { ...valido, tiempoLimiteMin: 600, cantidadPreguntas: 50 },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(201);
  });
});

const pregunta = {
  titulo: 'Suma',
  descripcion: 'Suma dos números',
  puntaje: 10,
  lenguajes: [{ id: 1, plantillaCodigo: 'class Main {}' }, { id: 3 }],
  casos: [
    { entrada: '1 2', salidaEsperada: '3', esOculto: false },
    { salidaEsperada: '0', esOculto: true },
  ],
};
const { cantidadPreguntas: _omitida, ...sinCantidad } = valido;

describe('HU-R1-004 · Creación completa del assessment (HTTP)', () => {
  it('responde 201 con el assessment y los ids y orden de sus preguntas, y guarda todo junto', async () => {
    const { base, completos, guardados } = await levantar();
    const respuesta = await crear(
      base,
      { ...sinCantidad, preguntas: [pregunta, { ...pregunta, titulo: 'Resta' }] },
      await tokenDe(Rol.Administrador, 'u-77'),
    );
    expect(respuesta.status).toBe(201);
    expect(await respuesta.json()).toEqual({
      id: 'a-c',
      nombre: valido.nombre,
      descripcion: valido.descripcion,
      tiempoLimiteMin: 60,
      cantidadPreguntas: 2,
      activo: true,
      preguntas: [{ id: 'p-1', orden: 1 }, { id: 'p-2', orden: 2 }],
    });
    expect(guardados).toHaveLength(0);
    expect(completos).toHaveLength(1);
    expect(completos[0]?.creadoPor).toBe('u-77');
    expect(completos[0]?.preguntas[0]).toEqual({
      titulo: 'Suma',
      descripcion: 'Suma dos números',
      puntaje: 10,
      lenguajes: [{ id: 1, plantillaCodigo: 'class Main {}' }, { id: 3, plantillaCodigo: null }],
      casos: [
        { entrada: '1 2', salidaEsperada: '3', esOculto: false },
        { entrada: '', salidaEsperada: '0', esOculto: true },
      ],
    });
  });

  it('responde 400 CANTIDAD_PREGUNTAS_INCONSISTENTE cuando difiere del número de preguntas', async () => {
    const { base, completos } = await levantar();
    const respuesta = await crear(base, { ...valido, cantidadPreguntas: 3, preguntas: [pregunta] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { codigo: string }).codigo).toBe('CANTIDAD_PREGUNTAS_INCONSISTENTE');
    expect(completos).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS con preguntas vacío o que no es una lista', async () => {
    const { base } = await levantar();
    for (const preguntas of [[], 'hola', {}]) {
      const respuesta = await crear(base, { ...sinCantidad, preguntas }, await tokenDe(Rol.Administrador));
      expect(respuesta.status).toBe(400);
      const cuerpo = (await respuesta.json()) as { codigo: string; campos: string[] };
      expect(cuerpo.codigo).toBe('CAMPOS_OBLIGATORIOS');
      expect(cuerpo.campos).toEqual(['preguntas']);
    }
  });

  it('responde 400 CAMPOS_OBLIGATORIOS indicando la posición cuando un elemento no es un objeto o le faltan campos', async () => {
    const { base, completos } = await levantar();
    const respuesta = await crear(base, { ...sinCantidad, preguntas: [pregunta, null] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as { campos: string[] };
    expect(cuerpo.campos).toEqual(['preguntas[1].titulo', 'preguntas[1].descripcion', 'preguntas[1].puntaje']);
    expect(completos).toHaveLength(0);
  });

  it('responde 400 CAMPOS_OBLIGATORIOS cuando la entrada de un caso no es texto', async () => {
    const { base } = await levantar();
    const casos = [{ entrada: 5, salidaEsperada: '3', esOculto: false }, pregunta.casos[1]];
    const respuesta = await crear(base, { ...sinCantidad, preguntas: [{ ...pregunta, casos }] }, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { campos: string[] }).campos).toEqual(['preguntas[0].casos[0].entrada']);
  });

  it('responde 400 PREGUNTA_INCOMPLETA con los faltantes cuando falta un caso visible, uno oculto o un lenguaje', async () => {
    const { base, completos } = await levantar();
    const respuesta = await crear(
      base,
      { ...sinCantidad, preguntas: [pregunta, { ...pregunta, casos: [pregunta.casos[0]], lenguajes: [] }] },
      await tokenDe(Rol.Administrador),
    );
    expect(respuesta.status).toBe(400);
    const cuerpo = (await respuesta.json()) as { codigo: string; faltantes: string[] };
    expect(cuerpo.codigo).toBe('PREGUNTA_INCOMPLETA');
    expect(cuerpo.faltantes).toEqual([
      'La pregunta 2 no tiene casos de prueba ocultos.',
      'La pregunta 2 no tiene lenguajes.',
    ]);
    expect(completos).toHaveLength(0);
  });

  it('responde 400 con los errores de plantilla y de lenguaje de una pregunta anidada y no guarda nada', async () => {
    const { base, completos } = await levantar();
    const probar = async (lenguajes: unknown) => {
      const respuesta = await crear(base, { ...sinCantidad, preguntas: [{ ...pregunta, lenguajes }] }, await tokenDe(Rol.Administrador));
      expect(respuesta.status).toBe(400);
      return ((await respuesta.json()) as { codigo: string }).codigo;
    };
    expect(await probar([{ id: 1, plantillaCodigo: 'a'.repeat(20001) }])).toBe('PLANTILLA_DEMASIADO_LARGA');
    expect(await probar([{ id: 1, plantillaCodigo: 3 }])).toBe('PLANTILLA_INVALIDA');
    expect(await probar([{ id: 9 }])).toBe('LENGUAJE_NO_PERMITIDO');
    expect(completos).toHaveLength(0);
  });

  it('sin preguntas conserva el comportamiento anterior y exige cantidadPreguntas', async () => {
    const { base, completos, guardados } = await levantar();
    const respuesta = await crear(base, sinCantidad, await tokenDe(Rol.Administrador));
    expect(respuesta.status).toBe(400);
    expect(((await respuesta.json()) as { campos: string[] }).campos).toEqual(['cantidadPreguntas']);
    expect((await crear(base, valido, await tokenDe(Rol.Administrador))).status).toBe(201);
    expect(guardados).toHaveLength(1);
    expect(completos).toHaveLength(0);
  });

  it('responde 403 a un candidato', async () => {
    const { base, completos } = await levantar();
    const respuesta = await crear(base, { ...sinCantidad, preguntas: [pregunta] }, await tokenDe(Rol.Candidato));
    expect(respuesta.status).toBe(403);
    expect(completos).toHaveLength(0);
  });
});
