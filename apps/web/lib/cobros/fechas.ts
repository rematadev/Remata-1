// La Paz es UTC-4 todo el año. Las fechas sueltas (AAAA-MM-DD) se manejan como UTC para no correrse.
const DESFASE_MS = 4 * 60 * 60_000;

export const hoyLaPaz = (ahora = new Date()) => new Date(ahora.getTime() - DESFASE_MS).toISOString().slice(0, 10);

/** Como `date + interval` de Postgres: el 31 de enero más un mes es el último de febrero. */
function sumarMeses(fecha: string, meses: number) {
	const [anio, mes, dia] = fecha.split('-').map(Number);
	const ultimo = new Date(Date.UTC(anio, mes + meses, 0)).getUTCDate();
	return new Date(Date.UTC(anio, mes - 1 + meses, Math.min(dia, ultimo))).toISOString().slice(0, 10);
}

export const limitesVencimiento = (hoy: string) => ({ min: sumarMeses(hoy, 1), max: sumarMeses(hoy, 24) });

export function errorVencimiento(fecha: string, hoy: string): string | null {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return 'Escribí la fecha de vencimiento.';
	const { min, max } = limitesVencimiento(hoy);
	if (fecha < min) return 'Ese QR vence en menos de un mes. Creá uno con vencimiento de 2 años.';
	return fecha > max ? 'La fecha no puede pasar de 2 años desde hoy.' : null;
}

export const diasHasta = (fecha: string, hoy: string) => Math.round((Date.parse(fecha) - Date.parse(hoy)) / 86_400_000);

export const fechaLarga = (fecha: string) =>
	new Intl.DateTimeFormat('es-BO', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${fecha}T00:00:00Z`));

export const fechaPapel = (hoy: string) => hoy.split('-').reverse().join('/');

/** "domingo 27 de diciembre a las 16:00", en hora de La Paz. */
export function fechaHora(iso: string) {
	const partes = new Intl.DateTimeFormat('es-BO', {
		timeZone: 'America/La_Paz', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
	}).formatToParts(new Date(iso));
	const de = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value ?? '';
	return `${de('weekday')} ${de('day')} de ${de('month')} a las ${de('hour')}:${de('minute')}`;
}
