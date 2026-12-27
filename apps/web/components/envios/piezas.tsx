'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { secundario, titulo as claseTitulo } from '@/components/cobros/comun';

export const caja = 'flex flex-col gap-3 rounded-2xl border border-remata-line bg-white p-4';
export const texto = 'text-sm text-remata-secondary';
export const etiqueta = 'self-start rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800';
export const aviso = 'rounded-2xl border border-remata-line bg-white p-4 text-sm';

export function Encabezado({ h1, children }: { h1: string; children?: ReactNode }) {
	return (
		<div className="flex flex-col gap-1">
			<h1 tabIndex={-1} className={claseTitulo}>{h1}</h1>
			{children && <p className={texto}>{children}</p>}
		</div>
	);
}

export type PasoHecho = { titulo: string; detalle?: ReactNode; hecho?: boolean; ahora?: boolean };

export function Pasos({ pasos }: { pasos: PasoHecho[] }) {
	return (
		<ol className={caja}>
			{pasos.map((p) => (
				<li key={p.titulo} aria-current={p.ahora ? 'step' : undefined} className="min-w-0">
					<p className={p.ahora ? 'font-bold text-remata-accent' : 'font-bold'}>
						{p.hecho && <><span aria-hidden="true">✓ </span><span className="sr-only">Hecho: </span></>}{p.titulo}
					</p>
					{p.detalle && <div className={texto}>{p.detalle}</div>}
				</li>
			))}
		</ol>
	);
}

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

/** La pantalla de una orden: volver, carga, errores y el paso actual. */
export function Marco({ volver, que, datos, fallo, releer, error, children }: {
	volver: { href: string; texto: string }; que: 'la venta' | 'tu compra'; datos: unknown; fallo: boolean;
	releer(): Promise<void>; error: string; children: ReactNode;
}) {
	const caja = useRef<HTMLDivElement>(null);
	const anterior = useRef<string | undefined>(undefined);
	// Al cambiar de paso, el foco va al título nuevo.
	useEffect(() => {
		const h1 = caja.current?.querySelector('h1');
		const actual = h1?.textContent ?? '';
		if (actual && anterior.current !== undefined && anterior.current !== actual) h1!.focus();
		if (actual || anterior.current !== undefined) anterior.current = actual;
	});
	return (
		<main className="container-shell py-6 sm:py-8">
			<div ref={caja} className="mx-auto flex max-w-xl flex-col gap-4 break-words text-remata-ink">
				<Link href={volver.href as Route} className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-remata-accent">← {volver.texto}</Link>
				{fallo && (
					<>
						<p role="alert" className="text-sm font-semibold text-red-700">
							{datos ? `No pudimos actualizar ${que}. Revisá tu conexión.` : `No pudimos cargar ${que}. Revisá tu conexión.`}
						</p>
						<button type="button" className={secundario} onClick={() => void releer()}>Reintentar</button>
					</>
				)}
				{error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
				{datos === undefined && !fallo && <p role="status">Cargando {que}…</p>}
				{datos === null && <p>No pudimos mostrar {que === 'la venta' ? 'esta venta' : 'esta compra'}.</p>}
				{children}
			</div>
		</main>
	);
}
