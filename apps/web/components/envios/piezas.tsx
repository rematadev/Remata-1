'use client';

import { useRef, useState } from 'react';
import { secundario } from '@/components/cobros/comun';

export const caja = 'flex flex-col gap-3 rounded-2xl border border-remata-line bg-white p-4';

export function Dato({ principal, detalle }: { principal: string; detalle: string }) {
	return (
		<div className="min-w-0 break-words">
			<p className="font-bold">{principal}</p>
			<p className="text-sm text-remata-secondary">{detalle}</p>
		</div>
	);
}

export function Producto({ titulo, foto, detalle, precio }: { titulo: string; foto?: string; detalle: string; precio: string }) {
	return (
		<div className="flex items-center gap-3">
			<div aria-hidden="true" className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-remata-line/40">
				{foto && <img src={foto} alt="" className="h-full w-full object-cover" />}
			</div>
			<div className="min-w-0 flex-1 break-words"><Dato principal={titulo} detalle={detalle} /></div>
			<p className="shrink-0 whitespace-nowrap font-bold text-remata-accent">{precio}</p>
		</div>
	);
}

export function Direccion({ direccion, detalle }: { direccion: string; detalle: string }) {
	const texto = useRef<HTMLParagraphElement>(null);
	const [aviso, setAviso] = useState('');

	async function copiar() {
		let copiada = false;
		try {
			await navigator.clipboard.writeText(direccion);
			copiada = true;
		} catch {
			// Sin portapapeles: se selecciona el texto y se prueba la copia vieja.
			if (texto.current) window.getSelection()?.selectAllChildren(texto.current);
			copiada = document.execCommand?.('copy') === true;
		}
		setAviso(copiada ? 'Dirección copiada.' : 'No pudimos copiar. Mantené apretada la dirección para copiarla.');
	}

	return (
		<div className={caja}>
			<div className="min-w-0 break-words">
				<p ref={texto} className="select-all font-bold">{direccion}</p>
				<p className="text-sm text-remata-secondary">{detalle}</p>
			</div>
			<button type="button" className={secundario} onClick={() => void copiar()}>Copiar dirección</button>
			<p role="status" className="text-sm font-semibold empty:hidden">{aviso}</p>
		</div>
	);
}
