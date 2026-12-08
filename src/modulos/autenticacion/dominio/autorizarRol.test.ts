import { describe, expect, it } from 'vitest';
import { AccesoDenegado } from './errores.js';
import { Rol } from './roles.js';
import { autorizarRol } from './autorizarRol.js';

describe('HU-R1-001 · Acceso no autorizado por rol', () => {
  it('niega el acceso a un candidato en una función de administración', () => {
    expect(() => autorizarRol(Rol.Candidato, [Rol.Administrador])).toThrow(AccesoDenegado);
  });

  it('permite el acceso cuando el rol está entre los permitidos', () => {
    expect(() => autorizarRol(Rol.Administrador, [Rol.Administrador])).not.toThrow();
  });

  it('el mensaje de denegación informa que no cuenta con permisos', () => {
    expect(() => autorizarRol(Rol.Candidato, [Rol.Administrador])).toThrow(/permisos/);
  });
});
