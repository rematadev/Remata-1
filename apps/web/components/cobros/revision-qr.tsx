'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { fechaPapel, hoyLaPaz } from '@/lib/cobros/fechas';
import { fuenteDelNavegador, type Fallo, type QrResumen } from '@/lib/cobros/fuente';
import { prepararFoto } from '@/lib/cobros/imagen';
import { Aviso, MensajeFallo, NO_DISPONIBLE, principal, secundario, titulo } from './comun';

/** En el orden que pide `enviar_fotos_qr`: las tres propias y después las del titular. */
const RANURAS = [
	['Carnet, frente', 'Carnet, dorso', 'Vos con tu carnet y un papel'],
	['Carnet, frente', 'Carnet, dorso', 'El titular con su carnet y un papel'],
];
// La base no acepta fotos de más de 12 h: se vuelven a subir un rato antes.
const VALE_MS = 11 * 60 * 60_000;
type Foto = { jpg: Blob; url: string; subida?: { ruta: string; cuando: number } };

export function RevisionQr({ usuarioId, usuario }: { usuarioId: string; usuario: string }) {
	const router = useRouter();
	const [qr, setQr] = useState<QrResumen | null>();
	const [falloLectura, setFalloLectura] = useState<Pick<Fallo, 'codigo' | 'error'> | null>(null);
	const [paso, setPaso] = useState(0);
	const fotos = useRef(new Map<number, Foto>());
	const turnos = useRef(new Map<number, number>());
	const vivo = useRef(true);
	const [, setCambios] = useState(0);
	const [preparando, setPreparando] = useState(0);
	const [malas, setMalas] = useState<number[]>([]);
	const [titular, setTitular] = useState('');
	const [errorTitular, setErrorTitular] = useState(false);
	const [faltan, setFaltan] = useState(0);
	const [avance, setAvance] = useState('');
	const [fallo, setFallo] = useState<Pick<Fallo, 'codigo' | 'error'> | null>(null);
	const ocupado = useRef(false);
	const encabezado = useRef<HTMLHeadingElement>(null);
	const nombre = useRef<HTMLInputElement>(null);
	const pasoAnterior = useRef(paso);

	const leer = useCallback(async () => {
		const fuente = fuenteDelNavegador();
		if (!fuente) return setFalloLectura(NO_DISPONIBLE);
		const r = await fuente.leer();
		if (!r.ok) return setFalloLectura(r);
		const n = r.datos.nuevo;
		setFalloLectura(null);
		setQr(n?.de_otra_persona && (n.estado === 'faltan_fotos' || n.estado === 'rechazado') ? n : null);
	}, []);
	// Se lee una sola vez: un cambio en la base no debe tirar las fotos ya sacadas.
	useEffect(() => { void leer(); }, [leer]);

	const soltarTodo = useCallback(() => {
		fotos.current.forEach((f) => URL.revokeObjectURL(f.url));
		fotos.current.clear();
	}, []);
	useEffect(() => {
		vivo.current = true;
		return () => { vivo.current = false; soltarTodo(); };
	}, [soltarTodo]);
	useEffect(() => {
		if (pasoAnterior.current !== paso) encabezado.current?.focus();
		pasoAnterior.current = paso;
	}, [paso]);

	async function elegir(i: number, archivo: File) {
		const turno = (turnos.current.get(i) ?? 0) + 1;
		turnos.current.set(i, turno);
		setPreparando((n) => n + 1);
		setMalas((m) => m.filter((x) => x !== i));
		const jpg = await prepararFoto(archivo).catch(() => null);
		setPreparando((n) => n - 1);
		if (!vivo.current || turnos.current.get(i) !== turno) return;
		if (!jpg) return setMalas((m) => [...m, i]);
		const anterior = fotos.current.get(i);
		if (anterior) URL.revokeObjectURL(anterior.url);
		fotos.current.set(i, { jpg, url: URL.createObjectURL(jpg) });
		setFaltan(0);
		setFallo(null);
		setCambios((n) => n + 1);
	}

	const sinFoto = (desde: number) => [0, 1, 2].map((i) => desde + i).filter((i) => !fotos.current.has(i));
	const enfocar = (i: number) => document.getElementById(`foto-${i}`)?.focus();

	async function seguir(evento: FormEvent) {
		evento.preventDefault();
		if (!qr || ocupado.current || preparando) return;
		const limpio = titular.trim().replace(/\s+/g, ' ');
		const malNombre = paso === 1 && (limpio.length < 3 || limpio.length > 120 || !limpio.includes(' '));
		const pendientes = sinFoto(paso * 3);
		setErrorTitular(malNombre);
		setFaltan(pendientes.length);
		if (malNombre) return nombre.current?.focus();
		if (pendientes.length) return enfocar(pendientes[0]);
		if (paso === 0) return setPaso(1);
		if (sinFoto(0).length) return setPaso(0);

		const fuente = fuenteDelNavegador();
		if (!fuente) return setFallo(NO_DISPONIBLE);
		ocupado.current = true;
		setFallo(null);
		const fin = (f: Fallo) => {
			ocupado.current = false;
			setAvance('');
			setFallo(f);
		};
		const rutas: string[] = [];
		for (let i = 0; i < 6; i++) {
			const foto = fotos.current.get(i)!;
			if (!foto.subida || Date.now() - foto.subida.cuando > VALE_MS) {
				setAvance(`Subiendo la foto ${i + 1} de 6…`);
				const r = await fuente.subirImagen('revision-qr', usuarioId, foto.jpg);
				if (!r.ok) return fin(r);
				foto.subida = { ruta: r.ruta, cuando: Date.now() };
			}
			rutas.push(foto.subida.ruta);
		}
		setAvance('Enviando…');
		const r = await fuente.enviarFotos(qr.qr_id, limpio, rutas);
		if (!r.ok) {
			if (r.codigo === 'FOTO_INVALIDA') fotos.current.forEach((f) => { f.subida = undefined; });
			return fin(r);
		}
		soltarTodo();
		router.push('/perfil/qr');
	}

	if (qr === undefined) {
		return falloLectura ? (
			<div className="flex flex-col gap-3">
				<MensajeFallo fallo={falloLectura} />
				<button type="button" className={secundario} onClick={() => void leer()}>Reintentar</button>
			</div>
		) : <p role="status">Cargando…</p>;
	}
	if (!qr) {
		return (
			<div className="flex flex-col gap-4 text-remata-ink">
				<h1 className={titulo}>No hay un QR esperando fotos</h1>
				<Link href="/perfil/qr" className={principal}>Ver mi QR</Link>
			</div>
		);
	}

	return (
		<form noValidate onSubmit={(e) => void seguir(e)} className="flex flex-col gap-4 text-remata-ink">
			{paso === 1 && !avance && (
				<button type="button" className="min-h-11 self-start text-sm font-semibold text-remata-accent underline"
					onClick={() => { setPaso(0); setFaltan(0); setFallo(null); }}>
					← Tus fotos
				</button>
			)}
			<p className="text-sm text-remata-secondary">Paso {paso + 1} de 2</p>
			<h1 key={paso} ref={encabezado} tabIndex={-1} className={titulo}>{paso ? 'Ahora, el titular del QR' : 'Primero, tus fotos'}</h1>
			<p>{paso ? 'Tiene que ser mayor de edad y saber que vas a cobrar en su QR.' : 'Como el QR es de otra persona, comprobamos quiénes son los dos.'}</p>
			{qr.motivo && <Aviso><p className="break-words font-semibold">{qr.motivo}</p></Aviso>}
			{paso === 1 && (
				<div className="flex flex-col gap-1">
					<label htmlFor="titular" className="font-semibold">Nombre completo, como figura en su carnet</label>
					<input ref={nombre} id="titular" autoComplete="off" maxLength={120} value={titular} className="field-shell min-w-0"
						aria-invalid={errorTitular} aria-describedby={errorTitular ? 'titular-error' : undefined}
						onChange={(e) => { setTitular(e.target.value); setErrorTitular(false); }} />
					{errorTitular && <p id="titular-error" className="text-sm font-semibold text-red-700">Escribí nombre y apellido del titular.</p>}
				</div>
			)}
			<ul className="grid gap-3 sm:grid-cols-3">
				{RANURAS[paso].map((etiqueta, n) => {
					const i = paso * 3 + n;
					const foto = fotos.current.get(i);
					return (
						<li key={i} className="flex flex-col gap-2 rounded-2xl border border-remata-line bg-white p-3">
							<p className="text-sm font-semibold">{etiqueta}</p>
							{foto ? (
								<img src={foto.url} alt={etiqueta} className="h-32 w-full rounded-xl object-contain" />
							) : <p className="flex h-32 items-center justify-center rounded-xl bg-remata-line/30 text-sm text-remata-secondary">Falta</p>}
							{(['Cámara', 'Galería'] as const).map((origen) => (
								<label key={origen} className={`${secundario} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-remata-ink`}>
									<input
										id={origen === 'Cámara' ? `foto-${i}` : undefined}
										type="file"
										accept="image/*"
										capture={origen === 'Cámara' ? (i === 2 ? 'user' : 'environment') : undefined}
										className="sr-only"
										aria-label={`${origen}: ${etiqueta}`}
										disabled={Boolean(avance)}
										onChange={(e) => {
											const archivo = e.target.files?.[0];
											e.target.value = '';
											if (archivo) void elegir(i, archivo);
										}}
									/>
									{origen === 'Galería' ? 'Elegir de la galería' : foto ? 'Repetir con la cámara' : 'Sacar foto'}
								</label>
							))}
							{malas.includes(i) && <p role="alert" className="text-sm font-semibold text-red-700">No pudimos usar esa foto. Probá con otra.</p>}
						</li>
					);
				})}
			</ul>
			<div>
				<p>{paso ? 'En el papel, el titular escribe a mano:' : 'En el papel, escribí a mano:'}</p>
				<p className="mt-2 break-words rounded-xl border border-dashed border-remata-control-outline bg-white p-3 text-center text-lg font-bold">
					Remata, {fechaPapel(hoyLaPaz())}<br />@{usuario}
				</p>
			</div>
			{faltan > 0 && <p role="alert" className="text-sm font-semibold text-red-700">{faltan === 1 ? 'Falta 1 foto.' : `Faltan ${faltan} fotos.`}</p>}
			<MensajeFallo fallo={fallo} />
			<p className="text-sm font-medium" aria-live="polite">{preparando ? 'Preparando la foto…' : avance}</p>
			<button type="submit" className={principal} disabled={Boolean(avance) || preparando > 0}>{paso ? 'Enviar a revisión' : 'Continuar'}</button>
			{paso ? <p className="text-sm text-remata-secondary">Una persona puede ser titular para un solo vendedor.</p>
				: <Aviso><p>Solo las ve quien hace la revisión, y después las borramos.</p></Aviso>}
		</form>
	);
}
