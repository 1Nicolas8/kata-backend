import { describe, expect, it } from 'vitest';
import { leerConfiguracionAdministrador } from './configuracionAdministrador.js';

const entorno = {
  ADMIN_NOMBRE: 'Admin Ejemplo',
  ADMIN_CORREO: 'admin@ejemplo.com',
  ADMIN_CLAVE: 'ClavePrueba1',
  DATABASE_URL: 'postgresql://usuario@servidor/base',
};

describe('HU-R1-003 · Script de creación del administrador', () => {
  it('con todas las variables presentes devuelve los valores', () => {
    expect(leerConfiguracionAdministrador(entorno)).toEqual({
      nombre: 'Admin Ejemplo',
      correo: 'admin@ejemplo.com',
      clave: 'ClavePrueba1',
      urlBaseDatos: 'postgresql://usuario@servidor/base',
    });
  });

  it.each(['ADMIN_NOMBRE', 'ADMIN_CORREO', 'ADMIN_CLAVE', 'DATABASE_URL'])(
    'si falta %s falla nombrándola',
    (variable) => {
      const incompleto: Record<string, string | undefined> = { ...entorno };
      delete incompleto[variable];
      expect(() => leerConfiguracionAdministrador(incompleto)).toThrow(variable);
    },
  );

  it('una variable vacía cuenta como faltante y el error no incluye la clave', () => {
    const intento = () => leerConfiguracionAdministrador({ ...entorno, ADMIN_NOMBRE: '  ' });
    expect(intento).toThrow('ADMIN_NOMBRE');
    expect(intento).not.toThrow('ClavePrueba1');
  });
});
