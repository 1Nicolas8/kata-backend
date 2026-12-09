import { CamposObligatorios, CredencialesInvalidas } from '../domain/errors.js';
import type { IdRol } from '../domain/roles.js';
import type { TokenIssuer, PasswordHasher, UsuarioRepository } from './ports.js';

// Hash bcrypt (costo 12) de un texto ficticio. Se verifica cuando el correo no existe
// para que el tiempo de respuesta no revele si la cuenta existe.
const HASH_FICTICIO = '$2b$12$YJII1CzL3EPOmheSnOuFqeL/6I023d1EMd9zIDM9qz7X6DgRna6Hi';

export interface SolicitudInicioSesion {
  correo: string;
  clave: string;
}

export interface ResultadoInicioSesion {
  token: string;
  usuario: { id: string; nombre: string; rol: IdRol };
}

export interface IniciarSesionDependencies {
  usuarioRepository: UsuarioRepository;
  passwordHasher: PasswordHasher;
  tokenIssuer: TokenIssuer;
}

export async function iniciarSesion(
  solicitud: SolicitudInicioSesion,
  dependencies: IniciarSesionDependencies,
): Promise<ResultadoInicioSesion> {
  const correo = solicitud.correo.trim().toLowerCase();
  const camposFaltantes: string[] = [];
  if (correo === '') camposFaltantes.push('correo');
  if (solicitud.clave.trim() === '') camposFaltantes.push('clave');
  if (camposFaltantes.length > 0) {
    throw new CamposObligatorios(camposFaltantes);
  }

  const { usuarioRepository, passwordHasher, tokenIssuer } = dependencies;
  const usuario = await usuarioRepository.buscarPorCorreo(correo);
  const claveCorrecta = await passwordHasher.verificar(
    solicitud.clave,
    usuario?.hashClave ?? HASH_FICTICIO,
  );
  if (usuario === null || !claveCorrecta) {
    throw new CredencialesInvalidas();
  }

  const token = await tokenIssuer.emitir({ sub: usuario.id, rol: usuario.rol });
  return { token, usuario: { id: usuario.id, nombre: usuario.nombre, rol: usuario.rol } };
}
