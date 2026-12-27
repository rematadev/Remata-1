'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { principal, secundario, titulo as claseTitulo } from '@/components/cobros/comun';
import { bs, centavos } from '@/lib/cobros/mis-cobros';
import { franjaTexto, horaLaPaz, momentoTexto, semanaLaPaz } from '@/lib/entrega/horario-texto';
import type { VentaLeida } from '@/lib/entrega/leer-vendedor';
import type { PasoVendedor } from '@/lib/entrega/paso-vendedor';
import { llamar, type FuncionEntrega } from '@/lib/entrega/rpc';
import { useVenta } from '@/lib/entrega/usar-venta';
import { cuando } from '@/lib/recepcion/tiempo';
import { CambiarHorario } from './cambiar-horario';
import { caja, Dato, Direccion, Producto } from './piezas';

type Enviar = (funcion: FuncionEntrega, args: Record<string, unknown>) => Promise<boolean>;
type Vista = {
	venta: VentaLeida; paso: PasoVendedor; ahora: number; ordenId: string; titulo: string; foto?: string;
	ocupado: boolean; enviar: Enviar; propuesta?: ReactNode;
};

const texto = 'text-sm text-remata-secondary';
const etiqueta = 'self-start rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800';
const aviso = 'rounded-2xl border border-remata-line bg-white p-4 text-sm';
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function Encabezado({ h1, children }: { h1: string; children?: ReactNode }) {
	const ref = useRef<HTMLHeadingElement>(null);
	const anterior = useRef(h1);
	useEffect(() => {
		if (anterior.current !== h1) ref.current?.focus();
		anterior.current = h1;
	}, [h1]);
	return (
		<div className="flex flex-col gap-1">
			<h1 ref={ref} tabIndex={-1} className={claseTitulo}>{h1}</h1>
			{children && <p className={texto}>{children}</p>}
		</div>
	);
}

function Costo({ envioId, inicial, quien, ocupado, enviar, onEnviado }: {
	envioId: string; inicial: number | null; quien: string; ocupado: boolean; enviar: Enviar; onEnviado(): void;
}) {
	const [valor, setValor] = useState(inicial === null ? '' : String(inicial));
	const [error, setError] = useState('');

	async function alEnviar(e: FormEvent) {
		e.preventDefault();
		const costo = Number(valor.replace(',', '.'));
		if (!/^\d+([.,]\d{1,2})?$/.test(valor.trim()) || costo < 1 || costo > 999) return setError('Escribí un costo de Bs 1 a Bs 999.');
		setError('');
		if (await enviar('informar_costo_envio', { p_envio_id: envioId, p_costo: costo })) onEnviado();
	}

	return (
		<form className="flex flex-col gap-3" onSubmit={alEnviar} noValidate>
			<label className="flex flex-col gap-1 font-bold">Costo del Yango, en Bs
				<input inputMode="decimal" autoComplete="off" value={valor} onChange={(e) => setValor(e.target.value)} aria-invalid={Boolean(error)}
					className="min-h-11 w-full min-w-0 rounded-xl border border-remata-control-outline bg-white px-3 py-2 font-normal" />
			</label>
			{error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
			<button type="submit" className={principal} disabled={ocupado}>Enviar a {quien} para que lo apruebe</button>
		</form>
	);
}

function NoSePudo({ ordenId, quien, habilitado, desde, ocupado, enviar }: {
	ordenId: string; quien: string; habilitado: boolean; desde: string; ocupado: boolean; enviar: Enviar;
}) {
	const [abierto, setAbierto] = useState(false);
	const [falto, setFalto] = useState<'comprador' | 'vendedor'>();
	if (!abierto || !habilitado) {
		return (
			<>
				<button type="button" className="min-h-11 self-start text-sm font-semibold underline disabled:opacity-60"
					disabled={!habilitado || ocupado} onClick={() => setAbierto(true)}>No se pudo entregar</button>
				{!habilitado && <p className={texto}>Podés avisarlo desde las {desde}.</p>}
			</>
		);
	}
	return (
		<form className={caja} onSubmit={(e) => {
			e.preventDefault();
			if (falto) void enviar('informar_envio_fallido', { p_orden_id: ordenId, p_falto: falto });
		}}>
			<fieldset>
				<legend className="font-bold">¿Quién faltó?</legend>
				{([['comprador', `Faltó ${quien}`], ['vendedor', 'Falté yo']] as const).map(([valor, nombre]) => (
					<label key={valor} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
						<input type="radio" name="falto" checked={falto === valor} onChange={() => setFalto(valor)} />{nombre}
					</label>
				))}
			</fieldset>
			<p className="text-sm font-semibold">Quien faltó paga el próximo viaje.</p>
			<button type="submit" className={principal} disabled={!falto || ocupado}>Avisar</button>
			<button type="button" className={secundario} disabled={ocupado} onClick={() => setAbierto(false)}>Cancelar</button>
		</form>
	);
}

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

function Paso({ venta, paso, ahora, ordenId, titulo, foto, ocupado, enviar, propuesta }: Vista) {
	const quien = venta.comprador.split(' ')[0];
	const c = venta.coordinacion;
	const envio = venta.envio;
	const [corrigiendo, setCorrigiendo] = useState(false);
	const enCobros = `/perfil/cobros#orden-${ordenId}` as Route;
	const producto = (detalle = `La compró ${venta.comprador}`) =>
		<Producto titulo={titulo} foto={foto} detalle={detalle} precio={bs(centavos(venta.monto))} />;
	const cambiar = (nombre = 'Cambiar horario') => paso.puedeCambiar && c && (
		<CambiarHorario ordenId={ordenId} actual={c.horario} etiqueta={nombre} ocupado={ocupado}
			onElegir={(horario) => enviar('cambiar_horario', { p_orden_id: ordenId, p_horario: horario })} />
	);
	const marcar = (ayuda: string) => (
		<>
			<button type="button" className={principal} disabled={ocupado} onClick={() => void enviar('marcar_entregado', { p_orden_id: ordenId })}>
				Marcar como entregado
			</button>
			<p className={texto}>{ayuda}</p>
		</>
	);
	const agenda = () => c && (
		<div className={caja}>
			<Dato principal={franjaTexto(c.horario)} detalle={`Tené el paquete listo a las ${horaLaPaz(c.horario)}.`} />
			{venta.direccionRetiro && (
				<Dato principal={venta.direccionRetiro} detalle={c.modalidad === 'pickup' ? `Acá retira ${quien}.` : 'Acá retira Yango.'} />
			)}
		</div>
	);
	const direccionComprador = c?.direccion && <Direccion direccion={c.direccion} detalle={`Dirección de ${quien}`} />;
	const mitad = (h1: string, detalle: ReactNode, despues?: ReactNode) => <><Encabezado h1={h1}>{detalle}</Encabezado>{producto()}{despues}</>;

	switch (paso.tipo) {
		case 'sin_horarios':
			return mitad('Cargá tus días de entrega',
				paso.pagada ? `${quien} ya pagó. Para coordinar la entrega, decinos cuándo podés.` : `Para que ${quien} pueda elegir un horario, decinos cuándo podés.`,
				<Link href="/perfil/envios" className={principal}>Configurar mis envíos</Link>);
		case 'esperando_horario':
			return mitad(`Esperando que ${quien} elija el horario`,
				paso.guardada ? `${quien} ya pagó. La plata está guardada hasta que reciba el producto.` : 'Cuando elija, lo vas a ver acá.',
				<Link href="/perfil/envios" className={secundario}>Ver mis envíos</Link>);
		case 'propuesta':
			return mitad('Revisá el horario propuesto', null, propuesta);
		case 'sin_pagar':
			return mitad(`Falta que ${quien} pague`, 'Si no paga hasta una hora antes, el horario se libera. Todavía no prepares el envío.',
				<>{agenda()}{cambiar()}</>);
		case 'agendada': {
			const recordatorio = c && c.modalidad === 'delivery' && ahora < Date.parse(c.horario) - 3_600_000 ? Date.parse(c.horario) - 3_600_000 : null;
			return (
				<>
					<Encabezado h1="Entrega agendada">
						{paso.guardada ? `${quien} ya pagó. La plata está guardada hasta que reciba el producto.` : paso.pagada ? `${quien} ya pagó.` : null}
					</Encabezado>
					{producto()}
					{agenda()}
					{recordatorio !== null && (
						<p className={aviso}>El {semanaLaPaz(recordatorio)} a las {horaLaPaz(recordatorio)} te avisamos por SMS para que pidas el Yango desde tu celular.</p>
					)}
					{cambiar()}
				</>
			);
		}
		case 'cargar_costo':
		case 'esperar_aprobacion': {
			if (paso.tipo === 'esperar_aprobacion' && !corrigiendo) {
				return (
					<>
						<Encabezado h1={`Esperá a que ${quien} apruebe`}>
							Le avisamos que el Yango cuesta {bs(centavos(envio!.costo!))}. Cuando lo apruebe, te llega un SMS.
						</Encabezado>
						{producto()}
						<p className={aviso}>Tiene hasta las {horaLaPaz(c!.horario)}. No pidas el Yango antes.</p>
						<button type="button" className={secundario} onClick={() => setCorrigiendo(true)}>Cambió el precio</button>
					</>
				);
			}
			return (
				<>
					<p className={etiqueta}>{mayuscula(cuando(c!.horario, ahora))}</p>
					<Encabezado h1="¿Cuánto marca Yango?">Abrí Yango, poné la dirección de {quien} y copiá el precio acá. Todavía no lo pidas.</Encabezado>
					{direccionComprador}
					<Costo envioId={envio!.id} inicial={envio!.costo} quien={quien} ocupado={ocupado} enviar={enviar} onEnviado={() => setCorrigiendo(false)} />
					{cambiar('No puedo, cambiar horario')}
				</>
			);
		}
		case 'pedir': {
			const pago = envio!.paga === 'vendedor';
			const desde = horaLaPaz(Date.parse(c!.horario) - 15 * 60_000);
			return (
				<>
					<p className={etiqueta}>{pago ? 'El Yango lo pagás vos' : `${quien} aprobó ${bs(centavos(envio!.costo!))}`}</p>
					<Encabezado h1={`Pedí el Yango a las ${desde}`}>{pago ? 'Le pagás al repartidor cuando retira.' : 'Elegí que pague quien recibe.'}</Encabezado>
					{direccionComprador}
					<button type="button" className={principal} disabled={ocupado || !paso.habilitado}
						onClick={() => void enviar('informar_envio_pedido', { p_envio_id: envio!.id })}>Ya lo pedí</button>
					{!paso.habilitado && <p className={texto}>Vas a poder tocarlo desde las {desde}.</p>}
					{pago && cambiar('No puedo, cambiar horario')}
				</>
			);
		}
		case 'entregar':
			if (paso.modo === 'retiro') {
				return (
					<>
						<p className={etiqueta}>Retiro en persona</p>
						<Encabezado h1={`Entregale el paquete a ${quien}`}>
							{venta.direccionRetiro ? `Viene a retirarlo a ${venta.direccionRetiro}.` : 'Viene a retirarlo.'}
						</Encabezado>
						{producto(`Para ${venta.comprador}`)}
						{paso.puedeMarcar && marcar('Tocalo cuando se lo entregues.')}
					</>
				);
			}
			return (
				<>
					<p className={etiqueta}>Yango pedido</p>
					<Encabezado h1="Dale el paquete al repartidor">
						{envio!.paga === 'vendedor' ? 'Le pagás al repartidor cuando retira.' : `Recordale que le cobra ${bs(centavos(envio!.costo!))} a ${quien}.`}
					</Encabezado>
					{producto(`Para ${venta.comprador}`)}
					{paso.puedeMarcar && marcar('Tocalo cuando Yango te avise que llegó a destino.')}
					<NoSePudo ordenId={ordenId} quien={quien} habilitado={paso.puedeFallar} desde={horaLaPaz(c!.horario)} ocupado={ocupado} enviar={enviar} />
				</>
			);
		case 'acordado_anterior':
			return mitad('Entrega acordada', `Coordinaron la entrega a domicilio con ${quien}.`, (
				<>
					<div className={caja}>
						<Dato principal={franjaTexto(c!.horario)} detalle="Horario acordado" />
						{c!.direccion && <Dato principal={c!.direccion} detalle={`Dirección de ${quien}`} />}
					</div>
					{paso.puedeMarcar && marcar('Tocalo cuando le llegue.')}
					{cambiar()}
				</>
			));
		case 'plazo_pasado':
			return mitad('Se pasó la hora del envío', 'No pidas el Yango. En unos minutos vas a ver cómo sigue.');
		case 'no_salio':
		case 'fallido': {
			const fallido = paso.tipo === 'fallido';
			const motivo = paso.falto === 'comprador'
				? (fallido ? `Avisaste que faltó ${quien}. Le toca pagar el próximo viaje.` : `${quien} no aprobó el costo del Yango a tiempo.`)
				: paso.falto === 'vendedor'
					? (fallido ? 'Avisaste que faltaste vos. El próximo viaje lo pagás vos.' : 'No llegaste a cargar el costo o a pedir el Yango a tiempo.')
					: 'No se completó a tiempo.';
			return mitad(fallido ? 'No se pudo entregar' : 'El envío no salió', `${motivo} Le pedimos que elija otro de tus horarios.`,
				<p className={aviso}>
					{paso.guardada ? 'La venta sigue en pie y la plata sigue guardada.' : 'La venta sigue en pie.'} No pidas el Yango.
				</p>);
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
			return mitad('Venta cancelada', 'No hay nada para entregar.');
		case 'cerrada':
			return mitad('Venta cerrada', 'No queda nada por hacer.');
	}
}

export function EntregaVendedor({ ordenId, usuarioId, titulo, foto, propuesta }: {
	ordenId: string; usuarioId: string; titulo: string; foto?: string;
	/** Para responder una propuesta del flujo anterior. */
	propuesta?: ReactNode;
}) {
	const { venta, paso, fallo, releer, ahora } = useVenta(ordenId, usuarioId);
	const [ocupado, setOcupado] = useState(false);
	const [error, setError] = useState('');
	const enCurso = useRef(false);

	const enviar: Enviar = async (funcion, args) => {
		if (enCurso.current) return false;
		enCurso.current = true;
		setOcupado(true);
		setError('');
		const r = await llamar(funcion, args);
		// Pase lo que pase se vuelve a leer: el paso puede haber cambiado.
		await releer();
		if (!r.ok) setError(r.mensaje);
		enCurso.current = false;
		setOcupado(false);
		return r.ok;
	};

	return (
		<main className="container-shell py-6 sm:py-8">
			<div className="mx-auto flex max-w-xl flex-col gap-4 break-words text-remata-ink">
				<Link href="/perfil/cobros" className="inline-flex min-h-11 items-center self-start text-sm font-semibold text-remata-accent">← Mis cobros</Link>
				{fallo && (
					<>
						<p role="alert" className="text-sm font-semibold text-red-700">
							{venta ? 'No pudimos actualizar la venta. Revisá tu conexión.' : 'No pudimos cargar la venta. Revisá tu conexión.'}
						</p>
						<button type="button" className={secundario} onClick={() => void releer()}>Reintentar</button>
					</>
				)}
				{error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
				{venta === undefined && !fallo && <p role="status">Cargando la venta…</p>}
				{venta === null && <p>No pudimos mostrar esta venta.</p>}
				{venta && paso && (
					<Paso key={venta.envio?.id ?? ''} venta={venta} paso={paso} ahora={ahora!} ordenId={ordenId} titulo={titulo} foto={foto}
						ocupado={ocupado} enviar={enviar} propuesta={propuesta} />
				)}
			</div>
		</main>
	);
}
