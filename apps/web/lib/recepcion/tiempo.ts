const ZONA = 'America/La_Paz';
// Bolivia no cambia la hora: el día local es UTC-4 todo el año.
const dia = (ms: number) => Math.floor((ms - 4 * 3_600_000) / 86_400_000);

const formato = (opciones: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-BO', { timeZone: ZONA, ...opciones });
const HORA = formato({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const SEMANA = formato({ weekday: 'long' });
const NUMERO = formato({ day: 'numeric' });
const MES = formato({ month: 'long' });

/** "hoy a las 10:00", "mañana, domingo 27, a las 10:00", "lunes 28 a las 11:20". */
export function cuando(iso: string, ahora: number): string {
	const fecha = new Date(iso);
	const hora = HORA.format(fecha);
	const distancia = dia(fecha.getTime()) - dia(ahora);
	const nombre = `${SEMANA.format(fecha)} ${NUMERO.format(fecha)}${Math.abs(distancia) > 6 ? ` de ${MES.format(fecha)}` : ''}`;
	if (distancia === 0) return `hoy a las ${hora}`;
	if (distancia === 1) return `mañana, ${nombre}, a las ${hora}`;
	if (distancia === -1) return `ayer a las ${hora}`;
	return `${nombre} a las ${hora}`;
}

/** Para "antes …": agrega el artículo cuando hace falta. */
export function antesDe(iso: string, ahora: number): string {
	const texto = cuando(iso, ahora);
	return /^(hoy|mañana|ayer)/.test(texto) ? `antes de ${texto}` : `antes del ${texto}`;
}
