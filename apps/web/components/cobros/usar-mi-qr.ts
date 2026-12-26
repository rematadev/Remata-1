'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fuenteDelNavegador, type Fallo, type MiQr } from '@/lib/cobros/fuente';
import { NO_DISPONIBLE } from './comun';

export const RELECTURA_MS = 30_000;

/** El estado del QR, al día: Realtime, relectura de respaldo y al volver a la pestaña. */
export function useMiQr(usuarioId: string) {
	const [datos, setDatos] = useState<MiQr | null>(null);
	const [fallo, setFallo] = useState<Pick<Fallo, 'codigo' | 'error'> | null>(null);
	const turno = useRef(0);

	const releer = useCallback(async () => {
		const fuente = fuenteDelNavegador();
		if (!fuente) return setFallo(NO_DISPONIBLE);
		const mio = ++turno.current;
		const r = await fuente.leer();
		// Una lectura vieja no pisa a una más nueva.
		if (mio !== turno.current) return;
		if (r.ok) setDatos(r.datos);
		setFallo(r.ok ? null : r);
	}, []);

	useEffect(() => {
		void releer();
		const soltar = fuenteDelNavegador()?.suscribir(usuarioId, () => void releer());
		const alVolver = () => { if (document.visibilityState === 'visible') void releer(); };
		const respaldo = setInterval(alVolver, RELECTURA_MS);
		document.addEventListener('visibilitychange', alVolver);
		return () => {
			clearInterval(respaldo);
			document.removeEventListener('visibilitychange', alVolver);
			soltar?.();
		};
	}, [usuarioId, releer]);

	return { datos, fallo, releer };
}
