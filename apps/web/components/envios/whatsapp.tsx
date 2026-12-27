'use client';

import { useCallback, useEffect, useState } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { llamar, type Respuesta } from '@/lib/entrega/rpc';
import { texto } from './piezas';

/** El enlace a la otra persona de la compra. Se monta solo con la entrega habilitada. */
export function WhatsApp({ ordenId, nombre, producto }: { ordenId: string; nombre: string; producto: string }) {
	const [r, setR] = useState<Respuesta>();
	const pedir = useCallback(async () => {
		setR(undefined);
		setR(await llamar('contacto_orden', { p_orden_id: ordenId }));
	}, [ordenId]);
	useEffect(() => void pedir(), [pedir]);

	if (!r) return <p role="status" className={texto}>Buscando el WhatsApp…</p>;
	if (!r.ok) {
		if (r.codigo === 'NO_DISPONIBLE') return null;
		if (r.codigo === 'SIN_TELEFONO') return <p className={texto}>{nombre} no tiene un número para escribirle.</p>;
		return (
			<>
				<p role="alert" className="text-sm font-semibold text-red-700">{r.mensaje}</p>
				<button type="button" className={secundario} onClick={() => void pedir()}>Reintentar</button>
			</>
		);
	}
	const telefono = String(r.data.telefono ?? '').replace(/\D/g, '');
	const mensaje = `Hola ${nombre}, te escribo por “${producto}” de Remata.`;
	return (
		<div className="flex flex-col gap-1">
			<a className={principal} href={`https://wa.me/${telefono}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noopener noreferrer">
				Escribirle por WhatsApp
			</a>
			<p className={texto}>{nombre} también ve tu número.</p>
		</div>
	);
}
