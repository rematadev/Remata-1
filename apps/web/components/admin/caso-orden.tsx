'use client';

import { CircleAlert, CirclePause, Clock } from 'lucide-react';
import { useState } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { FotoPrivada } from '@/components/evidencia/foto-privada';
import type { CasoDevolucion, CasoOrden, CasoSinPago } from '@/lib/admin/pagos';
import { antesDe, Confirmar, Cuentas, cuando, dinero, duracion, Etiqueta, nombreCorto, useAccion, type Envio } from './comun';

type Comun = Envio & { ahora: number; onResuelto(texto: string): void };
export const LLEGO = {
	no_llego: 'no llegó', roto: 'llegó roto', no_es_lo_que_compre: 'no es lo que compró', falta_algo: 'falta algo',
};
const subtitulo = 'text-sm text-remata-secondary';

export function tituloOrden(c: CasoOrden) {
	if (c.tipo === 'reclamo') return `${c.titulo}: ${c.motivo ? LLEGO[c.motivo] : 'reclamo'}`;
	return `${c.titulo}: ${c.tipo === 'vendedor_suspendido' ? 'vendedor suspendido' : 'sin entrega'}`;
}

export function tituloSinPago(c: CasoSinPago) {
	const nombre = nombreCorto(c.vendedor_nombre);
	if (c.falta === 'suspendida') return `La cuenta de ${nombre} está suspendida`;
	return c.falta === 'vencido' ? `El QR de ${nombre} está vencido` : `${nombre} no tiene un QR que sirva`;
}

function Fotos({ rutas, alt }: { rutas: string[]; alt: string }) {
	return rutas.map((ruta, i) => (
		<FotoPrivada key={ruta} ruta={ruta} alt={`${alt} ${i + 1}`} className="max-h-72 w-full rounded-xl bg-remata-surface-soft object-contain" />
	));
}

export function CasoDeOrden({ caso: c, ahora, onResuelto, ...envio }: Comun & { caso: CasoOrden }) {
	const [decision, setDecision] = useState<'devolver_comprador' | 'pagar_vendedor' | null>(null);
	const { enviando, error, setError, enviar } = useAccion(envio);
	const comprador = nombreCorto(c.comprador_nombre);
	const vendedor = nombreCorto(c.vendedor_nombre);
	const devolver = decision === 'devolver_comprador';
	const reclamo = c.tipo === 'reclamo';

	const decidir = (explicacion: string) => enviar(
		'resolver_caso', { p_orden_id: c.orden_id, p_decision: decision, p_explicacion: explicacion },
		() => onResuelto(`${devolver ? `Devolución a ${comprador} ordenada.` : `Pago a ${vendedor} ordenado.`} ${comprador} y ${vendedor} ya pueden leer la explicación.`),
	);
	const elegir = (d: typeof decision) => { setError(''); setDecision(d); };
	const acordado = c.horario ? `Entrega acordada ${cuando(c.horario, ahora)}${c.direccion ? ` · ${c.direccion}` : ''}` : 'No acordaron horario de entrega.';

	return (
		<>
			<div className="flex flex-col gap-1.5">
				<Etiqueta fuerte>
					{reclamo ? <CirclePause size={16} aria-hidden="true" /> : <CircleAlert size={16} aria-hidden="true" />}
					{reclamo ? 'Pago frenado' : c.tipo === 'vendedor_suspendido' ? 'Vendedor suspendido' : 'Venta trabada'}
				</Etiqueta>
				<h2 tabIndex={-1} data-titulo className="text-lg font-bold">{tituloOrden(c)}</h2>
				<p className={subtitulo}>
					Compró {c.comprador_nombre} · Vende {c.vendedor_nombre}
					{c.remata_vence_en && ` · Responder ${antesDe(c.remata_vence_en, ahora)}`}
					{c.remata_vence_en && Date.parse(c.remata_vence_en) <= ahora && ' · Atrasado'}
				</p>
			</div>
			{c.tipo === 'vendedor_suspendido' && (
				<p>Pasaron las 24 horas desde la entrega sin reclamo, pero la cuenta de {vendedor} está suspendida. La plata no se libera sola: decidís vos.</p>
			)}
			{c.tipo === 'sin_movimiento' && (
				<p>Pasaron {duracion(ahora - Date.parse(c.pagado_en))} desde el pago y no hay entrega registrada ni reclamo. {acordado}</p>
			)}
			<div className="grid gap-5 md:grid-cols-2">
				<section className="flex min-w-0 flex-col gap-2">
					<h3 className="font-bold">{comprador}, comprador</h3>
					{reclamo && (
						<>
							<Fotos rutas={c.fotos ?? []} alt={`Foto de ${comprador}`} />
							<blockquote>“{c.texto}”</blockquote>
							{!c.fotos?.length && <p className={subtitulo}>No mandó fotos.</p>}
							{c.creado_en && (
								<p className={subtitulo}>
									Reclamó {cuando(c.creado_en, ahora)}
									{c.entregada_en && `, ${duracion(Date.parse(c.creado_en) - Date.parse(c.entregada_en))} después de la entrega`}
								</p>
							)}
							{c.agregados.map((a) => (
								<div key={a.creado_en + a.texto} className="flex flex-col gap-2 border-t border-remata-line pt-2">
									<p className={subtitulo}>Agregó {cuando(a.creado_en, ahora)}</p>
									<p>{a.texto}</p>
									<Fotos rutas={a.fotos} alt={`Foto agregada por ${comprador}`} />
								</div>
							))}
						</>
					)}
					{!reclamo && <p className={subtitulo}>No reclamó.</p>}
				</section>
				<section className="flex min-w-0 flex-col gap-2">
					<h3 className="font-bold">{vendedor}, vende</h3>
					{c.foto_entrega && <Fotos rutas={[c.foto_entrega]} alt="Foto de la entrega" />}
					<p className={subtitulo}>{c.entregada_en ? `Entregó ${cuando(c.entregada_en, ahora)}` : 'No registró la entrega.'}</p>
					{c.version_texto && (
						<>
							<blockquote>“{c.version_texto}”</blockquote>
							<Fotos rutas={c.version_fotos ?? []} alt={`Foto de ${vendedor}`} />
							{c.version_en && <p className={subtitulo}>Contó su versión {cuando(c.version_en, ahora)}</p>}
						</>
					)}
					{reclamo && !c.version_texto && c.vendedor_vence_en && (
						<p className={subtitulo}>
							{Date.parse(c.vendedor_vence_en) > ahora
								? `Todavía no contó su versión. Tiene tiempo hasta ${cuando(c.vendedor_vence_en, ahora)}.`
								: `No contó su versión. El plazo venció ${cuando(c.vendedor_vence_en, ahora)}.`}
						</p>
					)}
				</section>
			</div>
			<Cuentas filas={[
				[`Pagó ${comprador}`, dinero(c.monto)],
				[`Recibiría ${vendedor}`, dinero(c.neto)],
				['Comisión de Remata', dinero(c.comision)],
			]} />
			<div className="flex flex-wrap gap-2.5">
				<button type="button" className={`${secundario} flex-1 basis-52`} onClick={() => elegir('devolver_comprador')}>
					Devolver {dinero(c.monto)} a {comprador}
				</button>
				<button type="button" className={`${secundario} flex-1 basis-52`} onClick={() => elegir('pagar_vendedor')}>
					Pagar {dinero(c.neto)} a {vendedor}
				</button>
			</div>
			{decision && (
				<Confirmar
					titulo={devolver ? `¿Devolver ${dinero(c.monto)} a ${comprador}?` : `¿Pagar ${dinero(c.neto)} a ${vendedor}?`}
					texto={devolver ? `${vendedor} no cobra esta venta. No se puede deshacer.` : `${comprador} no recupera la plata. No se puede deshacer.`}
					etiqueta="Explicación para las dos personas" si={devolver ? 'Sí, devolver' : 'Sí, pagar'}
					ocupado={enviando} error={error} onCerrar={() => setDecision(null)} onSi={(t) => void decidir(t)} />
			)}
		</>
	);
}

export function CasoDeDevolucion({ caso: c, ahora, onResuelto, ...envio }: Comun & { caso: CasoDevolucion }) {
	const [abierto, setAbierto] = useState(false);
	const { enviando, error, setError, enviar } = useAccion(envio);
	const comprador = nombreCorto(c.comprador_nombre);
	const tardio = c.origen === 'pago_tardio';
	return (
		<>
			<div className="flex flex-col gap-1.5">
				<Etiqueta><Clock size={16} aria-hidden="true" />{tardio ? 'Pago tardío' : 'Devolución'}</Etiqueta>
				<h2 tabIndex={-1} data-titulo className="text-lg font-bold">Devolver {dinero(c.monto)} a {comprador}</h2>
				<p className={subtitulo}>{c.titulo} · Para devolver desde {cuando(c.creado_en, ahora)}</p>
			</div>
			<p>
				{tardio ? `El pago llegó cuando ya no se podía tomar.` : 'Remata decidió devolverle la plata.'}
				{' '}A {comprador} le corresponde la devolución completa.
			</p>
			<button type="button" className={principal} onClick={() => { setError(''); setAbierto(true); }}>Ordenar la devolución</button>
			{abierto && (
				<Confirmar titulo={`¿Devolver ${dinero(c.monto)} a ${comprador}?`}
					texto="Por ahora los pagos son de prueba: no se mueve plata real. No se puede deshacer."
					si="Sí, devolver" ocupado={enviando} error={error} onCerrar={() => setAbierto(false)}
					onSi={() => void enviar('marcar_pago_devuelto', { p_pago_id: c.pago_id },
						() => onResuelto(`Devolución registrada como hecha. Era un pago de prueba: no se movió plata. ${comprador} ya puede ver el estado.`))} />
			)}
		</>
	);
}

const SIN_PAGO = {
	vencido: 'tiene que cargar un QR nuevo; cuando lo haga, el pago sale solo.',
	sin_qr: 'tiene que cargar un QR; cuando lo haga, el pago sale solo.',
	faltan_fotos: 'tiene que mandar las fotos para revisar su QR; cuando se apruebe, el pago sale solo.',
	en_revision: 'tiene un QR esperando revisión; cuando se apruebe, el pago sale solo.',
	rechazado: 'tiene que corregir su QR o cargar otro; cuando se apruebe, el pago sale solo.',
};

export function CasoDeSinPago({ caso: c, ahora }: { caso: CasoSinPago; ahora: number }) {
	const nombre = nombreCorto(c.vendedor_nombre);
	return (
		<>
			<div className="flex flex-col gap-1.5">
				<Etiqueta fuerte><CircleAlert size={16} aria-hidden="true" />No se le pudo pagar</Etiqueta>
				<h2 tabIndex={-1} data-titulo className="text-lg font-bold">{tituloSinPago(c)}</h2>
				<p className={subtitulo}>Vende {c.vendedor_nombre} · Liberado {cuando(c.liberado_en, ahora)}</p>
			</div>
			<p>
				{c.falta === 'suspendida'
					? `La plata ya está liberada, pero la cuenta de ${nombre} está suspendida. El pago no sale mientras siga así.`
					: `La plata ya está liberada. ${nombre} ${SIN_PAGO[c.falta]}`}
			</p>
			<dl className="flex justify-between gap-4 border-t border-remata-line pt-2 font-bold">
				<dt>Le corresponde a {nombre}</dt>
				<dd className="whitespace-nowrap tabular-nums">{dinero(c.neto)}</dd>
			</dl>
		</>
	);
}
