export type PuntoEntrega = { dia: number; desde: number; hasta: number; lugar: string };
export type ErroresPuntos = { puntos: (string | undefined)[]; general?: string };

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const MAXIMO_PUNTOS = 14;
export const SIN_PUNTOS = 'Coordinan la entrega por WhatsApp';
export const hora = (h: number) => `${String(h).padStart(2, '0')}:00`;

export const ordenarPuntos = <P extends PuntoEntrega>(puntos: P[]) => [...puntos].sort((a, b) => a.dia - b.dia || a.desde - b.desde);

/** "Sábado, de 10:00 a 12:00". */
export const puntoTexto = ({ dia, desde, hasta }: PuntoEntrega) => `${DIAS[dia - 1]}, de ${hora(desde)} a ${hora(hasta)}`;

/** Una sola línea, para donde no hay lugar. */
export function lineaEntrega(puntos: PuntoEntrega[]) {
	const [p] = puntos;
	if (!p) return SIN_PUNTOS;
	const resto = puntos.length > 1 ? ` y ${puntos.length - 1} más` : '';
	return `Entrega: ${DIAS[p.dia - 1].slice(0, 3).toLowerCase()} ${p.desde} a ${p.hasta} · ${p.lugar}${resto}`;
}

/** Las mismas reglas que `guardar_puntos_entrega`; null si todo está bien. */
export function validarPuntos(puntos: PuntoEntrega[]): ErroresPuntos | null {
	const errores: ErroresPuntos = { puntos: [] };
	const vistos = new Set<string>();
	puntos.forEach((p, i) => {
		const lugar = p.lugar.trim();
		const clave = JSON.stringify([p.dia, p.desde, p.hasta, lugar]);
		if (p.desde >= p.hasta) errores.puntos[i] = '“Hasta” tiene que ser después de “Desde”.';
		else if (lugar.length < 5 || lugar.length > 120) errores.puntos[i] = 'Escribí el lugar, entre 5 y 120 letras.';
		else if (vistos.has(clave)) errores.puntos[i] = 'Ese punto ya está cargado.';
		vistos.add(clave);
	});
	if (puntos.length > MAXIMO_PUNTOS) errores.general = `Podés cargar hasta ${MAXIMO_PUNTOS} puntos.`;
	return errores.general || errores.puntos.some(Boolean) ? errores : null;
}
