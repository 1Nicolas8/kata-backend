import { describe, expect, it, vi } from 'vitest';
import { Rol } from '../domain/roles.js';
import { CamposObligatorios, CredencialesInvalidas, CuentaInactiva } from '../domain/errors.js';
import { BcryptPasswordHasher } from '../infrastructure/bcryptPasswordHasher.js';
import { JwtTokenIssuer } from '../infrastructure/jwtTokenIssuer.js';
import { iniciarSesion } from './iniciarSesion.js';
import type { UsuarioRepository, UsuarioRegistrado } from './ports.js';

const passwordHasher = new BcryptPasswordHasher({ costo: 4 });
const tokenIssuer = new JwtTokenIssuer({
  llave: 'llave-de-prueba-con-al-menos-32-bytes!!',
  clock: () => new Date('2030-01-01T10:00:00Z'),
});

async function prepararEscenario(activo = true) {
  const usuario: UsuarioRegistrado = {
    id: 'u-1',
    nombre: 'Usuario Ejemplo',
    correo: 'usuario@ejemplo.com',
    hashClave: await passwordHasher.hashear('ClavePrueba1'),
    rol: Rol.Candidato,
    activo,
  };
  const buscarPorCorreo = vi.fn(async (correo: string) =>
    correo === usuario.correo ? usuario : null,
  );
  const usuarioRepository: UsuarioRepository = {
    buscarPorCorreo,
    crear: vi.fn(),
  };
  return { usuario, buscarPorCorreo, dependencies: { usuarioRepository, passwordHasher, tokenIssuer } };
}

describe('HU-R1-001 · Inicio de sesión exitoso', () => {
  it('devuelve un token y los datos mínimos del usuario', async () => {
    const { dependencies } = await prepararEscenario();
    const resultado = await iniciarSesion(
      { correo: 'usuario@ejemplo.com', clave: 'ClavePrueba1' },
      dependencies,
    );
    expect(resultado.usuario).toEqual({ id: 'u-1', nombre: 'Usuario Ejemplo', rol: Rol.Candidato });
    expect(await tokenIssuer.verificar(resultado.token)).toEqual({ sub: 'u-1', rol: Rol.Candidato });
  });

  it('no expone el hash de la contraseña en el resultado', async () => {
    const { dependencies } = await prepararEscenario();
    const resultado = await iniciarSesion(
      { correo: 'usuario@ejemplo.com', clave: 'ClavePrueba1' },
      dependencies,
    );
    expect(JSON.stringify(resultado)).not.toContain('$2');
  });
});

describe('HU-R1-001 · Credenciales inválidas', () => {
  it('un correo inexistente y una contraseña incorrecta producen exactamente el mismo error', async () => {
    const { dependencies } = await prepararEscenario();
    const correoInexistente = await iniciarSesion(
      { correo: 'nadie@ejemplo.com', clave: 'ClavePrueba1' },
      dependencies,
    ).catch((e) => e);
    const claveIncorrecta = await iniciarSesion(
      { correo: 'usuario@ejemplo.com', clave: 'OtraClave99' },
      dependencies,
    ).catch((e) => e);
    expect(correoInexistente).toBeInstanceOf(CredencialesInvalidas);
    expect(claveIncorrecta).toBeInstanceOf(CredencialesInvalidas);
    expect(correoInexistente.constructor).toBe(claveIncorrecta.constructor);
    expect(correoInexistente.message).toBe(claveIncorrecta.message);
  });

  it('el mensaje no indica cuál dato falló ni incluye la contraseña', async () => {
    const { dependencies } = await prepararEscenario();
    const error = await iniciarSesion(
      { correo: 'usuario@ejemplo.com', clave: 'OtraClave99' },
      dependencies,
    ).catch((e) => e);
    expect(error.message).toBe('Las credenciales son inválidas.');
    expect(error.message).not.toContain('OtraClave99');
  });

  it('con un correo inexistente igualmente se ejecuta una verificación de contraseña', async () => {
    const { dependencies } = await prepararEscenario();
    const verificar = vi.spyOn(passwordHasher, 'verificar');
    await iniciarSesion({ correo: 'nadie@ejemplo.com', clave: 'ClavePrueba1' }, dependencies).catch(
      () => undefined,
    );
    expect(verificar).toHaveBeenCalledTimes(1);
    verificar.mockRestore();
  });
});

describe('HU-R1-001 · Campos obligatorios', () => {
  it.each([
    ['sin correo', { correo: '', clave: 'ClavePrueba1' }, ['correo']],
    ['con correo solo de espacios', { correo: '   ', clave: 'ClavePrueba1' }, ['correo']],
    ['sin contraseña', { correo: 'usuario@ejemplo.com', clave: '' }, ['clave']],
    ['con contraseña solo de espacios', { correo: 'usuario@ejemplo.com', clave: '   ' }, ['clave']],
    ['sin ninguno', { correo: '', clave: '' }, ['correo', 'clave']],
  ])('%s falla con CamposObligatorios y no consulta el repositorio', async (_n, solicitud, faltantes) => {
    const { dependencies, buscarPorCorreo } = await prepararEscenario();
    const error = await iniciarSesion(solicitud, dependencies).catch((e) => e);
    expect(error).toBeInstanceOf(CamposObligatorios);
    expect(error.camposFaltantes).toEqual(faltantes);
    expect(buscarPorCorreo).not.toHaveBeenCalled();
  });
});

describe('Modelo de datos · Correo sin distinguir mayúsculas', () => {
  it('normaliza el correo (sin espacios y en minúsculas) antes de buscar', async () => {
    const { dependencies, buscarPorCorreo } = await prepararEscenario();
    const resultado = await iniciarSesion(
      { correo: '  Usuario@Ejemplo.COM ', clave: 'ClavePrueba1' },
      dependencies,
    );
    expect(buscarPorCorreo).toHaveBeenCalledWith('usuario@ejemplo.com');
    expect(resultado.usuario.id).toBe('u-1');
  });
});

describe('HU-R2-005 · Inicio de sesión con cuenta inactiva', () => {
  it('con contraseña correcta informa CuentaInactiva y no emite token', async () => {
    const { dependencies } = await prepararEscenario(false);
    const emitir = vi.spyOn(tokenIssuer, 'emitir');
    const error = await iniciarSesion(
      { correo: 'usuario@ejemplo.com', clave: 'ClavePrueba1' },
      dependencies,
    ).catch((e) => e);
    expect(error).toBeInstanceOf(CuentaInactiva);
    expect(error.message).toBe('La cuenta está inactiva. Comunícate con el administrador.');
    expect(emitir).not.toHaveBeenCalled();
    emitir.mockRestore();
  });

  it('con contraseña incorrecta no revela que la cuenta existe: CredencialesInvalidas', async () => {
    const { dependencies } = await prepararEscenario(false);
    const error = await iniciarSesion(
      { correo: 'usuario@ejemplo.com', clave: 'OtraClave99' },
      dependencies,
    ).catch((e) => e);
    expect(error).toBeInstanceOf(CredencialesInvalidas);
  });
});

describe('HU-R2-005 · Reactivación de candidato', () => {
  it('una cuenta activa vuelve a iniciar sesión y recibe token', async () => {
    const { dependencies } = await prepararEscenario(true);
    const resultado = await iniciarSesion(
      { correo: 'usuario@ejemplo.com', clave: 'ClavePrueba1' },
      dependencies,
    );
    expect(resultado.token).not.toBe('');
  });
});
