import { CamposObligatorios, ClaveInvalida, CorreoInvalido } from '../dominio/errores.js';
import { esCorreoValido } from '../dominio/formatoCorreo.js';
import { validarClave } from '../dominio/politicaClave.js';
import type { IdRol } from '../dominio/roles.js';
import type { HasheadorClave, RepositorioUsuarios } from './puertos.js';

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

export interface DependenciasRegistro {
  repositorioUsuarios: RepositorioUsuarios;
  hasheador: HasheadorClave;
}

export async function registrarUsuario(
  solicitud: SolicitudRegistro,
  dependencias: DependenciasRegistro,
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

  const { repositorioUsuarios, hasheador } = dependencias;
  const hashClave = await hasheador.hashear(solicitud.clave);
  const creado = await repositorioUsuarios.crear({ nombre, correo, hashClave, rol: solicitud.rol });
  return { id: creado.id, nombre: creado.nombre, correo: creado.correo, rol: creado.rol };
}
