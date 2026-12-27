export type Franja = { dia: number; desde: number; hasta: number };
export type Bloque = { dias: number[]; desde: number; hasta: number };
export type ConfigEnvios = { direccion: string; paga: 'comprador' | 'vendedor'; retiro: boolean; bloques: Bloque[] };
export type ErroresEnvios = { direccion?: string; bloques: (string | undefined)[]; general?: string };

export const MAXIMO_FRANJAS = 21;

export const aFranjas = (bloques: Bloque[]): Franja[] =>
	bloques.flatMap(({ dias, desde, hasta }) => dias.map((dia) => ({ dia, desde, hasta })))
		.sort((a, b) => a.dia - b.dia || a.desde - b.desde);

export function aBloques(franjas: Franja[]): Bloque[] {
	const bloques = new Map<string, Bloque>();
	for (const { dia, desde, hasta } of [...franjas].sort((a, b) => a.dia - b.dia || a.desde - b.desde)) {
		const clave = `${desde}-${hasta}`;
		const bloque = bloques.get(clave) ?? { dias: [], desde, hasta };
		bloque.dias.push(dia);
		bloques.set(clave, bloque);
	}
	return [...bloques.values()];
}

/** Las mismas reglas que `guardar_envios`; null si todo está bien. */
export function validarEnvios({ direccion, bloques }: ConfigEnvios): ErroresEnvios | null {
	const errores: ErroresEnvios = { bloques: [] };
	const largo = direccion.trim().length;
	if (largo < 1 || largo > 200) errores.direccion = 'Escribí la dirección de retiro, en hasta 200 caracteres.';
	bloques.forEach((b, i) => {
		if (!b.dias.length) errores.bloques[i] = 'Elegí al menos un día.';
		else if (b.desde >= b.hasta) errores.bloques[i] = '“Hasta” tiene que ser después de “Desde”.';
		else if (bloques.slice(0, i).some((a) => a.desde < b.hasta && b.desde < a.hasta && a.dias.some((d) => b.dias.includes(d)))) {
			errores.bloques[i] = 'Se superpone con otro bloque el mismo día.';
		}
	});
	if (aFranjas(bloques).length > MAXIMO_FRANJAS) {
		errores.general = `Podés cargar hasta ${MAXIMO_FRANJAS} horarios en total. Contá un horario por cada día de cada bloque.`;
	}
	return errores.direccion || errores.general || errores.bloques.some(Boolean) ? errores : null;
}
