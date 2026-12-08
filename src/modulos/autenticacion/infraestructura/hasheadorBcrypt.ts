import bcrypt from 'bcryptjs';
import type { HasheadorClave } from '../aplicacion/puertos.js';

export const COSTO_BCRYPT_POR_DEFECTO = 12;

export class HasheadorBcrypt implements HasheadorClave {
  private readonly costo: number;

  constructor(opciones: { costo?: number } = {}) {
    this.costo = opciones.costo ?? COSTO_BCRYPT_POR_DEFECTO;
  }

  hashear(clave: string): Promise<string> {
    return bcrypt.hash(clave, this.costo);
  }

  async verificar(clave: string, hash: string): Promise<boolean> {
    try {
      return await bcrypt.compare(clave, hash);
    } catch {
      return false;
    }
  }
}
