'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { evidenciaDelNavegador } from '@/lib/evidencia/fuente';
import { NO_DISPONIBLE, secundario } from './comun';

/** Para una venta que se canceló porque no se pagó: el producto nunca salió de manos de quien vende. */
export function VolverAPublicar({ ordenId, republicadoId }: { ordenId: string; republicadoId: string | null }) {
	const router = useRouter();
	const ocupado = useRef(false);
	const [enviando, setEnviando] = useState(false);
	const [error, setError] = useState('');

	if (republicadoId) {
		return <Link href={`/publicar?producto=${republicadoId}` as Route} className={secundario}>Ver el producto sin publicar</Link>;
	}

	async function publicar() {
		if (ocupado.current) return;
		const fuente = evidenciaDelNavegador();
		if (!fuente) return setError(NO_DISPONIBLE.error);
		ocupado.current = true;
		setEnviando(true);
		setError('');
		const r = await fuente.accion('republicar_devuelto', { p_orden_id: ordenId });
		if (r.ok) {
			router.push('/mis-subastas' as Route);
		} else {
			setError(r.error);
		}
		// También si salió bien: en Mis publicaciones ya estás ahí y hay que releer.
		router.refresh();
		ocupado.current = false;
		setEnviando(false);
	}

	return (
		<div className="flex flex-col gap-2">
			<button type="button" className={secundario} disabled={enviando} onClick={() => void publicar()}>Volver a publicar</button>
			{error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
		</div>
	);
}
