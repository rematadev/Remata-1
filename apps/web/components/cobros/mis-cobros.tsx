'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FotoPrivada } from '@/components/evidencia/foto-privada';
import { fechaHora } from '@/lib/cobros/fechas';
import { bs, type Cobro, type Reclamo } from '@/lib/cobros/mis-cobros';
import { Aviso, principal, secundario, titulo } from './comun';
import { FormularioEntrega, FormularioRepublicar, FormularioVersion } from './formularios-cobro';
import { useMiQr } from './usar-mi-qr';
import { useMisCobros } from './usar-mis-cobros';

type Formulario = { tipo: 'entrega' | 'version' | 'republicar'; ordenId: string };
type Abrir = (formulario: Formulario) => void;

const DICE: Record<Reclamo['motivo'], string> = {
	no_llego: 'no le llegó',
	roto: 'llegó roto',
	no_es_lo_que_compre: 'no es lo que compró',
	falta_algo: 'falta algo',
};
const FALTA: Record<string, string> = {
	sin_qr: 'Cargá tu QR para que te paguemos.',
	faltan_fotos: 'Faltan las fotos para revisar tu QR.',
	en_revision: 'Estamos revisando tu QR.',
	rechazado: 'No pudimos aprobar tu QR. Cargá otro o mandá las fotos de nuevo.',
	por_regir: 'Tu QR nuevo está aprobado y todavía no rige.',
	vencido: 'Tu QR venció. Cargá uno nuevo.',
	pagos_apagados: 'Los pagos con QR están apagados por ahora.',
};

const nombreDe = (c: Cobro) => c.comprador.split(' ')[0];
const fecha = (iso: string) => `el ${fechaHora(iso)}`;

function Fotos({ rutas, alt }: { rutas: string[]; alt: string }) {
	if (!rutas.length) return null;
	return (
		<ul className="grid grid-cols-3 gap-2">
			{rutas.map((ruta, i) => (
				<li key={ruta} className="min-w-0"><FotoPrivada ruta={ruta} alt={`${alt} ${i + 1}`} className="aspect-square w-full rounded-xl object-cover" /></li>
			))}
		</ul>
	);
}

function Cuentas({ cobro }: { cobro: Cobro }) {
	// La comisión tiene un mínimo: el porcentaje se dice solo cuando es ese.
	const porcentaje = cobro.comision === Math.round((cobro.monto * 7) / 100);
	const fila = 'flex justify-between gap-4';
	return (
		<details className="text-sm">
			<summary className="flex min-h-11 cursor-pointer items-center font-semibold underline">Ver cuentas</summary>
			<dl className="flex flex-col gap-1">
				<div className={fila}><dt>Precio de venta</dt><dd className="whitespace-nowrap">{bs(cobro.monto)}</dd></div>
				<div className={fila}><dt>Comisión de Remata{porcentaje && ' (7 %)'}</dt><dd className="whitespace-nowrap">− {bs(cobro.comision)}</dd></div>
				<div className={`${fila} border-t border-remata-line pt-2 font-bold`}>
					<dt>{cobro.estado === 'frenado' ? 'Recibirías' : 'Recibís'}</dt><dd className="whitespace-nowrap">{bs(cobro.neto)}</dd>
				</div>
			</dl>
		</details>
	);
}

function Venta({ cobro, detalle, children }: { cobro: Cobro; detalle?: string; children: ReactNode }) {
	return (
		<article id={`orden-${cobro.ordenId}`} tabIndex={-1} aria-labelledby={`titulo-${cobro.ordenId}`}
			className="flex scroll-mt-20 flex-col gap-3 break-words rounded-2xl border border-remata-line bg-white p-4 focus:outline focus:outline-2 focus:outline-remata-ink">
			<div className="flex gap-3">
				<div aria-hidden="true" className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-remata-line/40">
					{cobro.foto && <img src={cobro.foto} alt="" className="h-full w-full object-cover" />}
				</div>
				<div className="min-w-0 flex-1 break-words">
					<h3 id={`titulo-${cobro.ordenId}`} className="font-bold">{cobro.titulo}</h3>
					<p className="text-sm text-remata-secondary">{detalle ?? `La compró ${cobro.comprador}`}</p>
				</div>
				<div className="shrink-0 text-right">
					{cobro.estado !== 'pagado' && cobro.estado !== 'devuelto' && (
						<p className="text-xs text-remata-secondary">{cobro.estado === 'frenado' ? 'Recibirías' : 'Recibís'}</p>
					)}
					{/* Al comprador se le devuelve todo, con la comisión incluida. */}
					<p className="whitespace-nowrap font-bold tabular-nums text-remata-accent">{bs(cobro.estado === 'devuelto' ? cobro.monto : cobro.neto)}</p>
				</div>
			</div>
			{children}
		</article>
	);
}

function ParaEntregar({ cobro, abrir }: { cobro: Cobro; abrir: Abrir }) {
	const entregable = cobro.ordenEstado === 'pago_confirmado' || cobro.ordenEstado === 'en_camino';
	const orden = (cobro.subastaId ? `/ordenes/${cobro.subastaId}` : `/ordenes/live/${cobro.ordenId}`) as Route;
	return (
		<Venta cobro={cobro}>
			<Aviso><p><b>{nombreDe(cobro)} ya pagó. Entregá tranquilo,</b> tu plata está asegurada.</p></Aviso>
			{entregable ? (
				<button type="button" className={principal} onClick={() => abrir({ tipo: 'entrega', ordenId: cobro.ordenId })}>Registrar la entrega</button>
			) : <p className="text-sm">Falta acordar la entrega. Cuando la coordinen, la registrás acá.</p>}
			<Link href={orden} className={entregable ? secundario : principal}>{entregable ? 'Ver la orden' : 'Coordinar la entrega'}</Link>
			<Cuentas cobro={cobro} />
		</Venta>
	);
}

function Esperando({ cobro }: { cobro: Cobro }) {
	const libera = cobro.entrega!.libera_en;
	return (
		<Venta cobro={cobro}>
			<Aviso>
				<p>
					{Date.now() < Date.parse(libera)
						? <><b>Se libera como máximo {fecha(libera)}.</b> Antes, si {nombreDe(cobro)} confirma.</>
						: <><b>Ya pasaron las 24 horas.</b> Todavía no figura liberado.</>}
				</p>
			</Aviso>
			<Cuentas cobro={cobro} />
		</Venta>
	);
}

function ConReclamo({ cobro, abrir }: { cobro: Cobro; abrir: Abrir }) {
	const r = cobro.reclamo;
	const quien = nombreDe(cobro);
	const ahora = Date.now();
	const decide = r && ahora < Date.parse(r.remata_vence_en) ? `Remata decide antes del ${fechaHora(r.remata_vence_en)}.` : 'El reclamo sigue en revisión.';
	const aTiempo = r && !r.version_en && ahora < Date.parse(r.vendedor_vence_en);
	return (
		<Venta cobro={cobro}>
			<p className="self-start rounded-full bg-remata-accent px-3 py-1 text-xs font-bold text-white">Pago frenado</p>
			{!r ? <p className="text-sm">El reclamo sigue en revisión.</p> : (
				<>
					<p className="text-sm font-semibold">{quien} dice que {DICE[r.motivo]}.</p>
					<blockquote className="break-words text-sm">“{r.texto}”</blockquote>
					<Fotos rutas={r.fotos} alt={`Foto de ${quien}`} />
					{cobro.agregados.map((a) => (
						<div key={a.created_at} className="flex flex-col gap-2 text-sm">
							<p className="break-words">{quien} agregó: “{a.texto}”</p>
							<Fotos rutas={a.fotos} alt={`Otra foto de ${quien}`} />
						</div>
					))}
					{r.version_en ? (
						<div className="flex flex-col gap-2 text-sm">
							<p><b>Recibimos tu versión.</b> {decide}</p>
							<p className="break-words">“{r.version_texto}”</p>
							<Fotos rutas={r.version_fotos} alt="Tu foto enviada" />
						</div>
					) : (
						<p className="text-sm">
							{aTiempo
								? <>Contanos tu versión <b>antes del {fechaHora(r.vendedor_vence_en)}</b>. </>
								: 'Pasó tu plazo para contar tu versión. '}
							{decide}
						</p>
					)}
					{aTiempo && (
						<button type="button" className={principal} onClick={() => abrir({ tipo: 'version', ordenId: cobro.ordenId })}>Contar mi versión</button>
					)}
				</>
			)}
			<Cuentas cobro={cobro} />
		</Venta>
	);
}

function Liberado({ cobro, espera }: { cobro: Cobro; espera: string | null | undefined }) {
	const falta = espera ? FALTA[espera] : undefined;
	return (
		<Venta cobro={cobro}>
			<Aviso>
				{falta ? <p><b>Ya se liberó.</b> {falta} <b>Tu plata no se pierde.</b></p>
					: <p><b>Ya se liberó.</b>{espera === null && ' Va camino a tu QR.'}</p>}
			</Aviso>
			{falta && espera !== 'pagos_apagados' && <Link href="/perfil/qr" className={principal}>Ver mi QR</Link>}
			<Cuentas cobro={cobro} />
		</Venta>
	);
}

function Grupo({ id, nombre, cobros, children }: { id: string; nombre: string; cobros: Cobro[]; children: (c: Cobro) => ReactNode }) {
	if (!cobros.length) return null;
	return (
		<section aria-labelledby={id} className="flex flex-col gap-3">
			<h2 id={id} className="text-lg font-bold">{nombre}</h2>
			{cobros.map((c) => <div key={c.ordenId}>{children(c)}</div>)}
		</section>
	);
}

export function MisCobros({ usuarioId }: { usuarioId: string }) {
	const { datos, fallo, releer } = useMisCobros(usuarioId);
	const qr = useMiQr(usuarioId);
	const [formulario, setFormulario] = useState<Formulario | null>(null);
	const [novedad, setNovedad] = useState<{ ordenId: string; estado: Cobro['estado']; texto: string } | null>(null);
	const [enfocar, setEnfocar] = useState<string | null>(null);
	const abridor = useRef<HTMLElement | null>(null);
	const enlazado = useRef(false);

	useEffect(() => {
		if (!datos || enlazado.current) return;
		enlazado.current = true;
		const id = window.location.hash.slice(1);
		const destino = id.startsWith('orden-') ? document.getElementById(id) : null;
		destino?.scrollIntoView?.();
		destino?.focus({ preventScroll: true });
	}, [datos]);

	// Recién acá el formulario ya se desmontó y la tarjeta quedó en su grupo nuevo.
	useEffect(() => {
		if (!enfocar || formulario) return;
		const destino = abridor.current?.isConnected ? abridor.current : document.getElementById(`orden-${enfocar}`);
		destino?.focus();
		setEnfocar(null);
	}, [enfocar, formulario]);

	const abrir: Abrir = (nuevo) => {
		abridor.current = document.activeElement as HTMLElement | null;
		setNovedad(null);
		setFormulario(nuevo);
	};
	const cerrar = () => {
		if (formulario) setEnfocar(formulario.ordenId);
		setFormulario(null);
	};
	const enviado = (respuesta: Record<string, unknown>) => {
		const libera = typeof respuesta.libera_en === 'string' ? ` Se libera como máximo ${fecha(respuesta.libera_en)}.` : '';
		if (formulario) {
			const { ordenId, tipo } = formulario;
			setNovedad(tipo === 'entrega' ? { ordenId, estado: 'retenido', texto: `Entrega registrada.${libera}` }
				: tipo === 'version' ? { ordenId, estado: 'frenado', texto: 'Recibimos tu versión.' }
					: { ordenId, estado: 'devuelto', texto: 'Listo. El producto quedó en “Sin publicar”.' });
		}
		cerrar();
	};

	const cobros = datos?.cobros ?? [];
	const de = (...estados: Cobro['estado'][]) => cobros.filter((c) => estados.includes(c.estado));
	const porEntregar = de('retenido').filter((c) => !c.entrega);
	const entregados = de('retenido').filter((c) => c.entrega);
	const frenados = de('frenado');
	const liberados = de('por_pagar');
	const seguros = [...porEntregar, ...entregados, ...liberados];
	const suma = (lista: Cobro[]) => lista.reduce((total, c) => total + c.neto, 0);
	const espera = qr.datos ? qr.datos.espera : undefined;
	// El aviso vale mientras el cobro siga como cuando se envió.
	const vigente = novedad && cobros.some((c) => c.ordenId === novedad.ordenId && c.estado === novedad.estado);
	const abierto = formulario && cobros.find((c) => c.ordenId === formulario.ordenId);
	const envio = formulario && { usuarioId, ordenId: formulario.ordenId, onCerrar: cerrar, onEnviado: enviado, releer };

	return (
		<div className="flex flex-col gap-4 text-remata-ink">
			<h1 className={titulo}>Mis cobros</h1>
			<p role="status" aria-label="Novedades" className="text-sm font-semibold empty:hidden">{vigente && novedad.texto}</p>
			{fallo && (
				<div className="flex flex-col gap-2">
					<p role="alert" className="text-sm font-semibold text-red-700">
						{datos ? 'No pudimos actualizar tus cobros. Revisá tu conexión.' : 'No pudimos cargar tus cobros. Revisá tu conexión.'}
					</p>
					<button type="button" className={secundario} onClick={() => void releer()}>Reintentar</button>
				</div>
			)}
			{!datos && !fallo && <p role="status">Cargando tus cobros…</p>}
			{datos?.suspendida && (
				<Aviso>
					<p><b>Tu cuenta está suspendida.</b> No podemos mostrar tus cobros. Si tenés plata retenida, no se libera sola: la decide Remata.</p>
				</Aviso>
			)}
			{datos && !datos.suspendida && !cobros.length && (
				<Aviso>
					<p className="font-bold">Todavía no tenés cobros.</p>
					<p>
						Cuando alguien te paga con QR, la plata queda retenida. Entregás y registrás una foto. Se libera cuando el comprador
						confirma, o a las 24 horas de registrada la entrega si no reclama, y te llega a tu QR con la comisión de Remata ya descontada.
					</p>
					<Link href="/perfil/qr" className="inline-flex min-h-11 items-center font-semibold text-remata-accent underline">Ver mi QR</Link>
				</Aviso>
			)}
			{(seguros.length > 0 || frenados.length > 0) && (
				<section aria-label="Total por cobrar" className="flex flex-col gap-1 rounded-2xl border border-remata-line bg-white p-4">
					<p>Vas a cobrar</p>
					<p className="text-3xl font-bold tabular-nums text-remata-accent">{bs(suma(seguros))}</p>
					{seguros.length > 0 && <p className="text-sm text-remata-secondary">Los compradores ya pagaron. La comisión de Remata ya está descontada.</p>}
					{frenados.length > 0 && (
						<p className="text-sm text-remata-secondary">
							<b>Aparte, {bs(suma(frenados))} frenados</b> por {frenados.length === 1 ? 'un reclamo' : 'reclamos'}.
						</p>
					)}
				</section>
			)}
			<Grupo id="para-entregar" nombre="Para entregar" cobros={porEntregar}>{(c) => <ParaEntregar cobro={c} abrir={abrir} />}</Grupo>
			<Grupo id="esperando" nombre="Entregado, falta que se libere" cobros={entregados}>{(c) => <Esperando cobro={c} />}</Grupo>
			<Grupo id="reclamos" nombre="Con un reclamo" cobros={frenados}>{(c) => <ConReclamo cobro={c} abrir={abrir} />}</Grupo>
			<Grupo id="liberados" nombre="Liberado, falta que te llegue" cobros={liberados}>{(c) => <Liberado cobro={c} espera={espera} />}</Grupo>
			<Grupo id="cobrados" nombre="Ya cobrados" cobros={de('pagado')}>
				{(c) => (
					<Venta cobro={c} detalle={c.pagadoEn ? `Enviado a tu QR ${fecha(c.pagadoEn)}` : 'Enviado a tu QR'}>
						{c.explicacion && <p className="break-words text-sm">Remata: {c.explicacion}</p>}
					</Venta>
				)}
			</Grupo>
			<Grupo id="devueltos" nombre="Devueltos al comprador" cobros={de('devuelto')}>
				{(c) => (
					<Venta cobro={c}>
						<p className="text-sm">Esta plata se le devuelve al comprador.</p>
						{c.explicacion && <p className="break-words text-sm">Remata: {c.explicacion}</p>}
						{c.republicado ? (
							<Link href="/mis-subastas" className={secundario}>Ver en mis publicaciones</Link>
						) : (
							<button type="button" className={secundario} onClick={() => abrir({ tipo: 'republicar', ordenId: c.ordenId })}>Volver a publicar</button>
						)}
					</Venta>
				)}
			</Grupo>
			{envio && formulario.tipo === 'entrega' && <FormularioEntrega key={formulario.ordenId} cobro={abierto ?? undefined} {...envio} />}
			{envio && formulario.tipo === 'republicar' && <FormularioRepublicar key={formulario.ordenId} cobro={abierto ?? undefined} {...envio} />}
			{envio && formulario.tipo === 'version' && <FormularioVersion key={formulario.ordenId} cobro={abierto ?? undefined} {...envio} />}
		</div>
	);
}
