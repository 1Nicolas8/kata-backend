export class ValoresNumericosInvalidos extends Error {
  readonly campos: readonly string[];

  constructor(campos: readonly string[]) {
    super(`Los siguientes campos deben ser enteros mayores que cero y no superar el máximo permitido: ${campos.join(', ')}.`);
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

export class TituloPreguntaInvalido extends Error {
  constructor(longitudMaxima: number) {
    super(`El título de la pregunta no puede superar los ${longitudMaxima} caracteres.`);
    this.name = 'TituloPreguntaInvalido';
  }
}

export class LenguajeNoPermitido extends Error {
  constructor() {
    super('Alguno de los lenguajes indicados no está soportado.');
    this.name = 'LenguajeNoPermitido';
  }
}

export class IdentificadorInvalido extends Error {
  constructor(campo: string) {
    super(`El identificador ${campo} no tiene un formato válido.`);
    this.name = 'IdentificadorInvalido';
  }
}

export class AssessmentNoEncontrado extends Error {
  constructor() {
    super('El assessment indicado no existe.');
    this.name = 'AssessmentNoEncontrado';
  }
}

export class PreguntaNoEncontrada extends Error {
  constructor() {
    super('La pregunta indicada no existe.');
    this.name = 'PreguntaNoEncontrada';
  }
}

export class LimitePreguntasAlcanzado extends Error {
  constructor(cantidad: number) {
    super(`El assessment ya alcanzó la cantidad de preguntas definida (${cantidad}).`);
    this.name = 'LimitePreguntasAlcanzado';
  }
}

export class CandidatoNoEncontrado extends Error {
  constructor() {
    super('Alguno de los candidatos indicados no existe.');
    this.name = 'CandidatoNoEncontrado';
  }
}

export class AsignacionDuplicada extends Error {
  constructor() {
    super('El assessment ya está asignado a alguno de los candidatos indicados.');
    this.name = 'AsignacionDuplicada';
  }
}

export class AssessmentIncompleto extends Error {
  readonly faltantes: readonly string[];

  constructor(faltantes: readonly string[]) {
    super(`El assessment está incompleto y no puede asignarse: ${faltantes.join(' ')}`);
    this.name = 'AssessmentIncompleto';
    this.faltantes = faltantes;
  }
}

export class PlantillaDemasiadoLarga extends Error {
  constructor(longitudMaxima: number) {
    super(`La plantilla de código no puede superar los ${longitudMaxima} caracteres.`);
    this.name = 'PlantillaDemasiadoLarga';
  }
}

export class PlantillaInvalida extends Error {
  constructor() {
    super('La plantilla de código debe ser un texto.');
    this.name = 'PlantillaInvalida';
  }
}

export class CantidadPreguntasInconsistente extends Error {
  constructor(cantidadPreguntas: number, enviadas: number) {
    super(`La cantidad de preguntas indicada (${cantidadPreguntas}) no coincide con las preguntas enviadas (${enviadas}).`);
    this.name = 'CantidadPreguntasInconsistente';
  }
}

export class PreguntaIncompleta extends Error {
  readonly faltantes: readonly string[];

  constructor(faltantes: readonly string[]) {
    super(`Hay preguntas incompletas: ${faltantes.join(' ')}`);
    this.name = 'PreguntaIncompleta';
    this.faltantes = faltantes;
  }
}
