export interface ServerConfig {
  puerto: number;
  urlBaseDatos: string;
  llaveJwt: string;
  docsHabilitados: boolean;
}

export function readServerConfig(
  entorno: Record<string, string | undefined>,
): ServerConfig {
  const leer = (variable: string): string => {
    const valor = entorno[variable];
    if (valor === undefined || valor.trim() === '') {
      throw new Error(`Falta la variable de entorno ${variable}.`);
    }
    return valor;
  };
  const textoPuerto = leer('PUERTO');
  const puerto = Number(textoPuerto);
  if (!Number.isInteger(puerto) || puerto < 0 || puerto > 65535) {
    throw new Error('La variable de entorno PUERTO debe ser un número de puerto válido.');
  }
  const docs = entorno['DOCS_HABILITADOS']?.trim().toLowerCase();
  return {
    puerto,
    urlBaseDatos: leer('DATABASE_URL'),
    llaveJwt: leer('LLAVE_JWT'),
    docsHabilitados: docs !== 'false',
  };
}
