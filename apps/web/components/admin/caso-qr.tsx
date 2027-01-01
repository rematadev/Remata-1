'use client';

import { Image as IconoFoto, QrCode } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { adminDelNavegador, type CasoQr } from '@/lib/admin/pagos';
import { fechaLarga } from '@/lib/cobros/fechas';
import { abrirImagen } from '@/lib/cobros/imagen';
import { buscarQr } from '@/lib/cobros/leer-qr';
import { antesDe, Confirmar, cuando, dinero, Dialogo, Etiqueta, nombreCorto, useAccion, type Envio } from './comun';

type Lectura = 'leyendo' | 'coincide' | 'distinto' | 'ilegible' | 'sin_imagen';
const LECTURA: Record<Lectura, string> = {
	leyendo: 'Leyendo el QR de la imagen…',
	coincide: 'La imagen coincide con el QR al que se le paga.',
	distinto: 'La imagen NO coincide con el QR al que se le pagaría. No lo apruebes: rechazalo.',
	ilegible: 'No pudimos leer el QR de la imagen. No se puede aprobar.',
	sin_imagen: 'No pudimos cargar la imagen del QR.',
};
const TIPOS = [['frente', 'carnet, frente'], ['dorso', 'carnet, dorso'], ['con_carnet', 'con carnet y papel']] as const;

type Props = Envio & {
	caso: CasoQr; ahora: number; abiertas: ReadonlySet<string>;
	onAbierta(clave: string): void; onResuelto(texto: string): void;
};

function useImagenQr(ruta: string, contenido: string) {
	const [url, setUrl] = useState<string | null>(null);
	const [lectura, setLectura] = useState<Lectura>('leyendo');
	const [intento, setIntento] = useState(0);
	useEffect(() => {
		let vivo = true;
		let propia: string | undefined;
		setUrl(null);
		setLectura('leyendo');
		void (async () => {
			const blob = await adminDelNavegador()?.bajar('qr-cobro', ruta);
			if (!vivo) return;
			if (!blob) return setLectura('sin_imagen');
			propia = URL.createObjectURL(blob);
			setUrl(propia);
			const imagen = await abrirImagen(blob).catch(() => null);
			const leido = imagen ? await buscarQr(imagen).catch(() => null) : null;
			if (vivo) setLectura(leido === null ? 'ilegible' : leido.trim() === contenido.trim() ? 'coincide' : 'distinto');
		})();
		return () => { vivo = false; if (propia) URL.revokeObjectURL(propia); };
	}, [ruta, contenido, intento]);
	return { url, lectura, reintentar: () => setIntento((n) => n + 1) };
}

export function CasoDeQr({ caso: c, ahora, abiertas, onAbierta, onResuelto, ...envio }: Props) {
	const vendedor = nombreCorto(c.vendedor_nombre);
	const titular = c.titular_nombre ?? '';
	const { url, lectura, reintentar } = useImagenQr(c.imagen_path, c.contenido);
	const { enviando, error, nota, setError, enviar } = useAccion(envio);
	const [marcados, setMarcados] = useState<boolean[]>([]);
	const [carnet, setCarnet] = useState('');
	const [intentado, setIntentado] = useState(false);
	const [rechazando, setRechazando] = useState(false);
	const [foto, setFoto] = useState<{ titulo: string; url: string } | null>(null);
	const [errorFoto, setErrorFoto] = useState('');
	const [abriendo, setAbriendo] = useState(false);
	const ocupadoFoto = useRef(false);
	const urlFoto = useRef<string | null>(null);
	const vivo = useRef(true);
	// Un reenvío del vendedor cambia `enviado_en`: las fotos nuevas hay que abrirlas de nuevo.
	const clave = (persona: string, tipo: string) => `${c.qr_id}:${c.enviado_en}:${persona}:${tipo}`;
	const personas = c.de_otra_persona
		? [['vendedor', vendedor, `${c.vendedor_nombre}, vende`], ['titular', nombreCorto(titular), `${titular}, titular del QR`]] as const
		: [];
	const controles = c.de_otra_persona
		? [`Al escanear el QR aparece ${titular}`, 'Las caras coinciden con los carnets', 'Los dos carnets están vigentes y son mayores de edad',
			`El papel dice Remata, la fecha y @${c.vendedor_usuario}`]
		: [`Al escanear el QR aparece ${c.vendedor_nombre}`];

	const soltarFoto = useCallback(() => {
		if (urlFoto.current) URL.revokeObjectURL(urlFoto.current);
		urlFoto.current = null;
		setFoto(null);
	}, []);
	useEffect(() => {
		vivo.current = true;
		return () => { vivo.current = false; soltarFoto(); };
	}, [soltarFoto]);

	async function abrirFoto(persona: string, tipo: string, titulo: string) {
		const fuente = adminDelNavegador();
		if (!fuente || ocupadoFoto.current) return;
		ocupadoFoto.current = true;
		setAbriendo(true);
		setErrorFoto('');
		const r = await fuente.accion('abrir_foto_qr', { p_qr_id: c.qr_id, p_persona: persona, p_tipo: tipo });
		if (!r.ok) setErrorFoto(r.error);
		else {
			const blob = typeof r.data.path === 'string' ? await fuente.bajar('revision-qr', r.data.path) : null;
			if (vivo.current) {
				if (!blob) setErrorFoto('No pudimos mostrar la foto. Volvé a intentar.');
				else {
					urlFoto.current = URL.createObjectURL(blob);
					setFoto({ titulo, url: urlFoto.current });
					onAbierta(clave(persona, tipo));
				}
			}
		}
		ocupadoFoto.current = false;
		setAbriendo(false);
	}

	const problema = !controles.every((_, i) => marcados[i])
		? (c.de_otra_persona ? 'Para aprobar, comprobá los cuatro puntos.' : 'Para aprobar, comprobá el nombre.')
		: personas.some(([p]) => TIPOS.some(([t]) => !abiertas.has(clave(p, t)))) ? 'Abrí las seis fotos antes de aprobar.'
			: c.de_otra_persona && !carnet.trim() ? 'Escribí el número de carnet del titular.' : '';
	// Se muestra recién al intentar aprobar, y se va solo cuando se completa.
	const falta = intentado ? problema : '';

	function aprobar() {
		setIntentado(!!problema);
		setError('');
		if (problema) return;
		void enviar('aprobar_qr_cobro', {
			p_qr_id: c.qr_id, p_nombre_coincide: true, p_caras_coinciden: c.de_otra_persona, p_carnets_vigentes: c.de_otra_persona,
			p_papel_correcto: c.de_otra_persona, p_carnet_titular: c.de_otra_persona ? carnet : null,
		}, (data) => {
			setCarnet('');
			const rige = typeof data.rige_desde === 'string' && Date.parse(data.rige_desde) > Date.now() ? data.rige_desde : null;
			onResuelto([
				'QR aprobado.',
				rige ? `Empieza a usarse ${cuando(rige, Date.now())}.` : `Los cobros de ${vendedor} ya pueden salir.`,
				c.de_otra_persona ? (data.fotos_borradas === true ? 'Ya borramos las fotos.' : 'Se van a borrar las fotos.') : '',
			].filter(Boolean).join(' '));
		});
	}

	return (
		<>
			<div className="flex flex-col gap-1.5">
				<Etiqueta><QrCode size={16} aria-hidden="true" />QR para revisar</Etiqueta>
				<h2 tabIndex={-1} data-titulo className="text-lg font-bold">
					{c.de_otra_persona ? `El QR está a nombre de ${titular}` : `Comprobá el nombre del QR de ${c.vendedor_nombre}`}
				</h2>
				<p className="text-sm text-remata-secondary">
					Lo cargó {c.vendedor_nombre}{c.vendedor_usuario && `, @${c.vendedor_usuario}`} · Responder {antesDe(c.revision_vence_en, ahora)}
					{Date.parse(c.revision_vence_en) <= ahora && ' · Atrasado'}
					{c.retenido > 0 && ` · Tiene ${dinero(c.retenido)} retenidos`}
				</p>
				<p className="text-sm text-remata-secondary">
					Vence el {fechaLarga(c.vence_en)}
					{c.es_cambio && ' · Es un cambio de QR'}
					{c.rechazos_previos > 0 && ` · ${c.rechazos_previos} ${c.rechazos_previos === 1 ? 'rechazo previo' : 'rechazos previos'}`}
				</p>
			</div>
			{c.cuenta_suspendida && <p className="font-semibold text-remata-red-live">La cuenta está suspendida.</p>}

			<div className="flex flex-col items-center gap-2">
				{url && <img src={url} alt={`QR que cargó ${c.vendedor_nombre}`} className="max-h-80 w-full max-w-xs rounded-xl border border-remata-line object-contain" />}
				<p aria-live="polite" className={lectura === 'coincide' || lectura === 'leyendo' ? 'text-sm' : 'text-sm font-semibold text-remata-red-live'}>
					{LECTURA[lectura]}
				</p>
				{lectura === 'sin_imagen' && <button type="button" className={secundario} onClick={reintentar}>Volver a cargar la imagen</button>}
			</div>

			{!c.puede_revisar ? <p className="font-semibold">No podés revisar este QR: es tuyo, tiene relación con vos o es de alguien del equipo. Lo tiene que revisar otra persona; si es de alguien del equipo, el Dueño.</p> : (
				<>
					{c.de_otra_persona && (
						<>
							<p className="text-sm">Cada foto que abrís queda registrada con tu nombre.</p>
							<div className="grid gap-5 md:grid-cols-2">
								{personas.map(([persona, nombre, encabezado]) => (
									<section key={persona} className="flex min-w-0 flex-col gap-2">
										<h3 className="font-bold">{encabezado}</h3>
										{TIPOS.map(([tipo, texto]) => (
											<button key={tipo} type="button" disabled={abriendo}
												className="flex min-h-12 items-center gap-2 rounded-2xl border border-remata-line bg-remata-surface-soft px-3 py-2 text-left text-sm font-semibold hover:bg-remata-line disabled:opacity-60"
												onClick={() => void abrirFoto(persona, tipo, `${nombre}: ${texto}`)}>
												<IconoFoto size={18} aria-hidden="true" className="shrink-0" />
												<span className="min-w-0 flex-1">{nombre}: {texto}</span>
												{abiertas.has(clave(persona, tipo)) && <span className="text-xs font-normal">Ya la abriste</span>}
											</button>
										))}
									</section>
								))}
							</div>
							{errorFoto && <p role="alert" className="text-sm font-semibold text-remata-red-live">{errorFoto}</p>}
						</>
					)}
					<fieldset className="min-w-0">
						<legend className="font-bold">Marcá lo que comprobaste</legend>
						{controles.map((texto, i) => (
							<label key={texto} className="flex min-h-12 items-center gap-3 border-b border-remata-line py-2">
								<input type="checkbox" className="size-5 shrink-0 accent-remata-accent" checked={!!marcados[i]}
									onChange={(e) => { const v = e.target.checked; setMarcados((m) => Object.assign([...m], { [i]: v })); }} />
								{texto}
							</label>
						))}
					</fieldset>
					{c.de_otra_persona && (
						<label className="flex flex-col gap-1.5 font-bold">
							Número de carnet del titular
							<input type="text" value={carnet} autoComplete="off" spellCheck={false} maxLength={30}
								onChange={(e) => setCarnet(e.target.value)}
								className="min-h-12 w-full rounded-2xl border border-remata-control-outline px-3 font-normal" />
						</label>
					)}
					{(falta || (!rechazando && error)) && <p role="alert" className="text-sm font-semibold text-remata-red-live">{falta || error}</p>}
					{!falta && !rechazando && nota && <p className="text-sm">{nota}</p>}
					<div className="flex flex-wrap gap-2.5">
						<button type="button" className={`${principal} flex-1 basis-52`} disabled={enviando || lectura !== 'coincide'} onClick={aprobar}>
							Aprobar el QR
						</button>
						<button type="button" className={`${secundario} flex-1 basis-52`} disabled={enviando}
							onClick={() => { setError(''); setIntentado(false); setRechazando(true); }}>
							Rechazar
						</button>
					</div>
					{c.de_otra_persona && <p className="text-sm text-remata-secondary">Las fotos se borran cuando decidas. Queda registrado quién las vio.</p>}
				</>
			)}

			{rechazando && (
				<Confirmar titulo="¿Rechazar este QR?"
					texto={`${vendedor} puede corregirlo o cargar otro.${c.retenido > 0 ? ` Sus ${dinero(c.retenido)} siguen retenidos.` : ''}`}
					etiqueta={`Motivo para ${vendedor}`} si="Sí, rechazar" ocupado={enviando} error={error} nota={nota}
					onCerrar={() => { setRechazando(false); setError(''); }}
					onSi={(motivo) => void enviar('rechazar_qr_cobro', { p_qr_id: c.qr_id, p_motivo: motivo }, (data) => {
						setCarnet('');
						const fotos = c.de_otra_persona ? (data.fotos_borradas === true ? ' Ya borramos las fotos.' : ' Se van a borrar las fotos.') : '';
						onResuelto(`QR rechazado. ${vendedor} ya puede ver el motivo.${fotos}`);
					})} />
			)}
			{foto && (
				<Dialogo titulo={foto.titulo} onCerrar={soltarFoto}>
					<img src={foto.url} alt={foto.titulo} className="max-h-[60dvh] w-full object-contain" />
					<button type="button" className={secundario} onClick={soltarFoto}>Cerrar</button>
				</Dialogo>
			)}
		</>
	);
}
