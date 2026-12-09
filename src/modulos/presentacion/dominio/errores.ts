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
