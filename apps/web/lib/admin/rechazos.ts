/** Aclaración para los rechazos por ser parte o por haber alguien del equipo. */
export function explicarRechazo(codigo: string | null | undefined): string {
  if (codigo === 'ES_PROPIA') return 'Es algo tuyo: lo tiene que resolver otra persona del equipo.';
  if (codigo === 'NO_AUTORIZADO') {
    return 'Si es algo tuyo, lo tiene que resolver otra persona. Si participa alguien del equipo, lo tiene que resolver el Dueño.';
  }
  return '';
}
