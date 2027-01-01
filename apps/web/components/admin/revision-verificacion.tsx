'use client';

import { ChevronLeft } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import {
	verificacionesDelNavegador, type AccionVerificacion, type FotoTipo, type Verificacion,
} from '@/lib/admin/verificaciones';
import { explicarRechazo } from '@/lib/admin/rechazos';
import { Confirmar, Dialogo } from './comun';

const CONTROLES = ['El carnet se lee', 'El nombre coincide con el de la cuenta', 'La selfie es de la misma persona'];
const PERMISO_MS = 5 * 60_000;
/** Con estos códigos el pedido ya no está: no queda nada que decidir. */
const VENCIDA = ['YA_DECIDIDA', 'NO_ENCONTRADA'];

export const nombreDe = (v: Verificacion) => `${v.nombre} ${v.apellido}`;

/** Un segundo toque mientras se manda no hace nada; si falla, lo escrito queda. */
export function useDecision({ releer, onVencida }: { releer(): Promise<void>; onVencida(error: string): void }) {
	const ocupado = useRef(false);
	const [enviando, setEnviando] = useState(false);
	const [error, setError] = useState('');
	const [nota, setNota] = useState('');

	async function enviar(funcion: AccionVerificacion, args: Record<string, unknown>, listo: () => void, fallo?: (codigo: string | null) => void) {
		const fuente = verificacionesDelNavegador();
		if (!fuente || ocupado.current) return;
		ocupado.current = true;
		setEnviando(true);
		setError('');
		setNota('');
		const r = await fuente.accion(funcion, args);
		ocupado.current = false;
		setEnviando(false);
		if (r.ok) listo();
		else if (r.codigo && VENCIDA.includes(r.codigo)) onVencida(r.error);
		else {
			setError(r.error);
			setNota(explicarRechazo(r.codigo));
			fallo?.(r.codigo);
			return;
		}
		await releer();
	}
	return { enviando, error, nota: error ? nota : '', setError, enviar };
}

/** URL local que se suelta al ocultar, al reemplazar, al vencer el permiso y al desmontar. */
function useFoto(id: string, tipo: FotoTipo, texto: string, releer: () => Promise<void>) {
	const [foto, setFoto] = useState<{ url: string; vence: number } | null>(null);
	const [abierta, setAbierta] = useState(false);
	const [abriendo, setAbriendo] = useState(false);
	const [error, setError] = useState('');
	const [aviso, setAviso] = useState('');
	const ocupado = useRef(false);
	const url = useRef<string | null>(null);
	const vivo = useRef(true);
	const vencida = `Pasaron los 5 minutos. Abrí «${texto}» de nuevo para verla.`;

	const ocultar = useCallback(() => {
		if (url.current) URL.revokeObjectURL(url.current);
		url.current = null;
		setFoto(null);
	}, []);
	useEffect(() => {
		vivo.current = true;
		return () => { vivo.current = false; ocultar(); };
	}, [ocultar]);

	useEffect(() => {
		if (!foto) return;
		const vencer = () => { ocultar(); setAviso(vencida); };
		const reloj = setTimeout(vencer, foto.vence - Date.now());
		// En segundo plano el reloj puede atrasarse.
		const alVolver = () => { if (Date.now() >= foto.vence) vencer(); };
		document.addEventListener('visibilitychange', alVolver);
		return () => { clearTimeout(reloj); document.removeEventListener('visibilitychange', alVolver); };
	}, [foto, ocultar, vencida]);

	async function abrir() {
		const fuente = verificacionesDelNavegador();
		if (!fuente || ocupado.current) return;
		ocupado.current = true;
		setAbriendo(true);
		setError('');
		setAviso('');
		// Contado desde antes de pedir: no supera el permiso del servidor ni depende de la hora de este equipo.
		const vence = Date.now() + PERMISO_MS;
		const r = await fuente.accion('abrir_foto_verificacion', { p_id: id, p_foto: tipo });
		if (!r.ok) {
			if (vivo.current) setError(r.error);
			if (r.codigo === 'FOTO_NO_DISPONIBLE' || (r.codigo && VENCIDA.includes(r.codigo))) void releer();
		} else {
			const blob = typeof r.data.path === 'string' ? await fuente.bajar(r.data.path) : null;
			if (vivo.current) {
				if (!blob) setError('No pudimos mostrar la foto. Volvé a intentar.');
				else if (Date.now() >= vence) setAviso(vencida);
				else {
					ocultar();
					url.current = URL.createObjectURL(blob);
					setFoto({ url: url.current, vence });
					setAbierta(true);
				}
			}
		}
		ocupado.current = false;
		if (vivo.current) setAbriendo(false);
	}
	return { texto, url: foto?.url ?? null, abierta, abriendo, error, aviso, abrir, ocultar, olvidar: () => setAbierta(false) };
}

function Foto({ foto, persona, className }: { foto: ReturnType<typeof useFoto>; persona: string; className: string }) {
	const { texto, url } = foto;
	const alt = `${texto} de ${persona}`;
	const [ampliada, setAmpliada] = useState<string | null>(null);
	const reabrir = useRef<HTMLButtonElement>(null);
	const id = useId();
	// Si vence mientras está agrandada, el foco no queda perdido.
	useEffect(() => {
		if (!url && ampliada) {
			setAmpliada(null);
			reabrir.current?.focus();
		}
	}, [url, ampliada]);

	return (
		<section aria-labelledby={id} className={`flex min-w-0 flex-col gap-2 ${className}`}>
			<h3 id={id} className="font-bold">{texto}</h3>
			{url && (
				<button type="button" aria-label={`Agrandar ${texto}`} onClick={() => setAmpliada(url)}
					className="min-h-11 w-full overflow-hidden rounded-2xl border border-remata-line bg-remata-surface-soft">
					<img src={url} alt={alt} className="max-h-[60dvh] w-full object-contain" />
				</button>
			)}
			<div className="flex flex-wrap items-center gap-2">
				{url && <button type="button" className={secundario} aria-label={`Ocultar ${texto}`} onClick={foto.ocultar}>Ocultar</button>}
				<button ref={reabrir} type="button" className={secundario} disabled={foto.abriendo}
					aria-label={`${foto.abierta ? 'Abrir de nuevo' : 'Abrir'} ${texto}`} onClick={() => void foto.abrir()}>
					{foto.abierta ? 'Abrir de nuevo' : 'Abrir'}
				</button>
				{foto.abierta && !url && <span className="text-xs">Ya la abriste</span>}
			</div>
			<p aria-live="polite" className="text-sm font-semibold">{foto.abriendo ? 'Abriendo la foto…' : foto.aviso}</p>
			{foto.error && <p role="alert" className="text-sm font-semibold text-remata-red-live">{foto.error}</p>}
			{url && ampliada === url && (
				<Dialogo titulo={alt} onCerrar={() => setAmpliada(null)}>
					<div className="max-h-[65dvh] overflow-auto"><img src={url} alt={alt} className="w-full" /></div>
					<button type="button" className={secundario} onClick={() => setAmpliada(null)}>Cerrar</button>
				</Dialogo>
			)}
		</section>
	);
}

export function RevisionVerificacion({ pedido, fecha, releer, onResuelto, onVolver }: {
	pedido: Verificacion; fecha: string; releer(): Promise<void>; onResuelto(aviso: string): void; onVolver(): void;
}) {
	const persona = nombreDe(pedido);
	const anverso = useFoto(pedido.id, 'anverso', 'Carnet, frente', releer);
	const selfie = useFoto(pedido.id, 'selfie', 'Selfie', releer);
	const reverso = useFoto(pedido.id, 'reverso', 'Carnet, dorso', releer);
	const fotos = [anverso, selfie, reverso];
	const [marcados, setMarcados] = useState<boolean[]>([]);
	const [carnet, setCarnet] = useState('');
	const [rechazando, setRechazando] = useState(false);
	const { enviando, error, nota, setError, enviar } = useDecision({ releer, onVencida: onResuelto });
	const titulo = useRef<HTMLHeadingElement>(null);
	const campo = useRef<HTMLInputElement>(null);
	const id = useId();
	useEffect(() => { titulo.current?.focus(); }, []);

	const falta = [
		fotos.some((f) => !f.abierta) && 'abrir las tres fotos',
		!CONTROLES.every((_, i) => marcados[i]) && 'marcar los tres controles',
		!carnet.trim() && 'escribir el número de carnet',
	].filter(Boolean).join(', ');

	function aprobar() {
		if (falta) return;
		void enviar('aprobar_verificacion', {
			p_id: pedido.id, p_legible: true, p_nombre_coincide: true, p_selfie_coincide: true, p_carnet: carnet,
		}, () => {
			setCarnet('');
			onResuelto(`Aprobaste a ${persona}. Las fotos se van a borrar.`);
		}, (codigo) => {
			if (codigo === 'FALTA_ABRIR') fotos.forEach((f) => f.olvidar());
			if (codigo === 'CARNET_EN_USO' || codigo === 'CARNET_INVALIDO') campo.current?.focus();
		});
	}

	return (
		<section aria-labelledby={`${id}-titulo`} className="flex min-w-0 flex-col gap-4 rounded-2xl border border-remata-line p-4">
			<button type="button" onClick={onVolver} disabled={enviando} className="inline-flex min-h-11 w-max items-center gap-1 text-sm font-bold">
				<ChevronLeft size={20} aria-hidden="true" />Volver a la lista
			</button>
			<div>
				<h2 ref={titulo} id={`${id}-titulo`} tabIndex={-1} className="text-lg font-bold">{persona}</h2>
				<dl className="text-sm text-remata-secondary">
					{[['Nombre', pedido.nombre], ['Apellido', pedido.apellido], ['Usuario', pedido.usuario ? `@${pedido.usuario}` : 'Sin usuario'], ['Enviado', fecha]].map(([que, valor]) => (
						<div key={que} className="flex flex-wrap gap-x-1.5"><dt className="font-bold">{que}:</dt><dd>{valor}</dd></div>
					))}
				</dl>
			</div>

			<div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
				<div className="flex min-w-0 flex-col gap-3">
					<p className="text-sm">Cada foto que abrís queda registrada con tu nombre y se ve por 5 minutos.</p>
					<div className="grid min-w-0 gap-4 sm:grid-cols-2 sm:items-start">
						<Foto foto={anverso} persona={persona} className="" />
						<Foto foto={selfie} persona={persona} className="" />
						<Foto foto={reverso} persona={persona} className="sm:col-span-2" />
					</div>
				</div>

				<form noValidate className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-20" onSubmit={(e) => { e.preventDefault(); aprobar(); }}>
					<fieldset className="min-w-0">
						<legend className="font-bold">Marcá lo que comprobaste</legend>
						{CONTROLES.map((texto, i) => (
							<label key={texto} className="flex min-h-12 items-center gap-3 border-b border-remata-line py-2">
								<input type="checkbox" className="size-5 shrink-0 accent-remata-accent" checked={!!marcados[i]}
									onChange={(e) => { const v = e.target.checked; setMarcados((m) => Object.assign([...m], { [i]: v })); }} />
								{texto}
							</label>
						))}
					</fieldset>
					<div className="flex flex-col gap-1.5">
						<label htmlFor={`${id}-carnet`} className="font-bold">Número de carnet</label>
						<input ref={campo} id={`${id}-carnet`} type="text" value={carnet} autoComplete="off" spellCheck={false} maxLength={30}
							aria-describedby={`${id}-ayuda`} onChange={(e) => { setCarnet(e.target.value); setError(''); }}
							className="min-h-12 w-full min-w-0 rounded-2xl border border-remata-control-outline px-3" />
						<p id={`${id}-ayuda`} className="text-sm text-remata-secondary">
							Escribilo como aparece, con el complemento y con la «E-» si es un carnet de extranjero. No se guarda el número:
							solo una huella para evitar cuentas repetidas.
						</p>
					</div>
					{error && !rechazando && <p role="alert" className="text-sm font-semibold text-remata-red-live">{error}</p>}
					{!rechazando && nota && <p className="text-sm">{nota}</p>}
					<p id={`${id}-falta`} aria-live="polite" className="text-sm text-remata-secondary">{falta && `Para aprobar falta: ${falta}.`}</p>
					<div className="flex flex-wrap gap-2.5">
						<button type="submit" className={`${principal} flex-1 basis-52`} disabled={enviando || !!falta} aria-describedby={`${id}-falta`}>
							Aprobar
						</button>
						<button type="button" className={`${secundario} flex-1 basis-52`} disabled={enviando}
							onClick={() => { setError(''); setRechazando(true); }}>
							Rechazar
						</button>
					</div>
				</form>
			</div>

			{rechazando && (
				<Confirmar titulo="¿Rechazar este pedido?"
					texto={`${persona} va a leer el motivo en su perfil y puede mandar las fotos de nuevo.`}
					etiqueta="Motivo (lo va a leer la persona)" si="Sí, rechazar" ocupado={enviando} error={error} nota={nota}
					onCerrar={() => { setRechazando(false); setError(''); }}
					onSi={(motivo) => void enviar('rechazar_verificacion', { p_id: pedido.id, p_motivo: motivo }, () => {
						setCarnet('');
						onResuelto(`Rechazaste el pedido de ${persona}. Ya puede ver el motivo.`);
					})} />
			)}
		</section>
	);
}
