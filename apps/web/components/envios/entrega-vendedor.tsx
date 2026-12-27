'use client';

import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { VolverAPublicar } from '@/components/cobros/volver-a-publicar';
import { Dialogo } from '@/components/recepcion/confirmar';
import { bs, centavos } from '@/lib/cobros/mis-cobros';
import { franjaTexto, momentoTexto } from '@/lib/entrega/horario-texto';
import type { VentaLeida } from '@/lib/entrega/leer-vendedor';
import type { PasoVendedor } from '@/lib/entrega/paso-vendedor';
import { useEnviar, type Enviar } from '@/lib/entrega/usar-al-dia';
import { useVenta } from '@/lib/entrega/usar-venta';
import { plazoTexto } from '@/lib/entrega/plazo';
import { aviso, caja, Dato, Encabezado, Marco, Producto } from './piezas';
import { WhatsApp } from './whatsapp';

type Vista = {
	venta: VentaLeida; paso: PasoVendedor; ordenId: string; titulo: string; foto?: string;
	ocupado: boolean; enviar: Enviar;
};

function Recorrido({ venta, quien, vencido }: { venta: VentaLeida; quien: string; vencido: boolean }) {
	const hechos = [
		...(venta.cuentas ? [[`${quien} pagó`, momentoTexto(venta.cuentas.pagado_en)]] : []),
		['Entregado', momentoTexto(venta.entrega!.registrada_en)],
	];
	const fila = 'flex justify-between gap-4';
	return (
		<>
			<ol className={caja}>
				{hechos.map(([nombre, cuandoFue]) => <li key={nombre}><Dato principal={`✓ ${nombre}`} detalle={cuandoFue} /></li>)}
				<li aria-current="step">
					<Dato principal={vencido ? 'Remata revisa' : `${quien} confirma`}
						detalle={vencido ? 'Pasaron las 24 horas sin respuesta.' : 'Si no responde en 24 horas, lo revisa Remata.'} />
				</li>
				<li><Dato principal="Cobrás" detalle="En tu QR" /></li>
			</ol>
			{venta.cuentas && (
				<dl className={`${caja} gap-1 text-sm`}>
					<div className={fila}><dt>Vendiste</dt><dd className="whitespace-nowrap">{bs(centavos(venta.monto))}</dd></div>
					<div className={fila}><dt>Comisión de Remata</dt><dd className="whitespace-nowrap">- {bs(centavos(venta.cuentas.comision))}</dd></div>
					<div className={`${fila} border-t border-remata-line pt-2 font-bold`}>
						<dt>Vas a recibir</dt><dd className="whitespace-nowrap">{bs(centavos(venta.cuentas.neto))}</dd>
					</div>
				</dl>
			)}
		</>
	);
}

function Paso({ venta, paso, ordenId, titulo, foto, ocupado, enviar }: Vista) {
	const quien = venta.comprador.split(' ')[0];
	const c = venta.coordinacion;
	const enCobros = `/perfil/cobros#orden-${ordenId}` as Route;
	const producto = <Producto titulo={titulo} foto={foto} detalle={`La compró ${venta.comprador}`} precio={bs(centavos(venta.monto))} />;
	const mitad = (h1: string, detalle: ReactNode, despues?: ReactNode) => <><Encabezado h1={h1}>{detalle}</Encabezado>{producto}{despues}</>;

	switch (paso.tipo) {
		case 'sin_pagar':
			return mitad(`Falta que ${quien} pague`, 'Cuando pague, elige cómo recibirlo.', venta.orden.vencePagoEn && (
				<p className={aviso}>Si no paga antes del {plazoTexto(venta.orden.vencePagoEn)}, la venta se cancela y podés volver a publicar.</p>
			));
		case 'plazo_vencido':
			return mitad(`Falta que ${quien} pague`, 'El plazo para pagar ya venció.');
		case 'por_entregar': {
			const h1 = c?.forma === 'punto' ? 'Entrega elegida'
				: c?.forma === 'coordinar' ? 'No quiere esperar: coordinen por WhatsApp' : `${quien} todavía no eligió la entrega`;
			return mitad(h1, paso.guardada ? `${quien} ya pagó. La plata está guardada hasta que reciba el producto.` : paso.pagada ? `${quien} ya pagó.` : null, (
				<>
					{c?.forma === 'punto' && <div className={caja}><Dato principal={franjaTexto(c.horario!, c.horario_fin!)} detalle={c.lugar!} /></div>}
					<WhatsApp ordenId={ordenId} nombre={quien} producto={titulo} />
					{paso.puedeMarcar && (
						<Dialogo abre="Ya lo entregué" clase={secundario} titulo={`¿Ya le entregaste el producto a ${quien}?`}>
							{(cerrar) => (
								<>
									<p>Le vamos a preguntar si le llegó.</p>
									<button type="button" className={principal} disabled={ocupado}
										onClick={() => void enviar('marcar_entregado', { p_orden_id: ordenId }).then(cerrar)}>Sí, lo entregué</button>
									<button type="button" className={secundario} onClick={cerrar}>Volver</button>
								</>
							)}
						</Dialogo>
					)}
					{!c?.forma && <Link href="/perfil/envios" className={secundario}>Ver mis entregas</Link>}
				</>
			));
		}
		case 'entregado':
		case 'sin_respuesta': {
			const vencido = paso.tipo === 'sin_respuesta';
			return (
				<>
					<Encabezado h1={vencido ? `${quien} todavía no respondió` : `Le preguntamos a ${quien} si le llegó`}>
						{vencido ? 'Lo revisa Remata.' : 'Cuando diga que sí, se ordena tu pago.'}
					</Encabezado>
					<Recorrido venta={venta} quien={quien} vencido={vencido} />
				</>
			);
		}
		case 'reclamo':
			return mitad('Hay un reclamo', 'El pago está frenado hasta que se resuelva.',
				<Link href={enCobros} className={principal}>Ver el reclamo en Mis cobros</Link>);
		case 'liberado':
			return mitad(paso.enviado ? 'Ya te pagamos' : 'Se ordenó tu pago', paso.enviado ? 'Lo enviamos a tu QR.' : 'Falta que llegue a tu QR.',
				<Link href={enCobros} className={secundario}>Ver en Mis cobros</Link>);
		case 'devuelto':
			return mitad('Venta devuelta', `La plata se le devuelve a ${quien}.`, <Link href={enCobros} className={secundario}>Ver en Mis cobros</Link>);
		case 'cancelada':
			if (venta.orden.sinPago) {
				return mitad('Se canceló la venta', `${quien} no pagó en 24 horas.`,
					<VolverAPublicar ordenId={ordenId} republicadoId={venta.republicadoId ?? null} />);
			}
			return mitad('Venta cancelada', 'No hay nada para entregar.');
		case 'cerrada':
			return mitad('Venta cerrada', 'No queda nada por hacer.');
	}
}

export function EntregaVendedor({ ordenId, titulo, foto }: {
	ordenId: string; usuarioId: string; titulo: string; foto?: string;
}) {
	const { venta, paso, fallo, releer } = useVenta(ordenId);
	const { enviar, ocupado, error } = useEnviar(releer);

	return (
		<Marco volver={{ href: '/perfil/cobros', texto: 'Mis cobros' }} que="la venta" datos={venta} fallo={fallo} releer={releer} error={error}>
			{venta && paso && (
				<Paso venta={venta} paso={paso} ordenId={ordenId} titulo={titulo} foto={foto} ocupado={ocupado} enviar={enviar} />
			)}
		</Marco>
	);
}
