'use client';

import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { secundario } from '@/components/cobros/comun';
import { RELECTURA_MS } from '@/components/cobros/usar-mi-qr';
import { adminDelNavegador, desdeCuando, venceEn, type Caso, type Numeros } from '@/lib/admin/pagos';
import { CasoDeDevolucion, CasoDeOrden, CasoDeSinPago, tituloOrden, tituloSinPago } from './caso-orden';
import { CasoDeQr } from './caso-qr';
import { dinero, duracion, nombreCorto } from './comun';

type Datos = { numeros: Numeros; casos: Caso[]; ahora: number };

/** El panel al día. Una lectura que falla deja a la vista lo último que se leyó. */
function usePanel() {
	const [datos, setDatos] = useState<Datos | null>(null);
	const [fallo, setFallo] = useState('');
	const turno = useRef(0);

	const releer = useCallback(async () => {
		const fuente = adminDelNavegador();
		if (!fuente) return setFallo('Los pagos no están disponibles en este entorno.');
		const mio = ++turno.current;
		const r = await fuente.leer();
		// Una lectura vieja no pisa a una más nueva.
		if (mio !== turno.current) return;
		if (r.ok) setDatos({ numeros: r.numeros, casos: r.casos, ahora: Date.now() });
		setFallo(r.ok ? '' : r.error);
	}, []);

	useEffect(() => {
		void releer();
		const soltar = adminDelNavegador()?.suscribir(() => void releer());
		const alVolver = () => { if (document.visibilityState === 'visible') void releer(); };
		const respaldo = setInterval(alVolver, RELECTURA_MS);
		document.addEventListener('visibilitychange', alVolver);
		return () => {
			clearInterval(respaldo);
			document.removeEventListener('visibilitychange', alVolver);
			soltar?.();
		};
	}, [releer]);

	return { datos, fallo, releer };
}

function fila(c: Caso, ahora: number) {
	const vence = venceEn(c);
	const resta = vence ? Date.parse(vence) - ahora : null;
	const tiempo = resta === null ? `Hace ${duracion(ahora - Date.parse(desdeCuando(c)))}`
		: resta > 0 ? `Quedan ${duracion(resta)}` : `Atrasado ${duracion(resta)}`;
	const atrasado = resta !== null && resta <= 0;
	switch (c.tipo) {
		case 'qr':
			return {
				titulo: c.de_otra_persona ? 'El QR es de otra persona' : 'Comprobar el nombre del QR',
				monto: '', detalle: `Lo cargó ${c.vendedor_nombre}`, tiempo, atrasado,
			};
		case 'devolucion':
			return {
				titulo: `Devolver a ${nombreCorto(c.comprador_nombre)}`, monto: dinero(c.monto),
				detalle: c.origen === 'pago_tardio' ? 'Pago tardío' : 'Devolución decidida', tiempo, atrasado,
			};
		case 'sin_pago':
			return { titulo: tituloSinPago(c), monto: dinero(c.neto), detalle: 'No se le pudo pagar', tiempo, atrasado };
		default:
			return {
				titulo: tituloOrden(c), monto: dinero(c.monto),
				detalle: c.tipo === 'reclamo' ? `Reclamo de ${nombreCorto(c.comprador_nombre)}` : `Vende ${c.vendedor_nombre}`, tiempo, atrasado,
			};
	}
}

/** Lo que reemplaza al caso cuando ya no hay nada que decidir: el título recibe el foco. */
function Cerrado({ titulo, texto }: { titulo: string; texto: string }) {
	const ref = useRef<HTMLHeadingElement>(null);
	useEffect(() => { ref.current?.focus(); }, []);
	return (
		<>
			<h2 ref={ref} tabIndex={-1} className="text-lg font-bold">{titulo}</h2>
			<p>{texto}</p>
		</>
	);
}

const esAncha = () => window.matchMedia?.('(min-width: 64rem)').matches ?? false;

export function PanelPagos() {
	const { datos, fallo, releer } = usePanel();
	const [elegido, setElegido] = useState<string | null>(null);
	const [resuelto, setResuelto] = useState<string | null>(null);
	const [enviando, setEnviando] = useState(false);
	const [ultimoError, setUltimoError] = useState('');
	const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
	const ultimo = useRef<Caso | undefined>(undefined);
	const detalle = useRef<HTMLElement>(null);
	const lista = useRef<HTMLUListElement>(null);
	const volverA = useRef<string | null>(null);
	const primera = useRef(true);

	const encontrado = datos?.casos.find((c) => c.clave === elegido);
	if (encontrado) ultimo.current = encontrado;
	// Mientras se manda, una relectura no desmonta el formulario.
	const caso = encontrado ?? (enviando && ultimo.current?.clave === elegido ? ultimo.current : undefined);
	const abierto = elegido !== null || resuelto !== null;

	// En computadora, lado a lado: se empieza mirando el primero.
	useEffect(() => {
		if (!datos || !primera.current) return;
		primera.current = false;
		if (esAncha() && datos.casos[0]) setElegido(datos.casos[0].clave);
	}, [datos]);

	useEffect(() => {
		if (!abierto) {
			const fila = volverA.current;
			volverA.current = null;
			if (fila) [...(lista.current?.querySelectorAll('button') ?? [])].find((b) => b.dataset.caso === fila)?.focus();
		} else if (volverA.current && !esAncha()) {
			// En el teléfono el detalle reemplaza a la lista.
			detalle.current?.querySelector<HTMLElement>('[data-titulo]')?.focus({ preventScroll: true });
			detalle.current?.scrollIntoView?.();
		}
	}, [abierto, elegido]);

	function elegir(clave: string) {
		volverA.current = clave;
		setResuelto(null);
		setUltimoError('');
		setElegido(clave);
	}
	function volver() {
		volverA.current = elegido ?? volverA.current;
		setElegido(null);
		setResuelto(null);
	}
	const comunes = {
		releer, onEnviando: setEnviando, onFallo: setUltimoError,
		onResuelto: (texto: string) => { setElegido(null); setResuelto(texto); },
	};

	const cifras = datos && [
		['QR creados hoy', datos.numeros.qr_creados],
		['Pagados', datos.numeros.pagados],
		['Esperando pago', datos.numeros.pendientes],
		['Vencidos sin pagar', datos.numeros.vencidos],
		['Plata retenida ahora', dinero(datos.numeros.retenido)],
	];

	return (
		<main className="container-shell flex flex-col gap-4 py-6 text-remata-ink [overflow-wrap:anywhere]">
			<header className="flex flex-wrap items-center justify-between gap-3">
				<h1 className="text-2xl font-bold">Pagos</h1>
				<Link href="/admin" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold">
					<ChevronLeft size={20} aria-hidden="true" />Administración
				</Link>
			</header>

			{fallo && (
				<div className="flex flex-col gap-2">
					<p role="alert" className="font-semibold text-remata-red-live">{fallo}</p>
					<button type="button" className={secundario} onClick={() => void releer()}>Reintentar</button>
				</div>
			)}
			{!datos && !fallo && <p role="status">Cargando los pagos…</p>}

			{datos && (
				<>
					<section aria-label="Pagos de hoy" className="rounded-2xl bg-remata-surface-muted px-4 py-3">
						<dl className="flex flex-wrap gap-x-9 gap-y-2">
							{cifras!.map(([nombre, valor]) => (
								<div key={nombre} className="flex flex-col-reverse">
									<dt className="text-sm text-remata-secondary">{nombre}</dt>
									<dd className="text-2xl font-bold tabular-nums">{valor}</dd>
								</div>
							))}
						</dl>
					</section>

					<div className="grid gap-5 lg:grid-cols-[23rem_1fr] lg:items-start">
						<section aria-labelledby="para-resolver" className={abierto ? 'hidden min-w-0 lg:block' : 'min-w-0'}>
							<h2 id="para-resolver" className="mb-2 text-lg font-bold" aria-live="polite">Para resolver · {datos.casos.length}</h2>
							{!datos.casos.length && <p className="text-sm text-remata-secondary">No queda nada para resolver.</p>}
							<ul ref={lista} aria-labelledby="para-resolver">
								{datos.casos.map((c) => {
									const f = fila(c, datos.ahora);
									return (
										<li key={c.clave} className="border-b border-remata-line">
											<button type="button" data-caso={c.clave} aria-current={c.clave === elegido} onClick={() => elegir(c.clave)}
												className="grid min-h-16 w-full grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 border-l-4 border-transparent px-3 py-3 text-left hover:bg-remata-surface-muted aria-[current=true]:border-remata-accent aria-[current=true]:bg-remata-surface-ice">
												<b className="min-w-0">{f.titulo}</b>
												<span className="justify-self-end whitespace-nowrap font-bold">{f.monto}</span>
												<span className="min-w-0 text-sm text-remata-secondary">{f.detalle}</span>
												<span className={`text-right text-sm ${f.atrasado ? 'font-bold text-remata-red-live' : 'text-remata-secondary'}`}>{f.tiempo}</span>
											</button>
										</li>
									);
								})}
							</ul>
						</section>

						<section ref={detalle} aria-live="polite"
							className={`${abierto ? 'flex' : 'hidden'} min-w-0 scroll-mt-20 flex-col gap-4 rounded-2xl border border-remata-line p-4`}>
							{abierto && (
								<button type="button" onClick={volver} className="inline-flex min-h-11 w-max items-center gap-1 text-sm font-bold lg:hidden">
									<ChevronLeft size={20} aria-hidden="true" />Volver a la lista
								</button>
							)}
							{resuelto !== null ? <Cerrado titulo="Resuelto" texto={resuelto} />
								: !caso ? elegido !== null && (
									<Cerrado titulo="Este caso ya no está para resolver"
										texto={`${ultimoError ? `${ultimoError} ` : ''}Lo pudo haber resuelto otra persona del equipo, o cambió mientras lo mirabas.`} />
								)
									: caso.tipo === 'qr' ? (
										<CasoDeQr key={caso.clave} caso={caso} ahora={datos.ahora} abiertas={abiertas} {...comunes}
											onAbierta={(clave) => setAbiertas((a) => new Set(a).add(clave))} />
									) : caso.tipo === 'devolucion' ? <CasoDeDevolucion key={caso.clave} caso={caso} ahora={datos.ahora} {...comunes} />
										: caso.tipo === 'sin_pago' ? <CasoDeSinPago key={caso.clave} caso={caso} ahora={datos.ahora} />
											: <CasoDeOrden key={caso.clave} caso={caso} ahora={datos.ahora} {...comunes} />}
						</section>
					</div>
				</>
			)}
		</main>
	);
}
