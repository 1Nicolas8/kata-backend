export class ValoresNumericosInvalidos extends Error {
  readonly campos: readonly string[];

  constructor(campos: readonly string[]) {
    super(`Los siguientes campos deben ser enteros mayores que cero: ${campos.join(', ')}.`);
    this.name = 'ValoresNumericosInvalidos';
    this.campos = campos;
  }
}

export class NombreAssessmentInvalido extends Error {
  constructor(longitudMaxima: number) {
    super(`El nombre del assessment no puede superar los ${longitudMaxima} caracteres.`);
    this.name = 'NombreAssessmentInvalido';
  }
}
