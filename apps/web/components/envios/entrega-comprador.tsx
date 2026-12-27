'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { principal, secundario, titulo as claseTitulo } from '@/components/cobros/comun';
import { FotoPrivada } from '@/components/evidencia/foto-privada';
import { Confirmar } from '@/components/recepcion/confirmar';
import { Formulario } from '@/components/recepcion/formulario';
import { bs, centavos } from '@/lib/cobros/mis-cobros';
import { diaLaPaz, franjaTexto, horaLaPaz, momentoTexto, semanaLaPaz } from '@/lib/entrega/horario-texto';
import type { DatosCompra, PasoComprador } from '@/lib/entrega/paso-comprador';
import { useEnviar, type Enviar } from '@/lib/entrega/usar-al-dia';
import { useCompra } from '@/lib/entrega/usar-compra';
import { antesDe, cuando } from '@/lib/recepcion/tiempo';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { CambiarHorario } from './cambiar-horario';
import { ElegirHorario } from './elegir-horario';
import { aviso, caja, Dato, Encabezado, etiqueta, Marco, Pasos, Producto, texto } from './piezas';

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

function AprobarCosto({ envioId, costo, horario, ordenId, puedeCambiar, ocupado, enviar }: {
	envioId: string; costo: number; horario: string; ordenId: string; puedeCambiar: boolean; ocupado: boolean; enviar: Enviar;
}) {
	const [visto] = useState(costo);
	const precio = bs(centavos(costo));
	return (
		<>
			<p role="status" className="text-sm font-semibold empty:hidden">{costo !== visto && 'El precio cambió. Revisalo antes de aprobar.'}</p>
			<div className={caja}>
				<Dato principal={franjaTexto(horario)} detalle="Se lo pagás al repartidor cuando te entrega el paquete." />
				<p className="text-3xl font-bold text-remata-accent">{precio}</p>
			</div>
			<button type="button" className={principal} disabled={ocupado}
				onClick={() => void enviar('aprobar_envio', { p_envio_id: envioId, p_costo: costo })}>Aprobar envío</button>
			{puedeCambiar && (
				<>
					<CambiarHorario ordenId={ordenId} actual={horario} etiqueta="Elegir otro horario" ocupado={ocupado}
						onElegir={(p_horario) => enviar('cambiar_horario', { p_orden_id: ordenId, p_horario })} />
					<p className={texto}>Si elegís otro horario, ese día el precio puede ser distinto.</p>
				</>
			)}
		</>
	);
}

function NoSalio({ children }: { children: ReactNode }) {
	const [eligiendo, setEligiendo] = useState(false);
	return eligiendo ? children : <button type="button" className={principal} onClick={() => setEligiendo(true)}>Elegir otro horario</button>;
}

function Paso(props: VistaPaso) {
	const { datos, paso, ahora, ordenId, subastaId, titulo, foto, ocupado, enviar, abrir } = props;
	const router = useRouter();
	const quien = props.vendedor.split(' ')[0];
	const { coordinacion: c, envio, compra } = datos;
	const precio = compra ? formatPrecioCentavos(compra.pago.monto, compra.pago.moneda) : bs(centavos(datos.monto));
	const producto = <Producto titulo={titulo} foto={foto} detalle={`Vende ${props.vendedor}`} precio={precio} />;
	const paga = envio?.paga ?? c?.paga_envio;
	const retiro = c?.modalidad === 'pickup';
	const guardada = paso.guardada ? 'Tu plata queda guardada hasta que lo recibas.' : null;

	const cambiar = (nombre = 'Cambiar horario') => paso.puedeCambiar && c && (
		<CambiarHorario ordenId={ordenId} actual={c.horario} etiqueta={nombre} ocupado={ocupado}
			onElegir={(p_horario) => enviar('cambiar_horario', { p_orden_id: ordenId, p_horario })} />
	);
	const elegir = () => (
		<ElegirHorario ordenId={ordenId} vendedor={quien} direccionPrevia={c?.direccion ?? ''} ocupado={ocupado} enviar={enviar}
			cobrar={datos.pagosActivos && !datos.orden.live && !compra && subastaId ? precio : null}
			onElegido={() => {
				if (datos.pagosActivos && !datos.orden.live && !compra && subastaId) router.push(`/mis-ordenes/${subastaId}` as Route);
			}} />
	);
	const confirmar = (abre: string, clase: string) => paso.puedeConfirmar && (
		<Confirmar titulo={titulo} vendedor={quien} abre={abre} clase={clase} ocupado={ocupado}
			onConfirmar={() => enviar('confirmar_recepcion', { p_orden_id: ordenId })} />
	);
	const noLlego = (nombre: string) => paso.puedeNoLlego && (
		<button type="button" className={secundario} disabled={ocupado}
			onClick={() => void enviar('informar_no_llego', { p_orden_id: ordenId })}>{nombre}</button>
	);
	const respuestas = <>{confirmar('Ya me llegó', secundario)}{noLlego('Todavía no me llegó')}</>;
	const lugar = () => c && (
		<div className={caja}>
			<Dato principal={franjaTexto(c.horario)} detalle={retiro ? 'Horario para retirarlo' : 'Tiene que haber alguien para recibirlo.'} />
			{retiro
				? <p className="text-sm">{datos.direccionRetiro ?? (guardada || datos.orden.live ? 'Retiro en persona' : 'La dirección exacta se ve después de pagar.')}</p>
				: c.direccion && <Dato principal={c.direccion} detalle="Tu dirección" />}
		</div>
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
		case 'elegir':
			return enCurso(mitad('¿Cuándo te lo mandamos?', guardada, <>{elegir()}{respuestas}</>));
		case 'falta_pagar':
			return enCurso(mitad('Falta pagar', c && `Si no pagás hasta las ${horaLaPaz(Date.parse(c.horario) - 3_600_000)} del ${diaLaPaz(c.horario)}, el horario se libera.`, (
				<>
					{lugar()}
					{subastaId && <Link href={`/mis-ordenes/${subastaId}` as Route} className={principal}>Pagar {precio}</Link>}
					{cambiar()}
				</>
			)));
		case 'agendada': {
			const horario = Date.parse(c!.horario);
			return enCurso(mitad(`Listo, ${retiro ? 'lo retirás' : 'llega'} el ${diaLaPaz(c!.horario)}`, guardada, (
				<>
					{lugar()}
					{!retiro && paga === 'vendedor' && <p className={aviso}><b>Envío gratis.</b> El Yango lo paga {quien}.</p>}
					{!retiro && paga === 'comprador' && ahora < horario - 3_600_000 && (
						<p className={aviso}>El {semanaLaPaz(horario)}, antes de las {horaLaPaz(horario)}, te llega un SMS con el costo del Yango para que lo apruebes.</p>
					)}
					{cambiar()}
					{respuestas}
				</>
			)));
		}
		case 'esperando_costo':
			return enCurso(mitad('En un rato sale tu envío', 'Te llega un SMS con el costo del Yango para que lo apruebes.',
				<>{lugar()}{cambiar('No puedo, cambiar horario')}{respuestas}</>));
		case 'aprobar_costo':
			return enCurso(mitad(`Tu Yango cuesta ${bs(centavos(envio!.costo!))}`, `Es el precio de este momento. Tenés hasta las ${horaLaPaz(c!.horario)} para aprobarlo.`, (
				<>
					<AprobarCosto key={envio!.id} envioId={envio!.id} costo={envio!.costo!} horario={c!.horario} ordenId={ordenId}
						puedeCambiar={paso.puedeCambiar} ocupado={ocupado} enviar={enviar} />
					{respuestas}
				</>
			)));
		case 'esperar_salida':
			return enCurso(mitad('Esperá a que salga tu envío',
				paga === 'comprador' && envio!.costo !== null
					? `Aprobaste ${bs(centavos(envio!.costo))}. Cuando ${quien} pida el Yango, lo vas a ver acá.`
					: `Envío gratis. Cuando ${quien} pida el Yango, lo vas a ver acá.`,
				<>{lugar()}{cambiar()}{respuestas}</>));
		case 'en_camino':
			return enCurso(
				<>
					<p className={etiqueta}>En camino</p>
					<Encabezado h1="Tu compra está en camino">
						{paga === 'comprador' && envio?.costo != null ? `Tené ${bs(centavos(envio.costo))} para pagarle al repartidor.` : 'El envío lo paga quien vende.'}
					</Encabezado>
					{producto}
					{lugar()}
					{respuestas}
				</>,
			);
		case 'retirar':
			return enCurso(mitad('Pasá a retirarlo', guardada, <>{lugar()}{respuestas}</>));
		case 'plazo_pasado':
			return enCurso(mitad('Se pasó la hora del envío', 'En unos minutos vas a ver cómo sigue.', respuestas));
		case 'no_salio': {
			const motivo = paso.falto === 'vendedor'
				? (paso.viaje === 'fallido' ? `${quien} avisó que no pudo entregarlo.` : `${quien} no llegó a pedir el envío a tiempo.`)
				: paso.falto === 'comprador'
					? (paso.viaje === 'fallido' ? `${quien} avisó que no había nadie para recibirlo. El próximo viaje lo pagás vos.` : 'No llegamos a tener tu aprobación.')
					: 'No se completó a tiempo.';
			return enCurso(mitad(paso.viaje === 'fallido' ? 'No se pudo entregar' : 'El envío no salió',
				`${motivo} ${paso.guardada ? 'Tu compra sigue guardada.' : 'Tu compra sigue en pie.'}`,
				<><NoSalio>{elegir()}</NoSalio>{respuestas}</>));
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
		case 'devuelto':
			return terminada(compra!.devuelta ? `Ya te devolvimos los ${precio}` : `Te devolvemos los ${precio}`,
				compra!.resolucion?.explicacion ?? 'Cuando entró tu pago, la compra ya no se podía completar.', (
					<Pasos pasos={[
						{ titulo: compra!.resolucion ? (compra!.reclamo ? 'Remata resolvió tu reclamo' : 'Remata resolvió el caso') : 'Recibimos tu pago', hecho: true },
						{ titulo: 'Preparamos la devolución', detalle: !compra!.devuelta && 'Te avisamos cuando salga.', hecho: compra!.devuelta, ahora: !compra!.devuelta },
						{ titulo: 'Te llega la plata', hecho: compra!.devuelta },
					]} />
				));
		case 'cancelada':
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
					<Paso key={datos.envio?.id ?? ''} {...props} datos={datos} paso={paso} ahora={ahora!} ocupado={ocupado} enviar={enviar}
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
