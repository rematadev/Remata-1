'use client';

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { SelectorFotos } from '@/components/evidencia/selector-fotos';
import { useFotos, type Fotos } from '@/components/evidencia/use-fotos';
import type { Cobro } from '@/lib/cobros/mis-cobros';
import { evidenciaDelNavegador, type AccionOrden } from '@/lib/evidencia/fuente';
import { NO_DISPONIBLE, principal, secundario } from './comun';

type Envio = {
	usuarioId: string;
	ordenId: string;
	onCerrar(): void;
	onEnviado(datos: Record<string, unknown>): void;
	releer(): Promise<void>;
};

function Dialogo({ titulo, ocupado, onCerrar, children }: { titulo: string; ocupado: boolean; onCerrar(): void; children: ReactNode }) {
	const ref = useRef<HTMLDialogElement>(null);
	const id = useId();
	useEffect(() => {
		const dialogo = ref.current;
		if (!dialogo || dialogo.open) return;
		if (typeof dialogo.showModal === 'function') dialogo.showModal();
		else dialogo.setAttribute('open', '');
		return () => dialogo.close?.();
	}, []);
	return (
		<dialog ref={ref} aria-labelledby={id}
			onCancel={(e) => { e.preventDefault(); if (!ocupado) onCerrar(); }}
			// El navegador puede cerrarlo igual con un segundo Escape.
			onClose={() => { if (!ref.current?.open) onCerrar(); }}
			className="mx-auto mb-0 mt-auto max-h-[90dvh] w-full max-w-md overflow-auto rounded-t-3xl bg-white p-5 text-remata-ink backdrop:bg-remata-ink/60 sm:my-auto sm:rounded-3xl">
			<h2 id={id} className="mb-3 text-lg font-bold">{titulo}</h2>
			{children}
		</dialog>
	);
}

/** Sube las fotos y llama a la base. Un fallo no borra nada: las fotos ya subidas se reutilizan. */
function useEnvio(fotos: Fotos, { usuarioId, ordenId, onEnviado, releer }: Envio) {
	const ocupado = useRef(false);
	const [enviando, setEnviando] = useState(false);
	const [progreso, setProgreso] = useState('');
	const [error, setError] = useState('');

	async function enviar(funcion: AccionOrden, args: (rutas: string[]) => Record<string, unknown>) {
		if (ocupado.current) return;
		const fuente = evidenciaDelNavegador();
		if (!fuente) return setError(NO_DISPONIBLE.error);
		ocupado.current = true;
		setEnviando(true);
		setError('');
		const subidas = await fotos.subir(fuente, usuarioId, ordenId, setProgreso);
		setProgreso(subidas.ok ? 'Enviando…' : '');
		const r = subidas.ok ? await fuente.accion(funcion, { p_orden_id: ordenId, ...args(subidas.rutas) }) : subidas;
		setProgreso('');
		if (!r.ok) {
			if (r.codigo === 'FOTO_INVALIDA') fotos.olvidarSubidas();
			await releer();
			setError(r.error);
		} else {
			await releer();
			onEnviado(r.data);
		}
		ocupado.current = false;
		setEnviando(false);
	}
	return { enviando, progreso, error, setError, enviar };
}

function Pie({ envio, motivo, boton, bloqueado, onCerrar }: {
	envio: ReturnType<typeof useEnvio>; motivo: string | null; boton: string; bloqueado: boolean; onCerrar(): void;
}) {
	return (
		<>
			{/* Si la base ya dijo lo mismo, no se repite. */}
			<p className="text-sm font-semibold empty:hidden" aria-live="polite">{!envio.enviando && motivo !== envio.error ? motivo : ''}</p>
			<p className="text-sm font-medium empty:hidden" aria-live="polite">{envio.progreso}</p>
			{envio.error && <p role="alert" className="text-sm font-semibold text-red-700">{envio.error}</p>}
			<button type="submit" className={principal} disabled={envio.enviando || bloqueado || Boolean(motivo)}>{boton}</button>
			<button type="button" className={secundario} disabled={envio.enviando} onClick={onCerrar}>Cancelar</button>
		</>
	);
}

function porQueNoEntregar(cobro: Cobro | undefined) {
	if (!cobro) return 'Esta venta cambió. Cerrá y revisá tus cobros.';
	if (cobro.entrega) return 'La entrega ya está registrada.';
	if (cobro.reclamo) return 'Hay un reclamo. Ya no podés registrar la entrega.';
	if (cobro.estado !== 'retenido') return 'Esta venta ya está cerrada.';
	return ['pago_confirmado', 'en_camino'].includes(cobro.ordenEstado) ? null : 'Primero coordiná la entrega.';
}

export function FormularioEntrega({ cobro, ...envioDatos }: Envio & { cobro: Cobro | undefined }) {
	const fotos = useFotos(1);
	const envio = useEnvio(fotos, envioDatos);
	const [falta, setFalta] = useState(false);
	const idFoto = useId();

	function alEnviar(e: FormEvent) {
		e.preventDefault();
		setFalta(!fotos.fotos.length);
		if (!fotos.fotos.length) return document.getElementById(idFoto)?.focus();
		void envio.enviar('registrar_entrega', ([ruta]) => ({ p_foto_path: ruta }));
	}

	return (
		<Dialogo titulo="Registrar la entrega" ocupado={envio.enviando} onCerrar={envioDatos.onCerrar}>
			<form className="flex flex-col gap-3" onSubmit={alEnviar} noValidate>
				<p className="text-sm">
					Sacá una foto del producto entregado, que se vea bien.{' '}
					{cobro ? cobro.comprador.split(' ')[0] : 'El comprador'} la va a ver y tiene 24 horas para confirmar o reclamar.
				</p>
				<SelectorFotos fotos={fotos} id={idFoto} etiqueta="Foto de la entrega" bloqueado={envio.enviando} />
				{falta && !fotos.fotos.length && (
					<p role="alert" className="text-sm font-semibold text-red-700">Falta la foto. Sin ella no podemos registrar la entrega.</p>
				)}
				<Pie envio={envio} motivo={porQueNoEntregar(cobro)} boton="Ya lo entregué" bloqueado={fotos.preparando} onCerrar={envioDatos.onCerrar} />
			</form>
		</Dialogo>
	);
}

function porQueNoRepublicar(cobro: Cobro | undefined) {
	if (cobro?.estado !== 'devuelto') return 'Esta venta cambió. Cerrá y revisá tus cobros.';
	return cobro.republicado ? 'Ya lo volviste a publicar.' : null;
}

export function FormularioRepublicar({ cobro, ...envioDatos }: Envio & { cobro: Cobro | undefined }) {
	const envio = useEnvio(useFotos(1), envioDatos);
	return (
		<Dialogo titulo="¿Ya tenés el producto de vuelta?" ocupado={envio.enviando} onCerrar={envioDatos.onCerrar}>
			<form className="flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); void envio.enviar('republicar_devuelto', () => ({})); }}>
				<p className="break-words text-sm">
					Confirmalo solo si <b>{cobro?.titulo ?? 'el producto'}</b> está con vos. Queda en “Sin publicar”: revisá la descripción y el estado antes de subastarlo.
				</p>
				<Pie envio={envio} motivo={porQueNoRepublicar(cobro)} boton="Sí, ya lo tengo" bloqueado={false} onCerrar={envioDatos.onCerrar} />
			</form>
		</Dialogo>
	);
}

function porQueNoResponder(cobro: Cobro | undefined) {
	const reclamo = cobro?.reclamo;
	if (!reclamo) return 'Esta venta cambió. Cerrá y revisá tus cobros.';
	if (reclamo.version_en) return 'Ya mandaste tu versión.';
	if (reclamo.estado !== 'abierto' || cobro.estado !== 'frenado') return 'El reclamo ya se cerró.';
	return Date.now() >= Date.parse(reclamo.vendedor_vence_en) ? 'Pasó tu plazo para responder.' : null;
}

export function FormularioVersion({ cobro, ...envioDatos }: Envio & { cobro: Cobro | undefined }) {
	const fotos = useFotos(5);
	const envio = useEnvio(fotos, envioDatos);
	const [texto, setTexto] = useState('');
	const [falta, setFalta] = useState(false);
	const idFoto = useId();
	const idTexto = useId();

	function alEnviar(e: FormEvent) {
		e.preventDefault();
		setFalta(!texto.trim());
		if (!texto.trim()) return document.getElementById(idTexto)?.focus();
		void envio.enviar('responder_reclamo', (rutas) => ({ p_texto: texto, p_fotos: rutas }));
	}

	return (
		<Dialogo titulo="Tu versión" ocupado={envio.enviando} onCerrar={envioDatos.onCerrar}>
			<form className="flex flex-col gap-3" onSubmit={alEnviar} noValidate>
				{cobro?.reclamo && <p className="break-words text-sm">“{cobro.reclamo.texto}”</p>}
				<p className="text-sm text-remata-secondary">La podés mandar una sola vez.</p>
				<label htmlFor={idTexto} className="font-bold">Contanos qué pasó</label>
				<textarea id={idTexto} value={texto} maxLength={1000} rows={4} readOnly={envio.enviando}
					onChange={(e) => setTexto(e.target.value)}
					className="w-full rounded-xl border border-remata-control-outline bg-white p-3" />
				{falta && !texto.trim() && (
					<p role="alert" className="text-sm font-semibold text-red-700">Contanos qué pasó, aunque sea en una frase.</p>
				)}
				<SelectorFotos fotos={fotos} id={idFoto} etiqueta="Tu foto" bloqueado={envio.enviando} />
				<Pie envio={envio} motivo={porQueNoResponder(cobro)} boton="Enviar" bloqueado={fotos.preparando} onCerrar={envioDatos.onCerrar} />
			</form>
		</Dialogo>
	);
}
