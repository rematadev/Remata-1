'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { principal, secundario, titulo as claseTitulo } from '@/components/cobros/comun';
import { FotoPrivada } from '@/components/evidencia/foto-privada';
import { Confirmar } from '@/components/recepcion/confirmar';
import { Formulario } from '@/components/recepcion/formulario';
import { bs, centavos } from '@/lib/cobros/mis-cobros';
import { diaLaPaz, franjaTexto, momentoTexto } from '@/lib/entrega/horario-texto';
import type { DatosCompra, PasoComprador } from '@/lib/entrega/paso-comprador';
import { useEnviar, type Enviar } from '@/lib/entrega/usar-al-dia';
import { useCompra } from '@/lib/entrega/usar-compra';
import { avisoPagar, plazoVencido } from '@/lib/entrega/plazo';
import { antesDe, cuando } from '@/lib/recepcion/tiempo';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { ElegirEntrega, textoCoordinar } from './elegir-horario';
import { aviso, caja, Dato, Encabezado, Marco, Pasos, Producto, texto } from './piezas';
import { WhatsApp } from './whatsapp';

type Props = {
	ordenId: string;
	usuarioId: string;
	/** Solo en una subasta: ahí se paga. */
	subastaId?: string;
	titulo: string;
	foto?: string;
	vendedor: string;
	/** Se muestra cuando ya se puede calificar. */
	calificar?: ReactNode;
};

type Vista = 'orden' | 'reclamo' | 'agregar';
type VistaPaso = Props & {
	datos: DatosCompra; paso: PasoComprador; ahora: number; ocupado: boolean; enviar: Enviar; abrir(vista: Vista): void;
};

const enlaceTexto = 'min-h-11 self-start text-sm font-semibold underline underline-offset-4 disabled:opacity-60';

function Paso(props: VistaPaso) {
	const { datos, paso, ahora, ordenId, subastaId, titulo, foto, ocupado, enviar, abrir } = props;
	const [cambiando, setCambiando] = useState(false);
	const quien = props.vendedor.split(' ')[0];
	const { coordinacion: c, compra } = datos;
	const precio = compra ? formatPrecioCentavos(compra.pago.monto, compra.pago.moneda) : bs(centavos(datos.monto));
	const producto = <Producto titulo={titulo} foto={foto} detalle={`Vende ${props.vendedor}`} precio={precio} />;
	const guardada = paso.guardada ? 'Tu plata queda guardada hasta que lo recibas.' : null;

	const confirmar = (abre: string, clase: string, sinEntrega?: boolean) => paso.puedeConfirmar && (
		<Confirmar titulo={titulo} vendedor={quien} abre={abre} clase={clase} ocupado={ocupado} sinEntrega={sinEntrega}
			onConfirmar={() => enviar('confirmar_recepcion', { p_orden_id: ordenId })} />
	);
	const noLlego = (nombre: string) => paso.puedeNoLlego && (
		<button type="button" className={secundario} disabled={ocupado}
			onClick={() => void enviar('informar_no_llego', { p_orden_id: ordenId })}>{nombre}</button>
	);
	const respuestas = <>{confirmar('Ya lo recibí', secundario, true)}{noLlego('Todavía no me llegó')}</>;
	const elegir = () => (
		<ElegirEntrega ordenId={ordenId} vendedor={quien} ocupado={ocupado} enviar={enviar} onElegido={() => setCambiando(false)} />
	);
	const mitad = (h1: string, detalle: ReactNode, despues?: ReactNode) => (
		<><Encabezado h1={h1}>{detalle}</Encabezado>{producto}{despues}</>
	);
	const terminada = (h1: string, detalle: ReactNode, despues?: ReactNode) => mitad(h1, detalle, (
		<>{despues}{props.calificar}<Link href={'/mis-ordenes?tab=ganadas' as Route} className={secundario}>Ver mis compras</Link></>
	));
	// Sin pagos no hay cierre de compra: se puede calificar como siempre.
	const calificarSinPagos = !compra && !datos.pagosActivos ? props.calificar : null;
	const enCurso = (contenido: ReactNode) => <>{contenido}{calificarSinPagos}</>;

	switch (paso.tipo) {
		case 'falta_pagar': {
			const { vencePagoEn } = datos.orden;
			return mitad('Falta pagar', 'Después de pagar elegís cómo recibirlo.', (
				<>
					{vencePagoEn && (
						<p className={aviso}>{plazoVencido(vencePagoEn, ahora)
							? 'El plazo para pagar ya venció. Todavía podés pagar con el QR que generaste.' : avisoPagar(vencePagoEn)}</p>
					)}
					{subastaId && <Link href={`/mis-ordenes/${subastaId}` as Route} className={principal}>Pagar {precio}</Link>}
				</>
			));
		}
		case 'plazo_vencido':
			return mitad('Falta pagar', 'El plazo para pagar ya venció.');
		case 'elegir':
			return enCurso(mitad('¿Cómo lo recibís?', guardada, <>{elegir()}{respuestas}</>));
		case 'elegido': {
			if (cambiando) {
				return enCurso(mitad('¿Cómo lo recibís?', guardada, (
					<>
						{elegir()}
						<button type="button" className={secundario} onClick={() => setCambiando(false)}>Dejar como está</button>
					</>
				)));
			}
			const punto = c!.forma === 'punto';
			return enCurso(mitad(punto ? `Elegiste el ${diaLaPaz(c!.horario!)}` : 'Coordinen por WhatsApp', guardada, (
				<>
					{punto
						? <div className={caja}><Dato principal={franjaTexto(c!.horario!, c!.horario_fin!)} detalle={c!.lugar!} /></div>
						: <p className={aviso}>{textoCoordinar(quien)}</p>}
					<WhatsApp ordenId={ordenId} nombre={quien} producto={titulo} />
					<button type="button" className={secundario} disabled={ocupado} onClick={() => setCambiando(true)}>Cambiar</button>
					{respuestas}
				</>
			)));
		}
		case 'te_llego': {
			const entrega = compra!.entrega!;
			return (
				<>
					<Encabezado h1="¿Te llegó tu producto?">
						{paso.vencido ? 'Pasaron 24 horas sin respuesta: Remata lo revisa. Igual podés responder.' : `${quien} cobra cuando digas que sí.`}
					</Encabezado>
					{producto}
					<p className={texto}>Entregado {cuando(entrega.registrada_en, ahora)}.</p>
					{entrega.foto_path && <FotoPrivada ruta={entrega.foto_path} alt="Foto de la entrega" className="h-44 w-full rounded-2xl object-cover" />}
					{confirmar('Sí, me llegó', principal)}
					{noLlego('Todavía no')}
					<button type="button" className={enlaceTexto} disabled={ocupado} onClick={() => abrir('reclamo')}>Llegó con un problema</button>
				</>
			);
		}
		case 'no_llego':
		case 'reclamo': {
			const reclamo = compra!.reclamo!;
			const sinVersion = !reclamo.version_en && ahora >= Date.parse(reclamo.vendedor_vence_en);
			const respondio = Boolean(reclamo.version_en) || sinVersion;
			const noLlegado = paso.tipo === 'no_llego';
			const atrasado = ahora >= Date.parse(reclamo.remata_vence_en);
			return mitad(noLlegado ? 'Frenamos el pago' : 'Estamos revisando tu reclamo',
				`${quien} no cobra hasta que se resuelva. ${atrasado ? 'El plazo para responderte ya pasó y lo seguimos revisando.' : `Te respondemos ${antesDe(reclamo.remata_vence_en, ahora)}.`}`, (
				<>
					<Pasos pasos={[
						{ titulo: noLlegado ? 'Nos avisaste que no llegó' : 'Recibimos tu reclamo', detalle: momentoTexto(reclamo.created_at), hecho: true },
						{
							titulo: sinVersion ? `${quien} no mandó su versión` : `${quien} cuenta su versión`,
							detalle: reclamo.version_texto && (
								<>
									<span className="block whitespace-pre-line">{reclamo.version_texto}</span>
									{reclamo.version_fotos.map((ruta, i) => (
										<FotoPrivada key={ruta} ruta={ruta} alt={`Foto de ${quien} ${i + 1}`} className="mt-2 max-h-40 rounded-xl" />
									))}
								</>
							),
							hecho: respondio, ahora: !respondio,
						},
						{ titulo: 'Remata revisa', detalle: noLlegado ? 'Te llega el producto o te devolvemos la plata.' : `Se le paga a ${quien} o te devolvemos la plata.`, ahora: respondio },
					]} />
					{confirmar(noLlegado ? 'Ya me llegó' : 'Se arregló: ya me llegó', secundario)}
					<button type="button" className={enlaceTexto} onClick={() => abrir('agregar')}>Agregar información</button>
				</>
			));
		}
		case 'recibido':
			return terminada('¡Que lo disfrutes!', `Ya ordenamos el pago a ${quien}. La compra quedó cerrada.`);
		case 'resuelto': {
			const resolucion = compra!.resolucion!;
			return terminada(compra!.reclamo ? 'Revisamos tu reclamo' : 'Revisamos tu compra',
				`Ordenamos el pago a ${quien}. Esto es lo que respondió Remata:`,
				<p className={`${aviso} whitespace-pre-line`}>{resolucion.explicacion}</p>);
		}
		case 'devuelto': {
			// Pago tardío sobre una compra ya cancelada.
			const cancelada = datos.orden.estado === 'cancelada' && !compra!.resolucion;
			return (datos.orden.sinPago ? mitad : terminada)(compra!.devuelta ? `Ya te devolvimos los ${precio}` : `Te devolvemos los ${precio}`,
				cancelada ? `La compra se canceló y ${compra!.devuelta ? 'ya te devolvimos' : 'te devolvemos'} los ${precio} completos.`
					: compra!.resolucion?.explicacion ?? 'Cuando entró tu pago, la compra ya no se podía completar.', (
					<Pasos pasos={[
						{ titulo: compra!.resolucion ? (compra!.reclamo ? 'Remata resolvió tu reclamo' : 'Remata resolvió el caso') : 'Recibimos tu pago', hecho: true },
						{ titulo: 'Preparamos la devolución', detalle: !compra!.devuelta && 'Te avisamos cuando salga.', hecho: compra!.devuelta, ahora: !compra!.devuelta },
						{ titulo: 'Te llega la plata', hecho: compra!.devuelta },
					]} />
				));
		}
		case 'cancelada':
			if (datos.orden.sinPago) {
				return mitad('Se canceló la compra', 'No se pagó en 24 horas.',
					<Link href={'/mis-ordenes?tab=ganadas' as Route} className={secundario}>Ver mis compras</Link>);
			}
			return terminada('Esta compra se canceló', paso.guardada ? 'Tu plata sigue guardada y lo estamos revisando.' : 'No hay nada para entregar.');
		case 'cerrada':
			return terminada('Compra cerrada', 'No queda nada por hacer.');
	}
}

export function EntregaComprador(props: Props) {
	const { datos, paso, fallo, releer, ahora } = useCompra(props.ordenId, props.usuarioId);
	const { enviar, ocupado, error } = useEnviar(releer);
	const [vista, setVista] = useState<Vista>('orden');
	const [enviado, setEnviado] = useState('');
	const formulario = useRef<HTMLDivElement>(null);
	const quien = props.vendedor.split(' ')[0];

	useEffect(() => {
		if (vista !== 'orden') formulario.current?.querySelector('h2')?.focus();
	}, [vista]);

	// Con el formulario abierto solo se reemplaza si el caso ya no lo admite.
	const fase = datos?.compra?.fase;
	const cerrado = vista === 'reclamo' ? fase !== 'entregado' : vista === 'agregar' && fase !== 'revision';

	return (
		<Marco volver={{ href: '/mis-ordenes?tab=ganadas', texto: 'Mis compras' }} que="tu compra" datos={datos} fallo={fallo} releer={releer} error={error}>
			{datos && paso && (vista === 'orden' ? (
				<>
					<p role="status" className="text-sm font-semibold empty:hidden">{fase === 'revision' && enviado}</p>
					<Paso {...props} datos={datos} paso={paso} ahora={ahora!} ocupado={ocupado} enviar={enviar}
						abrir={(v) => { setEnviado(''); setVista(v); }} />
				</>
			) : (
				<div ref={formulario} className="flex flex-col gap-4">
					<button type="button" className={enlaceTexto} onClick={() => setVista('orden')}>Volver a la compra</button>
					{cerrado ? (
						<p role="status" className={`${claseTitulo} text-base`}>
							{fase === 'revision' ? 'Esta compra ya tiene un reclamo.' : 'Esta compra ya se cerró y no se puede enviar. Volvé a la compra para ver cómo quedó.'}
						</p>
					) : (
						<Formulario ordenId={props.ordenId} usuarioId={props.usuarioId} vendedor={quien} tipo={vista}
							alEnviar={async () => {
								setEnviado(vista === 'agregar' ? 'Recibimos tu información.' : 'Recibimos tu reclamo.');
								await releer();
								setVista('orden');
							}} />
					)}
				</div>
			))}
		</Marco>
	);
}
