// La zona va fija: el servidor y el navegador tienen que escribir lo mismo.
export function fechaBolivia(fecha: string | Date, opciones: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', ...opciones }).format(new Date(fecha));
}
