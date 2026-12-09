import bcrypt from 'bcryptjs';
import type { PasswordHasher } from '../application/ports.js';

export const COSTO_BCRYPT_POR_DEFECTO = 12;

export class BcryptPasswordHasher implements PasswordHasher {
  private readonly costo: number;

  constructor(options: { costo?: number } = {}) {
    this.costo = options.costo ?? COSTO_BCRYPT_POR_DEFECTO;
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
