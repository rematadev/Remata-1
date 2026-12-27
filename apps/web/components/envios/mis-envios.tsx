'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { principal, secundario, titulo } from '@/components/cobros/comun';
import { llamar } from '@/lib/entrega/rpc';
import { aFranjas, validarEnvios, type Bloque, type ConfigEnvios, type ErroresEnvios } from '@/lib/envios/config';
import { leerEnvios } from '@/lib/envios/leer';

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const hora = (h: number) => `${String(h).padStart(2, '0')}:00`;
const horas = (desde: number, hasta: number) => Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);

const BLOQUE: Bloque = { dias: [1, 2, 3, 4, 5], desde: 18, hasta: 21 };
const VACIA: ConfigEnvios = { direccion: '', paga: 'comprador', retiro: false, bloques: [BLOQUE] };

const campo = 'min-h-11 w-full min-w-0 rounded-xl border border-remata-control-outline bg-white px-3 py-2';
const opcion = 'flex min-h-11 cursor-pointer gap-3 rounded-2xl border border-remata-line bg-white p-4';

function ErrorCampo({ id, texto }: { id?: string; texto?: string }) {
	return texto ? <p id={id} role="alert" className="text-sm font-semibold text-red-700">{texto}</p> : null;
}

export function MisEnvios({ usuarioId }: { usuarioId: string }) {
	const [config, setConfig] = useState<ConfigEnvios>();
	const [falloLectura, setFalloLectura] = useState(false);
	const [errores, setErrores] = useState<ErroresEnvios | null>(null);
	const [guardando, setGuardando] = useState(false);
	const [guardado, setGuardado] = useState(false);
	const ocupado = useRef(false);
	const id = useId();

	const cargar = useCallback(async () => {
		setFalloLectura(false);
		try {
			setConfig((await leerEnvios(usuarioId)) ?? VACIA);
		} catch {
			setFalloLectura(true);
		}
	}, [usuarioId]);
	useEffect(() => { void cargar(); }, [cargar]);

	const cambiar = (cambios: Partial<ConfigEnvios>) => {
		setConfig((c) => c && { ...c, ...cambios });
		setGuardado(false);
	};

	async function guardar(e: FormEvent) {
		e.preventDefault();
		if (!config || ocupado.current) return;
		const revision = validarEnvios(config);
		setErrores(revision);
		setGuardado(false);
		if (revision) return;
		ocupado.current = true;
		setGuardando(true);
		const r = await llamar('guardar_envios', {
			p_direccion_retiro: config.direccion.trim(), p_paga: config.paga,
			p_retiro_en_persona: config.retiro, p_franjas: aFranjas(config.bloques),
		});
		ocupado.current = false;
		setGuardando(false);
		if (r.ok) return setGuardado(true);
		setErrores({
			bloques: [],
			...(r.codigo === 'DIRECCION_INVALIDA' ? { direccion: r.mensaje }
				: r.codigo?.startsWith('FRANJAS_') ? { bloques: [r.mensaje] } : { general: r.mensaje }),
		});
	}

	const encabezado = (
		<div className="flex flex-col gap-1">
			<h1 className={titulo}>Mis envíos</h1>
			<p className="text-sm text-remata-secondary">Lo configurás una vez y sirve para todas tus ventas.</p>
		</div>
	);

	return (
		<main className="container-shell py-8">
			<div className="mx-auto flex max-w-xl flex-col gap-4 text-remata-ink">
				<Link href="/perfil" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-remata-accent">← Mi perfil</Link>
				{encabezado}
				{falloLectura ? (
					<>
						<ErrorCampo texto="No pudimos cargar tus envíos. Revisá tu conexión." />
						<button type="button" className={secundario} onClick={() => void cargar()}>Reintentar</button>
					</>
				) : !config ? <p role="status">Cargando…</p> : (
					<form className="flex flex-col gap-4" onSubmit={guardar} noValidate>
						<div className="flex flex-col gap-1">
							<label htmlFor={`${id}-dir`} className="font-bold">¿Dónde retira Yango?</label>
							<input id={`${id}-dir`} value={config.direccion} maxLength={200} autoComplete="street-address" className={campo}
								aria-invalid={Boolean(errores?.direccion)} aria-describedby={errores?.direccion ? `${id}-dir-error` : undefined}
								onChange={(e) => cambiar({ direccion: e.target.value })} />
							<ErrorCampo id={`${id}-dir-error`} texto={errores?.direccion} />
						</div>

						<div className="flex flex-col gap-4 rounded-2xl border border-remata-line bg-white p-4">
							{config.bloques.map((bloque, i) => {
								const poner = (cambios: Partial<Bloque>) =>
									cambiar({ bloques: config.bloques.map((b, j) => (j === i ? { ...b, ...cambios } : b)) });
								return (
									<div key={i} className="flex flex-col gap-3">
										<fieldset>
											<legend className="mb-2 font-bold">{i ? '¿Qué otros días?' : '¿Qué días podés entregar?'}</legend>
											<div className="flex flex-wrap gap-0.5 sm:gap-1">
												{DIAS.map((nombre, d) => (
													<label key={nombre} className="relative inline-flex h-11 w-11 cursor-pointer">
														<input type="checkbox" aria-label={nombre} className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
															checked={bloque.dias.includes(d + 1)}
															onChange={(e) => poner({ dias: e.target.checked ? [...bloque.dias, d + 1].sort() : bloque.dias.filter((x) => x !== d + 1) })} />
														<span aria-hidden="true" className="pointer-events-none flex h-full w-full items-center justify-center rounded-full border border-remata-control-outline text-sm font-bold peer-checked:border-remata-accent peer-checked:bg-remata-accent peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-remata-ink">
															{nombre === 'Miércoles' ? 'M' : nombre[0]}
														</span>
													</label>
												))}
											</div>
										</fieldset>
										<div className="grid grid-cols-2 gap-2">
											<label className="flex flex-col gap-1 text-sm font-semibold">Desde
												<select className={campo} value={bloque.desde} onChange={(e) => poner({ desde: Number(e.target.value) })}>
													{horas(0, 23).map((h) => <option key={h} value={h}>{hora(h)}</option>)}
												</select>
											</label>
											<label className="flex flex-col gap-1 text-sm font-semibold">Hasta
												<select className={campo} value={bloque.hasta} onChange={(e) => poner({ hasta: Number(e.target.value) })}>
													{horas(1, 24).map((h) => <option key={h} value={h}>{hora(h)}</option>)}
												</select>
											</label>
										</div>
										<ErrorCampo texto={errores?.bloques[i]} />
										{config.bloques.length > 1 && (
											<button type="button" className="min-h-11 self-start text-sm font-semibold underline"
												onClick={() => { cambiar({ bloques: config.bloques.filter((_, j) => j !== i) }); setErrores(null); }}>
												Quitar estos días
											</button>
										)}
									</div>
								);
							})}
							<button type="button" className="min-h-11 self-start text-sm font-semibold text-remata-accent underline"
								onClick={() => cambiar({ bloques: [...config.bloques, { dias: [], desde: 9, hasta: 12 }] })}>
								Agregar otros días u horas
							</button>
						</div>

						<fieldset className="flex flex-col gap-2">
							<legend className="mb-2 font-bold">¿Quién paga el Yango?</legend>
							{([
								['comprador', 'El comprador', 'Aprueba el costo antes de que salga y le paga al repartidor.'],
								['vendedor', 'Yo', 'Tus productos muestran “Envío gratis”. Le pagás al repartidor cuando retira el paquete.'],
							] as const).map(([valor, nombre, detalle]) => (
								<label key={valor} className={opcion}>
									<input type="radio" name="paga" checked={config.paga === valor} onChange={() => cambiar({ paga: valor })} />
									<span className="min-w-0"><b className="block">{nombre}</b><span className="text-sm text-remata-secondary">{detalle}</span></span>
								</label>
							))}
						</fieldset>

						<label className={opcion}>
							<input type="checkbox" checked={config.retiro} onChange={(e) => cambiar({ retiro: e.target.checked })} />
							<span className="min-w-0">
								<b className="block">También pueden retirar en persona</b>
								<span className="text-sm text-remata-secondary">En la misma dirección y en los mismos horarios.</span>
							</span>
						</label>

						<ErrorCampo texto={errores?.general} />
						{errores && !errores.general && <p className="text-sm font-semibold text-red-700">Revisá lo marcado arriba.</p>}
						<p role="status" className="text-sm font-semibold empty:hidden">{guardado && 'Guardado. Las entregas ya agendadas no cambian.'}</p>
						<button type="submit" className={principal} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
					</form>
				)}
			</div>
		</main>
	);
}
