'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { principal, secundario, titulo } from '@/components/cobros/comun';
import { llamar } from '@/lib/entrega/rpc';
import { DIAS, hora, MAXIMO_PUNTOS, validarPuntos, type ErroresPuntos, type PuntoEntrega } from '@/lib/envios/config';
import { leerMisPuntos } from '@/lib/envios/leer';

type Fila = PuntoEntrega & { clave: number };

const NUEVO: PuntoEntrega = { dia: 6, desde: 10, hasta: 12, lugar: '' };
const horas = (desde: number, hasta: number) => Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
const campo = 'min-h-11 w-full min-w-0 rounded-xl border border-remata-control-outline bg-white px-3 py-2 font-normal';
const rotulo = 'flex min-w-0 flex-col gap-1 text-sm font-semibold';

function ErrorCampo({ id, texto }: { id?: string; texto?: string }) {
	return texto ? <p id={id} role="alert" className="text-sm font-semibold text-red-700">{texto}</p> : null;
}

export function MisEntregas({ usuarioId }: { usuarioId: string }) {
	const [puntos, setPuntos] = useState<Fila[]>();
	const [falloLectura, setFalloLectura] = useState(false);
	const [errores, setErrores] = useState<ErroresPuntos | null>(null);
	const [guardando, setGuardando] = useState(false);
	const [guardado, setGuardado] = useState(false);
	const ocupado = useRef(false);
	const clave = useRef(0);
	const id = useId();

	const cargar = useCallback(async () => {
		setFalloLectura(false);
		try {
			setPuntos((await leerMisPuntos(usuarioId)).map((p) => ({ ...p, clave: ++clave.current })));
		} catch {
			setFalloLectura(true);
		}
	}, [usuarioId]);
	useEffect(() => { void cargar(); }, [cargar]);

	const cambiar = (cambiados: Fila[]) => {
		setPuntos(cambiados);
		setErrores(null);
		setGuardado(false);
	};

	async function guardar(e: FormEvent) {
		e.preventDefault();
		if (!puntos || ocupado.current) return;
		const revision = validarPuntos(puntos);
		setErrores(revision);
		setGuardado(false);
		if (revision) return;
		ocupado.current = true;
		setGuardando(true);
		const r = await llamar('guardar_puntos_entrega', {
			p_puntos: puntos.map(({ dia, desde, hasta, lugar }) => ({ dia, desde, hasta, lugar: lugar.trim() })),
		});
		ocupado.current = false;
		setGuardando(false);
		if (r.ok) return setGuardado(true);
		setErrores({ puntos: [], general: r.mensaje });
	}

	return (
		<main className="container-shell py-8">
			<div className="mx-auto flex max-w-xl flex-col gap-4 break-words text-remata-ink">
				<Link href="/perfil" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-remata-accent">← Mi perfil</Link>
				<div className="flex flex-col gap-1">
					<h1 className={titulo}>Mis entregas</h1>
					<p className="text-sm text-remata-secondary">Qué días, a qué hora y dónde entregás. Sirve para todas tus ventas.</p>
				</div>
				<div className="flex flex-col gap-1 rounded-2xl border border-remata-line bg-white p-4 text-sm">
					<p className="font-semibold">Esto lo ve cualquiera antes de comprar. Usá un punto de encuentro, no tu casa.</p>
					<p>Si no cargás nada, quien compra te escribe por WhatsApp.</p>
				</div>
				{falloLectura ? (
					<>
						<ErrorCampo texto="No pudimos cargar tus entregas. Revisá tu conexión." />
						<button type="button" className={secundario} onClick={() => void cargar()}>Reintentar</button>
					</>
				) : !puntos ? <p role="status">Cargando…</p> : (
					<form className="flex flex-col gap-4" onSubmit={guardar} noValidate>
						{!puntos.length && <p className="text-sm text-remata-secondary">No tenés puntos cargados.</p>}
						<ul className="flex flex-col gap-4">
							{puntos.map((punto, i) => {
								const poner = (cambios: Partial<PuntoEntrega>) =>
									cambiar(puntos.map((p) => (p === punto ? { ...p, ...cambios } : p)));
								const error = errores?.puntos[i];
								return (
									<li key={punto.clave} className="flex flex-col gap-3 rounded-2xl border border-remata-line bg-white p-4">
										<label className={rotulo}>Día
											<select className={campo} value={punto.dia} onChange={(e) => poner({ dia: Number(e.target.value) })}>
												{DIAS.map((nombre, d) => <option key={nombre} value={d + 1}>{nombre}</option>)}
											</select>
										</label>
										<div className="grid grid-cols-2 gap-2">
											<label className={rotulo}>Desde
												<select className={campo} value={punto.desde} onChange={(e) => poner({ desde: Number(e.target.value) })}>
													{horas(0, 23).map((h) => <option key={h} value={h}>{hora(h)}</option>)}
												</select>
											</label>
											<label className={rotulo}>Hasta
												<select className={campo} value={punto.hasta} onChange={(e) => poner({ hasta: Number(e.target.value) })}>
													{horas(1, 24).map((h) => <option key={h} value={h}>{hora(h)}</option>)}
												</select>
											</label>
										</div>
										<label className={rotulo}>Lugar
											<input className={campo} value={punto.lugar} maxLength={120} placeholder="Ej.: Plaza 24 de Septiembre"
												aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-${punto.clave}` : undefined}
												onChange={(e) => poner({ lugar: e.target.value })} />
										</label>
										<ErrorCampo id={`${id}-${punto.clave}`} texto={error} />
										<button type="button" className="min-h-11 self-start text-sm font-semibold underline" aria-label={`Sacar punto ${i + 1}`}
											onClick={() => cambiar(puntos.filter((p) => p !== punto))}>Sacar</button>
									</li>
								);
							})}
						</ul>
						{puntos.length < MAXIMO_PUNTOS && (
							<button type="button" className={secundario} onClick={() => cambiar([...puntos, { ...NUEVO, clave: ++clave.current }])}>
								Agregar punto
							</button>
						)}
						<ErrorCampo texto={errores?.general} />
						{errores && !errores.general && <p className="text-sm font-semibold text-red-700">Revisá lo marcado arriba.</p>}
						<p role="status" className="text-sm font-semibold empty:hidden">{guardado && 'Guardado. Las entregas ya elegidas no cambian.'}</p>
						<button type="submit" className={principal} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
					</form>
				)}
			</div>
		</main>
	);
}
