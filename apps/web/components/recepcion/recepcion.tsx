'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Check, Clock, Pause, ShieldCheck } from 'lucide-react';
import { principal, secundario, titulo as claseTitulo } from '@/components/cobros/comun';
import { FotoPrivada } from '@/components/evidencia/foto-privada';
import { usePagadaEnPantalla } from '@/components/pagos/recien-pagada';
import { evidenciaDelNavegador } from '@/lib/evidencia/fuente';
import type { Compra } from '@/lib/recepcion/leer';
import { antesDe, cuando } from '@/lib/recepcion/tiempo';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { Formulario } from './formulario';
import { useRecepcion } from './usar-recepcion';

type Props = {
	ordenId: string;
	usuarioId: string;
	titulo: string;
	foto?: string | null;
	vendedor: string;
	/** Solo si hay una pantalla donde calificar esta orden. */
	calificarHref?: string;
};

type Vista = 'orden' | 'reclamo' | 'agregar';
type Paso = { titulo: ReactNode; detalle?: ReactNode; hecho?: boolean; ahora?: boolean };

export function Recepcion({ ordenId, usuarioId, titulo, foto, vendedor: nombreVendedor, calificarHref }: Props) {
	const { compra, fallo, releer, ahora } = useRecepcion(ordenId, usuarioId);
	const [vista, setVista] = useState<Vista>('orden');
	const [enviado, setEnviado] = useState('');
	const pagadaEnPantalla = usePagadaEnPantalla(ordenId);
	const caja = useRef<HTMLElement>(null);
	const vistaPrevia = useRef(vista);
	const vendedor = nombreVendedor.split(' ')[0];

	useEffect(() => {
		if (vistaPrevia.current === vista) return;
		vistaPrevia.current = vista;
		caja.current?.querySelector('h2')?.focus();
	}, [vista]);

	if (compra === null || (compra?.fase === 'camino' && pagadaEnPantalla && vista === 'orden')) return null;

	// Con el formulario abierto solo se reemplaza si el caso ya no lo admite.
	const cerrado = compra && vista !== 'orden' && (vista === 'reclamo'
		? compra.fase !== 'camino' && compra.fase !== 'entregado'
		: compra.fase !== 'revision');

	const volver = () => setVista('orden');

	return (
		<section ref={caja} aria-label="Tu compra" className="flex min-w-0 flex-col gap-4 rounded-2xl border border-remata-line bg-white p-4 [overflow-wrap:anywhere] sm:p-6">
			{fallo && (
				<p role="alert" className="text-sm font-semibold text-remata-red-live">
					No pudimos actualizar tu compra. Revisá tu conexión.
					<button type="button" className="ml-2 min-h-11 underline" onClick={() => void releer()}>Reintentar</button>
				</p>
			)}
			{!compra ? !fallo && <p role="status" className="text-sm text-remata-secondary">Cargando tu compra…</p> : vista !== 'orden' ? (
				<>
					<button type="button" className="min-h-11 self-start text-sm font-bold text-remata-ink underline" onClick={volver}>Volver a la orden</button>
					{cerrado ? (
						<p role="status" className="font-semibold text-remata-ink">
							{compra.fase === 'revision' ? 'Esta compra ya tiene un reclamo.' : 'Esta compra ya se cerró y no se puede enviar. Volvé a la orden para ver cómo quedó.'}
						</p>
					) : (
						<Formulario ordenId={ordenId} usuarioId={usuarioId} vendedor={vendedor} tipo={vista} entregado={Boolean(compra.entrega)}
							alEnviar={async () => {
								setEnviado(vista === 'agregar' ? 'Recibimos tu información.' : 'Recibimos tu reclamo.');
								await releer();
								setVista('orden');
							}} />
					)}
				</>
			) : (
				<>
					<p role="status" className="text-sm font-semibold text-remata-ink empty:hidden">{compra.fase === 'revision' && enviado}</p>
					<Orden compra={compra} ahora={ahora()} ordenId={ordenId} titulo={titulo} foto={foto} vendedor={vendedor}
						nombreVendedor={nombreVendedor} calificarHref={calificarHref} releer={releer}
						abrir={(v) => { setEnviado(''); setVista(v); }} />
				</>
			)}
		</section>
	);
}

type OrdenProps = {
	compra: Compra; ahora: number; ordenId: string; titulo: string; foto?: string | null; vendedor: string;
	nombreVendedor: string; calificarHref?: string; releer(): Promise<void>; abrir(vista: Vista): void;
};

function Orden({ compra, ahora, ordenId, titulo, foto, vendedor, nombreVendedor, calificarHref, releer, abrir }: OrdenProps) {
	const { fase, entrega, reclamo, resolucion, acordado, devuelta } = compra;
	const monto = formatPrecioCentavos(compra.pago.monto, compra.pago.moneda);

	const encabezado = (texto: string) => <h2 tabIndex={-1} className={claseTitulo}>{texto}</h2>;
	const producto = (
		<div className="flex min-w-0 items-center gap-3">
			{foto && <img src={foto} alt="" className="h-14 w-14 shrink-0 rounded-xl bg-remata-surface-soft object-cover" />}
			<div className="min-w-0 flex-1">
				<p className="font-bold text-remata-ink">{titulo}</p>
				<p className="text-sm text-remata-secondary">{nombreVendedor}</p>
			</div>
			<p className="whitespace-nowrap font-bold tabular-nums text-remata-accent">{monto}</p>
		</div>
	);
	const problema = <button type="button" className={secundario} onClick={() => abrir('reclamo')}>Tengo un problema</button>;

	if (fase === 'camino') {
		const lugar = acordado && (acordado.modalidad === 'pickup' ? 'retirándolo en persona' : `en ${acordado.direccion}`);
		const acuerdo = acordado ? `${cuando(acordado.horario, ahora)}, ${lugar}.` : 'Falta acordar el lugar y la hora.';
		return (
			<>
				<Etiqueta icono={<ShieldCheck size={16} aria-hidden="true" />}>Pago protegido</Etiqueta>
				{encabezado(`“${titulo}” está en camino`)}
				{producto}
				<Pasos pasos={[
					{ titulo: `Pagaste ${monto}`, detalle: 'La plata está retenida.', hecho: true },
					{ titulo: 'Entrega', detalle: <span className="inline-block first-letter:uppercase">{acuerdo}</span>, ahora: true },
					{ titulo: 'Revisás y confirmás', detalle: 'Tenés 24 horas desde la entrega.' },
					{ titulo: `${vendedor} cobra` },
				]} />
				{acordado ? (
					<Dialogo abre="Ver la entrega" clase={principal} titulo="La entrega">
						{(cerrar) => (
							<>
								<p>{acordado.modalidad === 'pickup' ? 'Retiro en persona' : 'Delivery'}: {acuerdo}</p>
								<button type="button" className={secundario} onClick={cerrar}>Cerrar</button>
							</>
						)}
					</Dialogo>
				) : (compra.orden.estado === 'pendiente_coordinacion' || compra.orden.estado === 'coordinando') && (
					<a href="#coordinacion" className={principal}>Coordinar la entrega</a>
				)}
				{problema}
			</>
		);
	}

	const confirmar = (texto: string, clase: string) => (
		<Confirmar ordenId={ordenId} titulo={titulo} vendedor={vendedor} texto={texto} clase={clase} releer={releer} />
	);

	if (fase === 'entregado' && entrega) {
		const aTiempo = ahora < Date.parse(entrega.libera_en);
		return (
			<>
				{encabezado(`¿Recibiste “${titulo}”?`)}
				<figure className="overflow-hidden rounded-2xl bg-remata-surface-soft">
					<FotoPrivada ruta={entrega.foto_path} alt="Foto de la entrega" className="h-44 w-full object-cover" />
					<figcaption className="px-4 py-2 text-sm">Foto de la entrega, {cuando(entrega.registrada_en, ahora)}</figcaption>
				</figure>
				<p>Revisala con calma: que sea la que compraste y que funcione.</p>
				{confirmar('Recibí mi producto', principal)}
				{aTiempo && problema}
				<div className="flex gap-3 rounded-2xl bg-remata-surface-ice p-4 text-sm" aria-live="polite">
					<Clock size={20} aria-hidden="true" className="shrink-0" />
					{aTiempo ? (
						<p><b>Tenés hasta {cuando(entrega.libera_en, ahora)}.</b> Si no confirmás ni reclamás, el pago le llega a {vendedor} y ya no se puede frenar.</p>
					) : (
						<p><b>Pasaron las 24 horas: ya no podés reclamar.</b> Podés confirmar que lo recibiste.</p>
					)}
				</div>
				{producto}
			</>
		);
	}

	if (fase === 'revision' && reclamo) {
		const atrasado = ahora >= Date.parse(reclamo.remata_vence_en);
		const sinVersion = !reclamo.version_en && ahora >= Date.parse(reclamo.vendedor_vence_en);
		const respondio = Boolean(reclamo.version_en) || sinVersion;
		return (
			<>
				<Etiqueta icono={<Pause size={16} aria-hidden="true" />}>Pago frenado</Etiqueta>
				{encabezado('Estamos revisando tu reclamo')}
				<p aria-live="polite">
					{atrasado ? (
						<>El plazo para responderte ya pasó. La plata sigue retenida y lo seguimos revisando.</>
					) : (
						<>{vendedor} no cobra hasta que Remata decida. Te respondemos <b>{antesDe(reclamo.remata_vence_en, ahora)}</b>.</>
					)}
				</p>
				<Pasos pasos={[
					{ titulo: 'Recibimos tu reclamo', detalle: <span className="inline-block first-letter:uppercase">{cuando(reclamo.created_at, ahora)}</span>, hecho: true },
					{
						titulo: sinVersion ? `${vendedor} no mandó su versión` : `${vendedor} cuenta su versión`,
						detalle: reclamo.version_texto && (
							<>
								<span className="block whitespace-pre-line">{reclamo.version_texto}</span>
								{reclamo.version_fotos.map((ruta, i) => (
									<FotoPrivada key={ruta} ruta={ruta} alt={`Foto de ${vendedor} ${i + 1}`} className="mt-2 max-h-40 rounded-xl" />
								))}
							</>
						),
						hecho: respondio, ahora: !respondio,
					},
					{ titulo: 'Remata decide', detalle: `Se le paga a ${vendedor} o te devolvemos los ${monto}.`, ahora: respondio },
				]} />
				<button type="button" className={secundario} onClick={() => abrir('agregar')}>Agregar información</button>
				{(entrega || reclamo.motivo === 'no_llego') && confirmar('Se arregló: recibí mi producto', 'min-h-11 text-sm font-semibold underline underline-offset-4')}
				{producto}
			</>
		);
	}

	if (fase === 'devolucion') {
		return (
			<>
				<Etiqueta icono={devuelta ? <Check size={16} aria-hidden="true" /> : <Clock size={16} aria-hidden="true" />}>
					{devuelta ? 'Devolución hecha' : 'Devolución en camino'}
				</Etiqueta>
				{encabezado(devuelta ? `Ya te devolvimos los ${monto}` : `Te devolvemos los ${monto}`)}
				<p className="whitespace-pre-line">{resolucion?.explicacion ?? 'Cuando entró tu pago, la compra ya no se podía completar.'}</p>
				<Pasos pasos={[
					resolucion
						? { titulo: reclamo ? 'Remata resolvió tu reclamo' : 'Remata resolvió el caso', detalle: <span className="inline-block first-letter:uppercase">{cuando(resolucion.created_at, ahora)}</span>, hecho: true }
						: { titulo: 'Recibimos tu pago', hecho: true },
					{ titulo: 'Preparamos la devolución', detalle: !devuelta && 'Te avisamos cuando salga.', hecho: devuelta, ahora: !devuelta },
					{ titulo: 'Te llega la plata', hecho: devuelta },
				]} />
				{producto}
			</>
		);
	}

	if (fase === 'cancelada') {
		return (
			<>
				{encabezado('Esta compra se canceló')}
				<p>Tus {monto} siguen retenidos y lo estamos revisando.</p>
				{producto}
			</>
		);
	}

	// Sin reclamo ni resolución: el último cambio de la orden dice si fue antes o después del plazo.
	const porPlazo = !resolucion && reclamo?.estado !== 'cerrado_comprador' && entrega
		&& Date.parse(compra.orden.updated_at) >= Date.parse(entrega.libera_en);
	return (
		<>
			<Etiqueta icono={<Check size={16} aria-hidden="true" />}>Compra terminada</Etiqueta>
			{resolucion ? (
				<>
					{encabezado(reclamo ? 'Revisamos tu reclamo' : 'Revisamos tu compra')}
					<p>Ordenamos el pago a {vendedor}. Esto es lo que respondió Remata:</p>
					<p className="whitespace-pre-line rounded-2xl bg-remata-surface-ice p-4">{resolucion.explicacion}</p>
				</>
			) : porPlazo ? (
				<>
					{encabezado('Compra terminada')}
					<p>Pasaron las 24 horas sin reclamos y ordenamos el pago a {vendedor}.</p>
				</>
			) : (
				<>
					{encabezado('¡Listo, que la disfrutes!')}
					<p>Ya ordenamos el pago a {vendedor}.</p>
				</>
			)}
			{producto}
			{calificarHref && <Link href={calificarHref as Route} className={principal}>Calificar a {vendedor}</Link>}
			<Link href={'/mis-ordenes' as Route} className={secundario}>Ver mis órdenes</Link>
		</>
	);
}

function Etiqueta({ icono, children }: { icono: ReactNode; children: ReactNode }) {
	return (
		<p className="flex w-max max-w-full items-center gap-1.5 rounded-full bg-remata-surface-ice px-3 py-1 text-sm font-bold text-remata-ink">
			{icono}{children}
		</p>
	);
}

function Pasos({ pasos }: { pasos: Paso[] }) {
	return (
		<ol className="flex flex-col">
			{pasos.map((p, i) => (
				<li key={i} aria-current={p.ahora ? 'step' : undefined} className="flex gap-3">
					<div aria-hidden="true" className="flex flex-col items-center">
						<span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
							p.hecho ? 'bg-remata-ink text-white' : p.ahora ? 'border-[6px] border-remata-accent' : 'border-2 border-remata-secondary'
						}`}>
							{p.hecho && <Check size={12} strokeWidth={3} />}
						</span>
						{i < pasos.length - 1 && <span className="w-0.5 flex-1 bg-remata-line" />}
					</div>
					<div className="min-w-0 pb-4">
						{p.hecho && <span className="sr-only">Hecho: </span>}
						<b className={p.ahora ? 'text-remata-accent' : 'text-remata-ink'}>{p.titulo}</b>
						{p.detalle && <div className="text-sm text-remata-secondary">{p.detalle}</div>}
					</div>
				</li>
			))}
		</ol>
	);
}

/** Diálogo nativo que devuelve el foco a lo que lo abrió. */
function Dialogo({ abre, clase, titulo, children }: {
	abre: string; clase: string; titulo: string; children(cerrar: () => void): ReactNode;
}) {
	const [abierto, setAbierto] = useState(false);
	const dialogo = useRef<HTMLDialogElement>(null);
	const boton = useRef<HTMLButtonElement>(null);
	const cerrar = () => dialogo.current?.close();
	useEffect(() => {
		if (abierto) dialogo.current?.showModal();
	}, [abierto]);

	return (
		<>
			<button ref={boton} type="button" className={clase} onClick={() => setAbierto(true)}>{abre}</button>
			{abierto && (
				<dialog ref={dialogo} aria-label={titulo} onClose={() => { setAbierto(false); boton.current?.focus(); }}
					className="m-auto max-h-[90dvh] w-full max-w-md overflow-auto rounded-2xl p-5 text-remata-ink backdrop:bg-remata-ink/65">
					<div className="flex flex-col gap-4">
						<h3 className="text-lg font-bold">{titulo}</h3>
						{children(cerrar)}
					</div>
				</dialog>
			)}
		</>
	);
}

function Confirmar({ ordenId, titulo, vendedor, texto, clase, releer }: {
	ordenId: string; titulo: string; vendedor: string; texto: string; clase: string; releer(): Promise<void>;
}) {
	const [error, setError] = useState('');
	const [ocupado, setOcupado] = useState(false);
	const enviando = useRef(false);

	async function confirmar(cerrar: () => void) {
		const fuente = evidenciaDelNavegador();
		if (!fuente || enviando.current) return;
		enviando.current = true;
		setOcupado(true);
		setError('');
		const r = await fuente.accion('confirmar_recepcion', { p_orden_id: ordenId });
		if (r.ok) {
			cerrar();
			await releer();
		} else setError(r.error);
		setOcupado(false);
		enviando.current = false;
	}

	return (
		<Dialogo abre={texto} clase={clase} titulo={`¿Está todo bien con “${titulo}”?`}>
			{(cerrar) => (
				<>
					<p>Al confirmar, {vendedor} cobra. <b>Después no vas a poder reclamar.</b></p>
					{error && <p role="alert" className="text-sm font-semibold text-remata-red-live">{error}</p>}
					<button type="button" className={principal} disabled={ocupado} onClick={() => void confirmar(cerrar)}>Sí, recibí mi producto</button>
					<button type="button" className={secundario} onClick={cerrar}>Todavía no</button>
				</>
			)}
		</Dialogo>
	);
}
