export interface ConfiguracionAdministrador {
  nombre: string;
  correo: string;
  clave: string;
  urlBaseDatos: string;
}

export function leerConfiguracionAdministrador(
  entorno: Record<string, string | undefined>,
): ConfiguracionAdministrador {
  const leer = (variable: string): string => {
    const valor = entorno[variable];
    if (valor === undefined || valor.trim() === '') {
      throw new Error(`Falta la variable de entorno ${variable}.`);
    }
    return valor;
  };
  return {
    nombre: leer('ADMIN_NOMBRE'),
    correo: leer('ADMIN_CORREO'),
    clave: leer('ADMIN_CLAVE'),
    urlBaseDatos: leer('DATABASE_URL'),
  };
}
