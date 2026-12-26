'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { montoDelQr } from '@/lib/cobros/emv';
import { errorVencimiento, hoyLaPaz, limitesVencimiento } from '@/lib/cobros/fechas';
import { fuenteDelNavegador, type Fallo } from '@/lib/cobros/fuente';
import { prepararQr } from '@/lib/cobros/leer-qr';
import { Aviso, MensajeFallo, NO_DISPONIBLE, principal, tarjeta, titulo } from './comun';

const MOTIVOS = {
	no_es_imagen: 'No pudimos abrir ese archivo. Elegí una imagen de tu QR.',
	sin_qr: 'No encontramos un QR en esa imagen. Probá con la imagen que te da tu app o con una captura más nítida.',
	no_legible: 'El QR no se lee bien al preparar la imagen. Probá con una imagen más nítida.',
};
type Elegido = { contenido: string; jpg: Blob; url: string };
type Errores = { vence?: string; dueno?: string; monto?: string };

const error = (id: string, texto?: string) => texto && <p id={id} className="text-sm font-semibold text-red-700">{texto}</p>;

export function CargarQr({ usuarioId, nombre }: { usuarioId: string; nombre: string }) {
	const router = useRouter();
	const [elegido, setElegido] = useState<Elegido | null>(null);
	const [leyendo, setLeyendo] = useState(false);
	const [enviando, setEnviando] = useState(false);
	const [fallo, setFallo] = useState<Pick<Fallo, 'codigo' | 'error'> | null>(null);
	const [vence, setVence] = useState('');
	const [dueno, setDueno] = useState<'' | 'mio' | 'otro'>('');
	const [sinMonto, setSinMonto] = useState(false);
	const [errores, setErrores] = useState<Errores>({});
	const encabezado = useRef<HTMLHeadingElement>(null);
	const fecha = useRef<HTMLInputElement>(null);
	const primerDueno = useRef<HTMLInputElement>(null);
	const casilla = useRef<HTMLInputElement>(null);
	const ocupado = useRef(false);
	// Lo ya subido: un reintento con los mismos datos no lo sube de nuevo.
	const subida = useRef<{ firma: string; jpg: Blob; ruta: string } | null>(null);
	const paso = elegido ? 'revisar' : 'elegir';
	const pasoAnterior = useRef(paso);
	const hoy = hoyLaPaz();
	const { min, max } = limitesVencimiento(hoy);
	const monto = elegido && montoDelQr(elegido.contenido);

	useEffect(() => {
		if (pasoAnterior.current !== paso) encabezado.current?.focus();
		pasoAnterior.current = paso;
	}, [paso]);
	useEffect(() => () => { if (elegido) URL.revokeObjectURL(elegido.url); }, [elegido]);

	async function elegir(archivo: File) {
		setLeyendo(true);
		setFallo(null);
		const r = await prepararQr(archivo).catch(() => ({ ok: false as const, motivo: 'no_es_imagen' as const }));
		setLeyendo(false);
		if (!r.ok) return setFallo({ codigo: null, error: MOTIVOS[r.motivo] });
		setElegido({ contenido: r.contenido, jpg: r.jpg, url: URL.createObjectURL(r.jpg) });
	}

	async function guardar(evento: FormEvent) {
		evento.preventDefault();
		if (!elegido || ocupado.current) return;
		const nuevos: Errores = {
			vence: errorVencimiento(vence, hoy) ?? undefined,
			dueno: dueno ? undefined : 'Elegí a nombre de quién está.',
			monto: sinMonto ? undefined : 'Confirmá que lo creaste sin monto.',
		};
		setErrores(nuevos);
		const primero = nuevos.vence ? fecha : nuevos.dueno ? primerDueno : nuevos.monto ? casilla : null;
		if (primero) return primero.current?.focus();
		const fuente = fuenteDelNavegador();
		if (!fuente) return setFallo(NO_DISPONIBLE);
		ocupado.current = true;
		setEnviando(true);
		setFallo(null);
		const firma = `${vence}|${dueno}`;
		let ruta = subida.current?.firma === firma && subida.current.jpg === elegido.jpg ? subida.current.ruta : null;
		let resultado: { ok: true } | Fallo;
		const sube = ruta ? null : await fuente.subirImagen('qr-cobro', usuarioId, elegido.jpg);
		if (sube?.ok) ruta = sube.ruta;
		if (ruta) {
			subida.current = { firma, jpg: elegido.jpg, ruta };
			resultado = await fuente.cargar({ ruta, contenido: elegido.contenido, vence, deOtraPersona: dueno === 'otro' });
		} else resultado = sube as Fallo;
		if (resultado.ok) return router.push(dueno === 'otro' ? '/perfil/qr/revision' : '/perfil/qr');
		if (resultado.codigo === 'IMAGEN_INVALIDA') subida.current = null;
		ocupado.current = false;
		setEnviando(false);
		setFallo(resultado);
	}

	if (!elegido) {
		return (
			<div className="flex flex-col gap-4 text-remata-ink">
				<h1 ref={encabezado} tabIndex={-1} className={titulo}>Cargá tu QR para cobrar</h1>
				<p>Es el mismo que usás en Yape, Yolo o tu banco.</p>
				<h2 className="font-bold">Crealo en tu app así</h2>
				<ul className="list-disc space-y-1 pl-5 text-sm">
					<li><b>Sin monto.</b> Cada venta tiene un precio distinto.</li>
					<li><b>Con vencimiento de 2 años,</b> para no tener que cambiarlo.</li>
					<li><b>A tu nombre,</b> si podés. El de otra persona necesita una revisión.</li>
				</ul>
				<MensajeFallo fallo={fallo} />
				<label className={`${principal} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-remata-ink`}>
					<input
						type="file"
						accept="image/*"
						className="sr-only"
						aria-label="Elegir la imagen de mi QR"
						disabled={leyendo}
						onChange={(e) => {
							const archivo = e.target.files?.[0];
							e.target.value = '';
							if (archivo) void elegir(archivo);
						}}
					/>
					{leyendo ? 'Leyendo el QR…' : 'Subir la imagen de mi QR'}
				</label>
				<p className="sr-only" aria-live="polite">{leyendo ? 'Leyendo el QR…' : ''}</p>
				<Aviso><p><b>El comprador nunca ve tu QR.</b> Paga dentro de Remata y la plata te llega a vos cuando se libera.</p></Aviso>
			</div>
		);
	}

	const imagen = (
		<>
			<h1 ref={encabezado} tabIndex={-1} className={titulo}>¿Es este tu QR?</h1>
			<div className={tarjeta}>
				<img src={elegido.url} alt="Imagen que elegiste" className="max-h-64 max-w-full object-contain" />
				<button type="button" className="min-h-11 text-sm font-semibold text-remata-accent underline" disabled={enviando}
					onClick={() => { setElegido(null); setFallo(null); setErrores({}); setSinMonto(false); }}>
					Elegir otra imagen
				</button>
			</div>
		</>
	);
	// Con monto fijo no sirve para cobrar ventas de precios distintos: no se puede guardar.
	if (monto) {
		return (
			<div className="flex flex-col gap-4 text-remata-ink">
				{imagen}
				<p role="alert" className="rounded-xl border border-remata-accent p-3 text-sm font-semibold">
					Este QR tiene un monto fijo de {monto}. Cada venta tiene un precio distinto: creá uno sin monto y subilo.
				</p>
			</div>
		);
	}

	return (
		<form noValidate onSubmit={(e) => void guardar(e)} className="flex flex-col gap-4 text-remata-ink">
			{imagen}
			<div className="flex flex-col gap-1">
				<label htmlFor="qr-vence" className="font-semibold">¿Cuándo vence?</label>
				<input ref={fecha} id="qr-vence" type="date" min={min} max={max} value={vence} className="field-shell min-w-0"
					aria-invalid={Boolean(errores.vence)} aria-describedby={errores.vence ? 'qr-vence-error' : undefined}
					onChange={(e) => { setVence(e.target.value); setErrores((v) => ({ ...v, vence: undefined })); }} />
				{error('qr-vence-error', errores.vence)}
			</div>
			<fieldset className="flex flex-col gap-1" aria-describedby={errores.dueno ? 'qr-dueno-error' : undefined}>
				<legend className="font-semibold">¿A nombre de quién está?</legend>
				{([['mio', `Mío${nombre ? `: ${nombre}` : ''}`], ['otro', 'De otra persona']] as const).map(([valor, texto], i) => (
					<label key={valor} className="flex min-h-11 items-center gap-3">
						<input ref={i === 0 ? primerDueno : undefined} type="radio" name="dueno" checked={dueno === valor} className="h-5 w-5 shrink-0"
							onChange={() => { setDueno(valor); setErrores((v) => ({ ...v, dueno: undefined })); }} />
						<span className="min-w-0 break-words">{texto}</span>
					</label>
				))}
				{error('qr-dueno-error', errores.dueno)}
			</fieldset>
			{dueno === 'otro' && <Aviso><p>Vamos a pedirte el carnet y una foto de los dos. Remata lo revisa en 24 horas.</p></Aviso>}
			<div className="flex flex-col gap-1">
				<label className="flex min-h-11 items-center gap-3">
					<input ref={casilla} type="checkbox" checked={sinMonto} className="h-5 w-5 shrink-0"
						aria-describedby={errores.monto ? 'qr-monto-error' : undefined}
						onChange={(e) => { setSinMonto(e.target.checked); setErrores((v) => ({ ...v, monto: undefined })); }} />
					Lo creé sin monto
				</label>
				{error('qr-monto-error', errores.monto)}
			</div>
			<p className="sr-only" aria-live="assertive">{Object.values(errores).filter(Boolean).join(' ')}</p>
			<MensajeFallo fallo={fallo} />
			<button type="submit" className={principal} disabled={enviando}>
				{enviando ? 'Guardando…' : dueno === 'otro' ? 'Continuar' : 'Guardar mi QR'}
			</button>
			<p className="text-sm text-remata-secondary">Comprobamos el nombre de todos los QR. Si no coincide, te avisamos.</p>
		</form>
	);
}
