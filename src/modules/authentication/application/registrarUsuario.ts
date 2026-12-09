import { CamposObligatorios, ClaveInvalida, CorreoInvalido } from '../domain/errors.js';
import { esCorreoValido } from '../domain/formatoCorreo.js';
import { validarClave } from '../domain/politicaClave.js';
import type { IdRol } from '../domain/roles.js';
import type { PasswordHasher, UsuarioRepository } from './ports.js';

export interface SolicitudRegistro {
  nombre: string;
  correo: string;
  clave: string;
  rol: IdRol;
}

export interface UsuarioCreado {
  id: string;
  nombre: string;
  correo: string;
  rol: IdRol;
}

export interface RegistroDependencies {
  usuarioRepository: UsuarioRepository;
  passwordHasher: PasswordHasher;
}

export async function registrarUsuario(
  solicitud: SolicitudRegistro,
  dependencies: RegistroDependencies,
): Promise<UsuarioCreado> {
  const nombre = solicitud.nombre.trim();
  const correo = solicitud.correo.trim().toLowerCase();
  const camposFaltantes: string[] = [];
  if (nombre === '') camposFaltantes.push('nombre');
  if (correo === '') camposFaltantes.push('correo');
  if (solicitud.clave.trim() === '') camposFaltantes.push('clave');
  if (camposFaltantes.length > 0) throw new CamposObligatorios(camposFaltantes);

  if (!esCorreoValido(correo)) throw new CorreoInvalido();
  if (!validarClave(solicitud.clave)) throw new ClaveInvalida();

  const { usuarioRepository, passwordHasher } = dependencies;
  const hashClave = await passwordHasher.hashear(solicitud.clave);
  const creado = await usuarioRepository.crear({ nombre, correo, hashClave, rol: solicitud.rol });
  return { id: creado.id, nombre: creado.nombre, correo: creado.correo, rol: creado.rol };
}
