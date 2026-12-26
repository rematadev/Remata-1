'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { evidenciaDelNavegador } from '@/lib/evidencia/fuente';
import { crearReloj, sincronizarConServidor } from '@/lib/lives/feed/reloj';
import type { ClientePagos } from '@/lib/pagos/base';
import { leerCompra, type Compra } from '@/lib/recepcion/leer';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

const RELECTURA_MS = 30_000;

/** La compra al día: Realtime, relectura de respaldo y al volver a la pestaña. */
export function useRecepcion(ordenId: string, usuarioId: string) {
	const router = useRouter();
	const [compra, setCompra] = useState<Compra | null>();
	const [fallo, setFallo] = useState(false);
	// La hora es la del servidor y solo se usa con datos ya leídos en el navegador.
	const [reloj] = useState(() => crearReloj());
	const turno = useRef(0);
	const fase = useRef<string | undefined>(undefined);

	const releer = useCallback(async () => {
		const cliente = createBrowserSupabaseClient();
		if (!cliente) return setFallo(true);
		const mio = ++turno.current;
		try {
			const nueva = await leerCompra(cliente as unknown as ClientePagos, ordenId);
			// Una lectura vieja no pisa a una más nueva.
			if (mio !== turno.current) return;
			setCompra(nueva);
			setFallo(false);
			const clave = nueva ? `${nueva.fase}${nueva.devuelta}${nueva.acordado?.horario ?? ''}` : '';
			// La página que rodea (insignias y bloques) también tiene que actualizarse.
			if (fase.current !== undefined && fase.current !== clave) router.refresh();
			fase.current = clave;
		} catch (error) {
			console.error('recepción: no se pudo leer la compra', error instanceof Error ? error.message : error);
			if (mio === turno.current) setFallo(true);
		}
	}, [ordenId, router]);

	useEffect(() => {
		void sincronizarConServidor(reloj).then(releer);
		void releer();
		const porOrden = ['entregas', 'reclamos', 'reclamo_agregados', 'resoluciones'].map((tabla) => ({ tabla, filtro: `orden_id=eq.${ordenId}` }));
		const soltar = evidenciaDelNavegador()?.suscribir(
			[...porOrden, { tabla: 'ordenes', filtro: `id=eq.${ordenId}` }, { tabla: 'pagos', filtro: `comprador_id=eq.${usuarioId}` }],
			() => void releer(),
		);
		const alVolver = () => { if (document.visibilityState === 'visible') void releer(); };
		const respaldo = setInterval(alVolver, RELECTURA_MS);
		document.addEventListener('visibilitychange', alVolver);
		return () => {
			clearInterval(respaldo);
			document.removeEventListener('visibilitychange', alVolver);
			soltar?.();
		};
	}, [ordenId, usuarioId, releer, reloj]);

	return { compra, fallo, releer, ahora: reloj.ahora };
}
