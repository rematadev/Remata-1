'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Aviso, principal, secundario, titulo } from '@/components/cobros/comun';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import type { Fallo } from '@/lib/cobros/fuente';
import { prepararFoto } from '@/lib/cobros/imagen';
import { fechaBolivia } from '@/lib/fechas';
import type { Traba, Verificacion as Datos } from '@/lib/verificacion/estado';
import { fuenteVerificacion } from '@/lib/verificacion/fuente';

/** En el orden que pide `enviar_verificacion`. */
const RANURAS = [
	{ nombre: 'Carnet, frente', camara: 'environment' },
	{ nombre: 'Carnet, dorso', camara: 'environment' },
	{ nombre: 'Selfie', camara: 'user' },
] as const;
// La base no acepta fotos de más de 12 h: se vuelven a subir un rato antes.
const VALE_MS = 11 * 60 * 60_000;
const NO_DISPONIBLE = { codigo: null, error: 'La verificación no está disponible en este entorno.' };
const AQUI = '/perfil/verificacion';

type Foto = { jpg: Blob; url: string; subida?: { ruta: string; cuando: number } };
type ErrorVisible = Pick<Fallo, 'codigo' | 'error'>;

const ARREGLOS: Record<string, { ruta: string; texto: string }> = {
	FALTAN_DATOS: { ruta: '/auth/completar-datos', texto: 'Completar mis datos' },
	SIN_CELULAR: { ruta: '/auth/celular', texto: 'Verificar mi celular' },
	SIN_SESION: { ruta: '/auth', texto: 'Iniciar sesión' },
};
const TRABAS: Record<Traba, string> = {
	CUENTA_RESTRINGIDA: 'Tu cuenta está restringida, así que no podés pedir la verificación.',
	SIN_CELULAR: 'Verificá tu celular para pedir la verificación.',
	FALTAN_DATOS: 'Completá tu nombre y apellido para pedir la verificación.',
	DEMASIADOS_ENVIOS: 'Llegaste al límite de envíos. Probá de nuevo mañana.',
};
const TITULOS: Record<Datos['estado'], string> = {
	sin_pedir: 'Verificá tu identidad',
	en_revision: 'Estamos revisando tus fotos',
	verificada: 'Tu cuenta está verificada',
	rechazada: 'No pudimos verificarte',
	quitada: 'Quitamos tu “Verificado”',
	cancelada: 'Tu verificación se canceló',
};

function Arreglo({ codigo }: { codigo: string | null }) {
	const arreglo = codigo ? ARREGLOS[codigo] : undefined;
	return arreglo ? <Link href={buildAuthPath(arreglo.ruta, AQUI)} className={secundario}>{arreglo.texto}</Link> : null;
}

function MensajeError({ error }: { error: ErrorVisible | null }) {
	if (!error) return null;
	return (
		<div className="flex flex-col gap-2">
			<p role="alert" className="text-sm font-semibold text-red-700">{error.error}</p>
			<Arreglo codigo={error.codigo} />
		</div>
	);
}

export function Verificacion({ usuarioId }: { usuarioId: string }) {
	const [datos, setDatos] = useState<Datos>();
	const [falloLectura, setFalloLectura] = useState<ErrorVisible | null>(null);
	const [fallo, setFallo] = useState<ErrorVisible | null>(null);
	const fotos = useRef(new Map<number, Foto>());
	const turnos = useRef(new Map<number, number>());
	const vivo = useRef(true);
	const ocupado = useRef(false);
	const [, setCambios] = useState(0);
	const [preparando, setPreparando] = useState(0);
	const [malas, setMalas] = useState<number[]>([]);
	const [faltan, setFaltan] = useState(0);
	const [avance, setAvance] = useState('');
	const [confirmando, setConfirmando] = useState(false);
	const encabezado = useRef<HTMLHeadingElement>(null);
	const botonCancelar = useRef<HTMLButtonElement>(null);
	const volvioDeConfirmar = useRef(false);
	const estadoAnterior = useRef<Datos['estado']>(undefined);

	const leer = useCallback(async () => {
		const fuente = fuenteVerificacion();
		if (!fuente) return setFalloLectura(NO_DISPONIBLE);
		const r = await fuente.leer();
		if (!vivo.current) return;
		if (!r.ok) return setFalloLectura(r);
		setFalloLectura(null);
		setDatos(r.datos);
	}, []);

	const soltarTodo = useCallback(() => {
		fotos.current.forEach((f) => URL.revokeObjectURL(f.url));
		fotos.current.clear();
	}, []);
	useEffect(() => {
		vivo.current = true;
		void leer();
		return () => { vivo.current = false; soltarTodo(); };
	}, [leer, soltarTodo]);

	useEffect(() => {
		if (estadoAnterior.current && datos && estadoAnterior.current !== datos.estado) encabezado.current?.focus();
		estadoAnterior.current = datos?.estado;
	}, [datos]);
	useEffect(() => {
		if (!confirmando && volvioDeConfirmar.current) botonCancelar.current?.focus();
		volvioDeConfirmar.current = false;
	}, [confirmando]);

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

	async function enviar(evento: FormEvent) {
		evento.preventDefault();
		if (ocupado.current || preparando) return;
		const pendientes = RANURAS.map((_, i) => i).filter((i) => !fotos.current.has(i));
		setFaltan(pendientes.length);
		if (pendientes.length) return document.getElementById(`foto-${pendientes[0]}`)?.focus();
		const fuente = fuenteVerificacion();
		if (!fuente) return setFallo(NO_DISPONIBLE);
		const elegidas = RANURAS.map((_, i) => fotos.current.get(i)!);
		ocupado.current = true;
		setFallo(null);
		const terminar = (error: ErrorVisible | null) => {
			ocupado.current = false;
			setAvance('');
			setFallo(error);
		};

		const rutas: string[] = [];
		for (const [i, foto] of elegidas.entries()) {
			if (!foto.subida || Date.now() - foto.subida.cuando > VALE_MS) {
				setAvance(`Subiendo la foto ${i + 1} de 3…`);
				const r = await fuente.subirFoto(usuarioId, foto.jpg);
				if (!vivo.current) return;
				if (!r.ok) return terminar(r);
				foto.subida = { ruta: r.ruta, cuando: Date.now() };
			}
			rutas.push(foto.subida.ruta);
		}
		setAvance('Enviando…');
		const r = await fuente.enviar(rutas);
		if (!vivo.current) return;
		if (!r.ok) {
			if (r.codigo === 'FOTO_INVALIDA') elegidas.forEach((f) => { f.subida = undefined; });
			if (r.codigo === 'YA_EN_REVISION' || r.codigo === 'YA_VERIFICADA') {
				await leer();
			}
			return terminar(r);
		}
		soltarTodo();
		// Si la relectura falla, igual se sabe que quedó en revisión.
		setDatos({ estado: 'en_revision', motivo: null, enviado_en: new Date().toISOString(), puede_enviar: false, por_que_no: null });
		terminar(null);
		await leer();
	}

	async function cancelar() {
		if (ocupado.current) return;
		const fuente = fuenteVerificacion();
		if (!fuente) return setFallo(NO_DISPONIBLE);
		ocupado.current = true;
		setFallo(null);
		setAvance('Cancelando…');
		const r = await fuente.cancelar();
		if (r.ok || r.codigo === 'NO_PENDIENTE') await leer();
		ocupado.current = false;
		setAvance('');
		setConfirmando(false);
		setFallo(r.ok ? null : r);
	}

	if (!datos) {
		return falloLectura ? (
			<div className="flex flex-col gap-3">
				<MensajeError error={falloLectura} />
				<button type="button" className={secundario} onClick={() => void leer()}>Reintentar</button>
			</div>
		) : <p role="status">Cargando…</p>;
	}

	const { estado } = datos;
	const sinEnviar = estado !== 'en_revision' && estado !== 'verificada';

	return (
		<div className="flex flex-col gap-4 text-remata-ink">
			<h1 ref={encabezado} tabIndex={-1} className={titulo}>{TITULOS[estado]}</h1>
			{falloLectura && (
				<div className="flex flex-col gap-2">
					<MensajeError error={falloLectura} />
					<button type="button" className={secundario} onClick={() => void leer()}>Reintentar</button>
				</div>
			)}
			{datos.motivo && <Aviso><p className="break-words font-semibold">{datos.motivo}</p></Aviso>}
			{estado === 'cancelada' && (
				<p>Puede pasar si la cancelaste, si cambiaste tu nombre o apellido o si tu cuenta estuvo suspendida.</p>
			)}
			{estado === 'verificada' && <p>Remata comprobó tu identidad. No es una garantía sobre tus ventas.</p>}
			{estado === 'en_revision' && (
				<>
					{datos.enviado_en && (
						<p>Las enviaste el {fechaBolivia(datos.enviado_en, { day: 'numeric', month: 'long', year: 'numeric' })}. Vas a ver el resultado en tu perfil.</p>
					)}
					{confirmando ? (
						<div role="group" aria-labelledby="confirmar-cancelar" className="flex flex-col gap-2 rounded-2xl border border-remata-line bg-white p-4">
							<p id="confirmar-cancelar" className="font-semibold">¿Cancelar el pedido? Borramos las fotos que mandaste.</p>
							<button type="button" autoFocus className={secundario} disabled={Boolean(avance)}
								onClick={() => { volvioDeConfirmar.current = true; setConfirmando(false); }}>
								No, seguir esperando
							</button>
							<button type="button" className={principal} disabled={Boolean(avance)} onClick={() => void cancelar()}>Sí, cancelar</button>
						</div>
					) : (
						<button ref={botonCancelar} type="button" className={secundario} onClick={() => { setFallo(null); setConfirmando(true); }}>
							Cancelar el pedido
						</button>
					)}
				</>
			)}
			{sinEnviar && !datos.puede_enviar && datos.por_que_no && (
				<>
					<p>{TRABAS[datos.por_que_no]}</p>
					<Arreglo codigo={datos.por_que_no} />
				</>
			)}

			{sinEnviar && datos.puede_enviar && (
				<form noValidate onSubmit={(e) => void enviar(e)} className="flex flex-col gap-4">
					<Aviso>
						<p>Es para que Remata compruebe que sos vos. Las fotos solo las ve Remata y las borramos apenas decide. No guardamos el número de tu carnet.</p>
						<p className="mt-2">“Verificado” quiere decir que Remata comprobó tu identidad; no es una garantía sobre tus ventas.</p>
					</Aviso>
					<ul className="grid gap-3 sm:grid-cols-3">
						{RANURAS.map(({ nombre, camara }, i) => {
							const foto = fotos.current.get(i);
							return (
								<li key={nombre} className="flex min-w-0 flex-col gap-2 rounded-2xl border border-remata-line bg-white p-3">
									<p className="text-sm font-semibold">{nombre}</p>
									{foto ? (
										<img src={foto.url} alt={nombre} className="h-32 w-full rounded-xl object-contain" />
									) : <p className="flex h-32 items-center justify-center rounded-xl bg-remata-line/30 text-sm text-remata-secondary">Falta</p>}
									{(['Cámara', 'Galería'] as const).map((origen) => (
										<label key={origen} className={`${secundario} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-remata-ink`}>
											<input
												id={origen === 'Cámara' ? `foto-${i}` : undefined}
												type="file"
												accept="image/*"
												capture={origen === 'Cámara' ? camara : undefined}
												className="sr-only"
												aria-label={`${origen}: ${nombre}`}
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
					{faltan > 0 && <p role="alert" className="text-sm font-semibold text-red-700">{faltan === 1 ? 'Falta 1 foto.' : `Faltan ${faltan} fotos.`}</p>}
					<button type="submit" className={principal} disabled={Boolean(avance) || preparando > 0}>Enviar para verificar</button>
				</form>
			)}
			<MensajeError error={fallo} />
			<p className="text-sm font-medium" aria-live="polite">{preparando ? 'Preparando la foto…' : avance}</p>
		</div>
	);
}
