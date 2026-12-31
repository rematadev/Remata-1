'use client';

import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { secundario } from '@/components/cobros/comun';
import { TOPE_LISTA, verificacionesDelNavegador, type Verificacion } from '@/lib/admin/verificaciones';
import { fechaBolivia } from '@/lib/fechas';
import { Confirmar } from './comun';
import { nombreDe, RevisionVerificacion, useDecision } from './revision-verificacion';

type Datos = { pendientes: Verificacion[]; verificadas: Verificacion[] };

const fecha = (iso: string) => fechaBolivia(iso, { dateStyle: 'long', timeStyle: 'short' });

/** Una lectura que falla deja a la vista lo último que se leyó. */
function useListas() {
	const [datos, setDatos] = useState<Datos | null>(null);
	const [fallo, setFallo] = useState('');
	const turno = useRef(0);

	const releer = useCallback(async () => {
		const fuente = verificacionesDelNavegador();
		if (!fuente) return setFallo('Las verificaciones no están disponibles en este entorno.');
		const mio = ++turno.current;
		const r = await fuente.leer();
		if (mio !== turno.current) return;
		if (r.ok) setDatos({ pendientes: r.pendientes, verificadas: r.verificadas });
		setFallo(r.ok ? '' : r.error);
	}, []);

	useEffect(() => { void releer(); }, [releer]);
	return { datos, fallo, releer };
}

function Quitar({ persona, releer, onCerrar, onListo }: {
	persona: Verificacion; releer(): Promise<void>; onCerrar(): void; onListo(aviso: string): void;
}) {
	const { enviando, error, enviar } = useDecision({ releer, onVencida: onListo });
	return (
		<Confirmar titulo={`¿Quitar el Verificado a ${nombreDe(persona)}?`}
			texto="Su cuenta deja de mostrar «Verificado». La persona va a leer el motivo."
			etiqueta="Motivo (lo va a leer la persona)" si="Sí, quitar" ocupado={enviando} error={error} onCerrar={onCerrar}
			onSi={(motivo) => void enviar('quitar_verificacion', { p_usuario_id: persona.usuario_id, p_motivo: motivo },
				() => onListo(`Quitaste el Verificado a ${nombreDe(persona)}.`))} />
	);
}

function Lista({ id, titulo, vacia, filas, mas, children }: {
	id: string; titulo: string; vacia: string; filas: Verificacion[]; mas: string;
	children(v: Verificacion): React.ReactNode;
}) {
	return (
		<section aria-labelledby={id} className="min-w-0">
			<h2 id={id} className="mb-2 text-lg font-bold">{titulo} · {filas.length}</h2>
			{filas.length >= TOPE_LISTA && <p className="mb-2 text-sm font-semibold">Se muestran {TOPE_LISTA}, el máximo: {mas}</p>}
			{!filas.length && <p className="text-sm text-remata-secondary">{vacia}</p>}
			<ul>
				{filas.map((v) => (
					<li key={v.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-remata-line py-3">
						{children(v)}
					</li>
				))}
			</ul>
		</section>
	);
}

export function PanelVerificaciones() {
	const { datos, fallo, releer } = useListas();
	// Una copia: una relectura no desmonta lo que se está revisando.
	const [elegida, setElegida] = useState<Verificacion | null>(null);
	const [quitando, setQuitando] = useState<Verificacion | null>(null);
	const [aviso, setAviso] = useState('');
	const avisoRef = useRef<HTMLParagraphElement>(null);
	const volverA = useRef<string | null>(null);
	const enfocarAviso = useRef(false);

	useEffect(() => {
		if (elegida || quitando) return;
		if (enfocarAviso.current) {
			enfocarAviso.current = false;
			avisoRef.current?.focus();
		} else if (volverA.current) {
			document.getElementById(`revisar-${volverA.current}`)?.focus();
		}
		volverA.current = null;
	}, [elegida, quitando]);

	function resuelto(texto: string) {
		enfocarAviso.current = true;
		setElegida(null);
		setQuitando(null);
		setAviso(texto);
	}

	const persona = (v: Verificacion, cuando: string) => (
		<div className="min-w-0 flex-1 basis-52">
			<b>{nombreDe(v)}</b>
			<p className="text-sm text-remata-secondary">{v.usuario ? `@${v.usuario}` : 'Sin usuario'} · {cuando}</p>
		</div>
	);

	return (
		<main className={`container-shell ${elegida ? 'max-w-6xl' : 'max-w-3xl'} flex flex-col gap-4 py-6 text-remata-ink [overflow-wrap:anywhere]`}>
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="text-2xl font-bold">Verificaciones</h1>
				<Link href="/admin" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold">
					<ChevronLeft size={20} aria-hidden="true" />Administración
				</Link>
			</header>

			<p ref={avisoRef} role="status" tabIndex={-1} className={aviso ? 'rounded-2xl bg-remata-surface-muted px-4 py-3 font-semibold' : 'sr-only'}>
				{aviso}
			</p>
			{fallo && (
				<div className="flex flex-col gap-2">
					<p role="alert" className="font-semibold text-remata-red-live">{fallo}</p>
					<button type="button" className={secundario} onClick={() => void releer()}>Reintentar</button>
				</div>
			)}
			{!datos && !fallo && <p role="status">Cargando las verificaciones…</p>}

			{elegida ? (
				<RevisionVerificacion key={elegida.id} pedido={elegida} fecha={fecha(elegida.enviado_en)} releer={releer}
					onResuelto={resuelto} onVolver={() => { volverA.current = elegida.id; setElegida(null); }} />
			) : datos && (
				<>
					<Lista id="por-revisar" titulo="Por revisar" vacia="No queda nada para revisar." filas={datos.pendientes}
						mas="hay que resolver estas para ver las siguientes.">
						{(v) => (
							<>
								{persona(v, `Enviado el ${fecha(v.enviado_en)}`)}
								{v.es_propia ? <p className="basis-full text-sm font-semibold">Es tu pedido: lo tiene que revisar otra persona.</p> : (
									<button type="button" id={`revisar-${v.id}`} className={secundario} aria-label={`Revisar a ${nombreDe(v)}`}
										onClick={() => { setAviso(''); setElegida(v); }}>
										Revisar
									</button>
								)}
							</>
						)}
					</Lista>
					<Lista id="verificadas" titulo="Verificadas" vacia="Todavía no hay cuentas verificadas." filas={datos.verificadas}
						mas="puede haber más antiguas que no aparecen acá.">
						{(v) => (
							<>
								{persona(v, `Verificada el ${fecha(v.decidido_en ?? v.enviado_en)}`)}
								{v.es_propia ? <p className="basis-full text-sm font-semibold">Es tu cuenta: quitarlo lo tiene que hacer otra persona.</p> : (
									<button type="button" className={secundario} aria-label={`Quitar Verificado a ${nombreDe(v)}`}
										onClick={() => { setAviso(''); setQuitando(v); }}>
										Quitar
									</button>
								)}
							</>
						)}
					</Lista>
				</>
			)}
			{quitando && <Quitar persona={quitando} releer={releer} onCerrar={() => setQuitando(null)} onListo={resuelto} />}
		</main>
	);
}
