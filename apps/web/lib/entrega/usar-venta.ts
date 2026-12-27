'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { evidenciaDelNavegador } from '@/lib/evidencia/fuente';
import { crearReloj, sincronizarConServidor } from '@/lib/lives/feed/reloj';
import { leerVenta, type VentaLeida } from './leer-vendedor';
import { pasoVendedor } from './paso-vendedor';

const RELECTURA_MS = 30_000;
const TIC_MS = 5_000;
const TERMINADOS = ['liberado', 'devuelto', 'cancelada', 'cerrada'];

/** La venta al día, con el paso calculado con la hora del servidor. */
export function useVenta(ordenId: string, usuarioId: string) {
	const [venta, setVenta] = useState<VentaLeida | null>();
	const [fallo, setFallo] = useState(false);
	const [reloj] = useState(() => crearReloj());
	const [ahora, setAhora] = useState<number>();
	const turno = useRef(0);
	const terminada = useRef(false);

	const releer = useCallback(async () => {
		const mio = ++turno.current;
		try {
			const nueva = await leerVenta(ordenId, usuarioId);
			// Una lectura vieja no pisa a una más nueva.
			if (mio !== turno.current) return;
			const instante = reloj.ahora();
			terminada.current = nueva !== null && TERMINADOS.includes(pasoVendedor(nueva, instante).tipo);
			setAhora(instante);
			setVenta(nueva);
			setFallo(false);
		} catch {
			console.error('entrega: no se pudo leer la venta');
			if (mio === turno.current) setFallo(true);
		}
	}, [ordenId, usuarioId, reloj]);

	useEffect(() => {
		// La hora primero: sin ella el paso saldría con el reloj del celular.
		void sincronizarConServidor(reloj).then(releer);
		const soltar = evidenciaDelNavegador()?.suscribir(
			[
				...['envios', 'entregas', 'reclamos', 'cobros'].map((tabla) => ({ tabla, filtro: `orden_id=eq.${ordenId}` })),
				{ tabla: 'ordenes', filtro: `id=eq.${ordenId}` },
			],
			() => void releer(),
		);
		const alVolver = () => {
			if (document.visibilityState === 'visible') void sincronizarConServidor(reloj).then(releer);
		};
		const respaldo = setInterval(() => {
			if (!terminada.current && document.visibilityState === 'visible') void releer();
		}, RELECTURA_MS);
		const tic = setInterval(() => setAhora(reloj.ahora()), TIC_MS);
		document.addEventListener('visibilitychange', alVolver);
		return () => {
			clearInterval(respaldo);
			clearInterval(tic);
			document.removeEventListener('visibilitychange', alVolver);
			soltar?.();
		};
	}, [ordenId, releer, reloj]);

	const paso = venta && ahora !== undefined ? pasoVendedor(venta, ahora) : null;
	return { venta, paso, fallo, releer, ahora };
}
