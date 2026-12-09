export class AsignacionNoEncontrada extends Error {
  constructor() {
    super('La asignación indicada no existe.');
    this.name = 'AsignacionNoEncontrada';
  }
}

export class AssessmentFinalizado extends Error {
  constructor() {
    super('El assessment ya finalizó y no puede resolverse. Consulta tus resultados.');
    this.name = 'AssessmentFinalizado';
  }
}

export class AssessmentNoIniciado extends Error {
  constructor() {
    super('El assessment aún no ha sido iniciado.');
    this.name = 'AssessmentNoIniciado';
  }
}

export class TiempoAgotado extends Error {
  constructor() {
    super('El tiempo del assessment terminó.');
    this.name = 'TiempoAgotado';
  }
}

export class PreguntaNoEncontradaEnAsignacion extends Error {
  constructor() {
    super('La pregunta indicada no pertenece al assessment.');
    this.name = 'PreguntaNoEncontradaEnAsignacion';
  }
}

export class LenguajeNoPermitidoEnPregunta extends Error {
  constructor() {
    super('El lenguaje seleccionado no está permitido para esta pregunta.');
    this.name = 'LenguajeNoPermitidoEnPregunta';
  }
}

export class CodigoVacio extends Error {
  constructor() {
    super('Debes escribir una solución antes de ejecutar o enviar.');
    this.name = 'CodigoVacio';
  }
}

export class CodigoDemasiadoLargo extends Error {
  constructor(readonly maximoCaracteres: number) {
    super(`El código supera el tamaño máximo permitido de ${maximoCaracteres} caracteres.`);
    this.name = 'CodigoDemasiadoLargo';
  }
}

export class PreguntaSinCasos extends Error {
  constructor() {
    super('La pregunta no tiene casos de prueba disponibles.');
    this.name = 'PreguntaSinCasos';
  }
}

export class ConfirmacionRequerida extends Error {
  constructor(readonly preguntasSinResponder: number) {
    super(`Tienes ${preguntasSinResponder} pregunta(s) sin responder. Confirma para finalizar; obtendrán puntaje cero.`);
    this.name = 'ConfirmacionRequerida';
  }
}

export class AssessmentNoFinalizado extends Error {
  constructor() {
    super('Los resultados solo están disponibles cuando el assessment ha finalizado.');
    this.name = 'AssessmentNoFinalizado';
  }
}

export class GrabacionNoAceptada extends Error {
  constructor() {
    super('Debes aceptar el aviso de grabación de la sesión para iniciar el assessment.');
    this.name = 'GrabacionNoAceptada';
  }
}

export class UrlGrabacionInvalida extends Error {
  constructor() {
    super('La URL de la grabación no es válida.');
    this.name = 'UrlGrabacionInvalida';
  }
}
