/** Campos de primer nivel de un QR EMV (id, largo, valor); null si está mal formado. */
function campos(contenido: string): Map<string, string> | null {
	const leidos = new Map<string, string>();
	let i = 0;
	while (i < contenido.length) {
		const cabecera = /^(\d{2})(\d{2})$/.exec(contenido.slice(i, i + 4));
		if (!cabecera) return null;
		const [, id, largo] = cabecera;
		const fin = i + 4 + Number(largo);
		if (fin > contenido.length || leidos.has(id)) return null;
		leidos.set(id, contenido.slice(i + 4, fin));
		i = fin;
	}
	return leidos;
}

/** El monto fijo que trae el QR (campo 54). Null si no tiene, o si no es un EMV que se pueda leer. */
export function montoDelQr(contenido: string): string | null {
	if (!contenido.startsWith('000201')) return null;
	const monto = campos(contenido)?.get('54');
	return monto && monto.length <= 13 && /^\d+(\.\d*)?$/.test(monto) ? monto : null;
}
