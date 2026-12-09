export class CredencialesInvalidas extends Error {
  constructor() {
    super('Las credenciales son inválidas.');
    this.name = 'CredencialesInvalidas';
  }
}

export class CuentaInactiva extends Error {
  constructor() {
    super('La cuenta está inactiva. Comunícate con el administrador.');
    this.name = 'CuentaInactiva';
  }
}

export class CamposObligatorios extends Error {
  readonly camposFaltantes: readonly string[];

  constructor(camposFaltantes: readonly string[]) {
    super(`Faltan campos obligatorios: ${camposFaltantes.join(', ')}.`);
    this.name = 'CamposObligatorios';
    this.camposFaltantes = camposFaltantes;
  }
}

export class SesionExpirada extends Error {
  constructor() {
    super('La sesión expiró. Inicia sesión nuevamente.');
    this.name = 'SesionExpirada';
  }
}

export class TokenInvalido extends Error {
  constructor() {
    super('El token no es válido.');
    this.name = 'TokenInvalido';
  }
}

export class AccesoDenegado extends Error {
  constructor() {
    super('No cuentas con permisos para realizar esta acción.');
    this.name = 'AccesoDenegado';
  }
}

export class CorreoYaRegistrado extends Error {
  constructor() {
    super('El correo ya está registrado.');
    this.name = 'CorreoYaRegistrado';
  }
}

export class CorreoInvalido extends Error {
  constructor() {
    super('El correo no tiene un formato válido.');
    this.name = 'CorreoInvalido';
  }
}

export class ClaveInvalida extends Error {
  constructor() {
    super('La contraseña debe tener al menos 8 caracteres.');
    this.name = 'ClaveInvalida';
  }
}
