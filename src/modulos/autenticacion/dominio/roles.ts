export const Rol = {
  Administrador: 1,
  Candidato: 2,
} as const;

export type IdRol = (typeof Rol)[keyof typeof Rol];
