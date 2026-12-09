export function leerTexto(cuerpo: unknown, campo: string): string | undefined {
  if (typeof cuerpo !== 'object' || cuerpo === null) return undefined;
  const valor = (cuerpo as Record<string, unknown>)[campo];
  return typeof valor === 'string' ? valor : undefined;
}

export function leerNumero(cuerpo: unknown, campo: string): number | undefined {
  if (typeof cuerpo !== 'object' || cuerpo === null) return undefined;
  const valor = (cuerpo as Record<string, unknown>)[campo];
  if (valor === undefined || valor === null) return undefined;
  return typeof valor === 'number' ? valor : Number.NaN;
}

export function leerBooleano(cuerpo: unknown, campo: string): boolean | undefined {
  if (typeof cuerpo !== 'object' || cuerpo === null) return undefined;
  const valor = (cuerpo as Record<string, unknown>)[campo];
  return typeof valor === 'boolean' ? valor : undefined;
}

export function leerLista(cuerpo: unknown, campo: string): readonly unknown[] | undefined {
  if (typeof cuerpo !== 'object' || cuerpo === null) return undefined;
  const valor = (cuerpo as Record<string, unknown>)[campo];
  return Array.isArray(valor) ? valor : undefined;
}

export function leerValor(cuerpo: unknown, campo: string): unknown {
  if (typeof cuerpo !== 'object' || cuerpo === null) return undefined;
  return (cuerpo as Record<string, unknown>)[campo];
}
