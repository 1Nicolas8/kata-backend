import { describe, expect, it, vi } from 'vitest';
import {
  CamposObligatorios,
  ClaveInvalida,
  CorreoInvalido,
  CorreoYaRegistrado,
} from '../domain/errors.js';
import { Rol } from '../domain/roles.js';
import { BcryptPasswordHasher } from '../infrastructure/bcryptPasswordHasher.js';
import type { NuevoUsuario, UsuarioRepository } from './ports.js';
import { registrarUsuario } from './registrarUsuario.js';

const passwordHasher = new BcryptPasswordHasher({ costo: 4 });

function prepararEscenario(duplicado = false) {
  const crear = vi.fn(async (usuario: NuevoUsuario) => {
    if (duplicado) throw new CorreoYaRegistrado();
    return { id: 'u-9', activo: true, ...usuario };
  });
  const usuarioRepository: UsuarioRepository = { buscarPorCorreo: vi.fn(), crear };
  return { crear, dependencies: { usuarioRepository, passwordHasher } };
}

const solicitudValida = {
  nombre: 'Ana Pérez',
  correo: 'ana@ejemplo.com',
  clave: 'ClavePrueba1',
  rol: Rol.Candidato,
};

describe('HU-R1-003 · Registro exitoso', () => {
  it('devuelve el usuario creado sin el hash ni la clave', async () => {
    const { dependencies } = prepararEscenario();
    const resultado = await registrarUsuario(solicitudValida, dependencies);
    expect(resultado).toEqual({
      id: 'u-9',
      nombre: 'Ana Pérez',
      correo: 'ana@ejemplo.com',
      rol: Rol.Candidato,
    });
    expect(JSON.stringify(resultado)).not.toContain('$2');
    expect(JSON.stringify(resultado)).not.toContain('ClavePrueba1');
  });

  it('guarda un hash bcrypt y no la clave en claro', async () => {
    const { dependencies, crear } = prepararEscenario();
    await registrarUsuario(solicitudValida, dependencies);
    const guardado = crear.mock.calls[0]![0];
    expect(guardado.hashClave).toMatch(/^\$2[aby]\$/);
    expect(guardado.hashClave).not.toContain('ClavePrueba1');
    expect(await passwordHasher.verificar('ClavePrueba1', guardado.hashClave)).toBe(true);
    expect(JSON.stringify(guardado)).not.toContain('"ClavePrueba1"');
    expect(guardado).not.toHaveProperty('clave');
  });
});

describe('RN-001 · Política de contraseña', () => {
  it('una clave de menos de 8 caracteres se rechaza con ClaveInvalida y no se guarda nada', async () => {
    const { dependencies, crear } = prepararEscenario();
    const error = await registrarUsuario({ ...solicitudValida, clave: 'Corta1' }, dependencies).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(ClaveInvalida);
    expect(error.message).not.toContain('Corta1');
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('HU-R1-003 · Correo duplicado', () => {
  it('si el repositorio informa duplicado, falla con CorreoYaRegistrado', async () => {
    const { dependencies } = prepararEscenario(true);
    await expect(registrarUsuario(solicitudValida, dependencies)).rejects.toThrow(CorreoYaRegistrado);
  });
});

describe('HU-R1-003 · Formato de datos inválido', () => {
  it.each(['sin-arroba', 'a@b', 'a b@ejemplo.com', '@ejemplo.com', 'ana@'])(
    'el correo "%s" falla con CorreoInvalido y no se guarda nada',
    async (correo) => {
      const { dependencies, crear } = prepararEscenario();
      await expect(registrarUsuario({ ...solicitudValida, correo }, dependencies)).rejects.toThrow(
        CorreoInvalido,
      );
      expect(crear).not.toHaveBeenCalled();
    },
  );
});

describe('HU-R1-003 · Campos obligatorios', () => {
  it.each([
    ['nombre vacío', { nombre: '  ' }, ['nombre']],
    ['correo vacío', { correo: '' }, ['correo']],
    ['clave vacía', { clave: '' }, ['clave']],
    ['todos vacíos', { nombre: '', correo: '', clave: '' }, ['nombre', 'correo', 'clave']],
  ])('%s falla con CamposObligatorios y no se guarda nada', async (_n, cambio, faltantes) => {
    const { dependencies, crear } = prepararEscenario();
    const error = await registrarUsuario({ ...solicitudValida, ...cambio }, dependencies).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect(error.camposFaltantes).toEqual(faltantes);
    expect(crear).not.toHaveBeenCalled();
  });
});

describe('Modelo de datos · Correo sin distinguir mayúsculas', () => {
  it('guarda el correo normalizado (sin espacios y en minúsculas)', async () => {
    const { dependencies, crear } = prepararEscenario();
    const resultado = await registrarUsuario(
      { ...solicitudValida, correo: '  Ana@Ejemplo.COM ' },
      dependencies,
    );
    expect(crear.mock.calls[0]![0].correo).toBe('ana@ejemplo.com');
    expect(resultado.correo).toBe('ana@ejemplo.com');
  });
});

describe('HU-R1-003 · Correo hostil (rendimiento)', () => {
  it('rechaza con CorreoInvalido en menos de 100 ms un correo patológico', async () => {
    const { dependencies } = prepararEscenario();
    const inicio = performance.now();
    await expect(
      registrarUsuario({ ...solicitudValida, correo: 'a@' + 'a.'.repeat(20000) + '@' }, dependencies),
    ).rejects.toThrow(CorreoInvalido);
    expect(performance.now() - inicio).toBeLessThan(100);
  });
});
