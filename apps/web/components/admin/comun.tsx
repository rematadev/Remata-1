'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { bs, centavos } from '@/lib/cobros/mis-cobros';
import { fechaHora } from '@/lib/cobros/fechas';
import { adminDelNavegador, type Accion } from '@/lib/admin/pagos';
import { explicarRechazo } from '@/lib/admin/rechazos';

export const dinero = (monto: number) => bs(centavos(monto));
export const nombreCorto = (nombre: string) => nombre.trim().split(/\s+/)[0];

const diaLaPaz = (ms: number) => Math.floor((ms - 4 * 60 * 60_000) / 86_400_000);

/** «hoy a las 18:00», «el lunes 28 a las 18:00», en hora de La Paz. */
export function cuando(iso: string, ahora: number, union = ' a las ') {
	const [fecha, hora] = fechaHora(iso).split(' a las ');
	const dias = diaLaPaz(Date.parse(iso)) - diaLaPaz(ahora);
	const corta = fecha.split(' de ')[0];
	const mismoMes = new Date(Date.parse(iso) - 4 * 3_600_000).getUTCMonth() === new Date(ahora - 4 * 3_600_000).getUTCMonth();
	const dia = dias === 0 ? 'hoy' : dias === 1 ? 'mañana' : dias === -1 ? 'ayer' : `el ${mismoMes ? corta : fecha}`;
	return `${dia}${union}${hora}`;
}

export function antesDe(iso: string, ahora: number) {
	const c = cuando(iso, ahora, ', ');
	return `antes ${c.startsWith('el ') ? `del ${c.slice(3)}` : `de ${c}`}`;
}

export function duracion(ms: number) {
	const min = Math.floor(Math.abs(ms) / 60_000);
	if (min < 60) return `${min} min`;
	const horas = Math.floor(min / 60);
	return horas < 72 ? `${horas} h` : `${Math.floor(horas / 24)} días`;
}

/** Lo escrito queda si falla; un segundo toque mientras se manda no hace nada. */
export function useAccion({ releer, onEnviando, onFallo }: Envio) {
	const ocupado = useRef(false);
	const [enviando, setEnviando] = useState(false);
	const [error, setError] = useState('');
	const [nota, setNota] = useState('');

	async function enviar(funcion: Accion, args: Record<string, unknown>, listo: (data: Record<string, unknown>) => void) {
		const fuente = adminDelNavegador();
		if (!fuente || ocupado.current) return;
		ocupado.current = true;
		setEnviando(true);
		onEnviando(true);
		setError('');
		setNota('');
		const r = await fuente.accion(funcion, args);
		if (r.ok) listo(r.data);
		else {
			setError(r.error);
			setNota(explicarRechazo(r.codigo));
			onFallo(r.error);
		}
		// Se relee antes de soltar: así el caso no desaparece a mitad del envío.
		await releer();
		onEnviando(false);
		ocupado.current = false;
		setEnviando(false);
	}
	return { enviando, error, nota: error ? nota : '', setError, enviar };
}
export type Envio = { releer(): Promise<void>; onEnviando(v: boolean): void; onFallo(error: string): void };

export function Dialogo({ titulo, ocupado = false, onCerrar, children }: {
	titulo: string; ocupado?: boolean; onCerrar(): void; children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	const id = useId();
	useEffect(() => {
		const antes = document.activeElement as HTMLElement | null;
		const dialogo = ref.current;
		if (dialogo && !dialogo.open) dialogo.showModal();
		return () => {
			dialogo?.close();
			if (antes?.isConnected) antes.focus();
		};
	}, []);
	return (
		<dialog ref={ref} aria-labelledby={id}
			onCancel={(e) => { e.preventDefault(); if (!ocupado) onCerrar(); }}
			// El navegador puede cerrarlo igual con un segundo Escape.
			onClose={() => { if (!ref.current?.open) onCerrar(); }}
			className="mx-auto mb-0 mt-auto max-h-[90dvh] w-full max-w-md overflow-auto rounded-t-3xl bg-white p-5 text-remata-ink backdrop:bg-remata-ink/65 sm:my-auto sm:rounded-3xl">
			<div className="flex flex-col gap-4">
				<h2 id={id} className="text-lg font-bold">{titulo}</h2>
				{children}
			</div>
		</dialog>
	);
}

/** Confirmación con texto obligatorio cuando lleva `etiqueta`. */
export function Confirmar({ titulo, texto, etiqueta, si, ocupado, error, nota, ayuda, children, onCerrar, onSi }: {
	titulo: string; texto?: string; ayuda?: string; children?: ReactNode; etiqueta?: string; si: string; ocupado: boolean; error: string; nota?: string;
	onCerrar(): void; onSi(escrito: string): void;
}) {
	const [escrito, setEscrito] = useState('');
	const [vacio, setVacio] = useState(false);
	const campo = useRef<HTMLTextAreaElement>(null);
	const id = useId();
	return (
		<Dialogo titulo={titulo} ocupado={ocupado} onCerrar={onCerrar}>
			<form noValidate className="flex flex-col gap-4" onSubmit={(e) => {
				e.preventDefault();
				const limpio = escrito.trim();
				if (etiqueta && !limpio) {
					setVacio(true);
					return campo.current?.focus();
				}
				setVacio(false);
				onSi(limpio);
			}}>
				{texto && <p>{texto}</p>}
				{children}
				{etiqueta && (
					<label htmlFor={id} className="flex flex-col gap-1.5 font-bold">
						{etiqueta}
						<textarea id={id} ref={campo} value={escrito} maxLength={500} aria-describedby={ayuda && `${id}-ayuda`} onChange={(e) => { setEscrito(e.target.value); setVacio(false); }}
							className="min-h-24 w-full resize-y rounded-2xl border border-remata-control-outline p-3 font-normal" />
					</label>
				)}
				{ayuda && <p id={`${id}-ayuda`} className="text-sm text-remata-secondary">{ayuda}</p>}
				{(vacio || error) && (
					<p role="alert" className="text-sm font-semibold text-remata-red-live">{vacio ? 'Escribí una explicación antes de seguir.' : error}</p>
				)}
				{!vacio && error && nota && <p className="text-sm">{nota}</p>}
				<button type="submit" className={principal} disabled={ocupado}>{ocupado ? 'Enviando…' : si}</button>
				<button type="button" className={secundario} disabled={ocupado} onClick={onCerrar}>Cancelar</button>
			</form>
		</Dialogo>
	);
}

export function Etiqueta({ fuerte, children }: { fuerte?: boolean; children: ReactNode }) {
	return (
		<span className={`inline-flex w-max max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${fuerte ? 'bg-remata-red-live text-white' : 'bg-remata-surface-soft text-remata-ink'}`}>
			{children}
		</span>
	);
}

export function Cuentas({ filas }: { filas: [string, string][] }) {
	return (
		<dl className="grid gap-1.5">
			{filas.map(([que, cuanto]) => (
				<div key={que} className="flex justify-between gap-4">
					<dt>{que}</dt>
					<dd className="whitespace-nowrap tabular-nums">{cuanto}</dd>
				</div>
			))}
		</dl>
	);
}
