const ZONA = 'America/La_Paz';
const HORA = new Intl.DateTimeFormat('es-BO', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DIA = new Intl.DateTimeFormat('es-BO', { timeZone: ZONA, weekday: 'long', day: 'numeric' });

export const horaLaPaz = (iso: string | number) => HORA.format(new Date(iso));
const mayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);
/** "lunes 28". */
export const diaLaPaz = (iso: string) => DIA.format(new Date(iso)).replace(',', '');
export const diaTexto = (iso: string) => mayuscula(diaLaPaz(iso));

/** "Lunes 28, de 18:00 a 19:00". */
export const franjaTexto = (inicio: string, fin: string) => `${diaTexto(inicio)}, de ${horaLaPaz(inicio)} a ${horaLaPaz(fin)}`;
/** "Lunes 28, 18:31". */
export const momentoTexto = (iso: string) => `${diaTexto(iso)}, ${horaLaPaz(iso)}`;
