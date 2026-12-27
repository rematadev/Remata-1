'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { leerMisCobros, type Lectura } from '@/lib/cobros/mis-cobros';
import { evidenciaDelNavegador } from '@/lib/evidencia/fuente';
import { crearReloj, sincronizarConServidor } from '@/lib/lives/feed/reloj';
import { RELECTURA_MS } from './usar-mi-qr';

/** Los cobros, al día. Una lectura que falla deja a la vista lo último que se leyó. */
export function useMisCobros(usuarioId: string) {
	const [datos, setDatos] = useState<Lectura | null>(null);
	const [fallo, setFallo] = useState(false);
	const turno = useRef(0);
	// El paso de cada venta se calcula con la hora del servidor.
	const [reloj] = useState(() => crearReloj());

	const releer = useCallback(async () => {
		const mio = ++turno.current;
		const r = await leerMisCobros(usuarioId);
		// Una lectura vieja no pisa a una más nueva.
		if (mio !== turno.current) return;
		if (r) setDatos(r);
		setFallo(!r);
	}, [usuarioId]);

	useEffect(() => {
		void sincronizarConServidor(reloj).then(releer);
		void releer();
		const filtro = `vendedor_id=eq.${usuarioId}`;
		const soltar = evidenciaDelNavegador()?.suscribir(
			[{ tabla: 'cobros', filtro }, { tabla: 'ordenes', filtro }], () => void releer());
		const alVolver = () => { if (document.visibilityState === 'visible') void releer(); };
		const respaldo = setInterval(alVolver, RELECTURA_MS);
		document.addEventListener('visibilitychange', alVolver);
		return () => {
			clearInterval(respaldo);
			document.removeEventListener('visibilitychange', alVolver);
			soltar?.();
		};
	}, [usuarioId, releer, reloj]);

	return { datos, fallo, releer, ahora: reloj.ahora };
}
