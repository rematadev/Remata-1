'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { diasHasta, fechaHora, fechaLarga, hoyLaPaz } from '@/lib/cobros/fechas';
import { fuenteDelNavegador, type Fallo, type MiQr, type QrResumen } from '@/lib/cobros/fuente';
import { Aviso, MensajeFallo, NO_DISPONIBLE, principal, secundario, tarjeta, titulo } from './comun';
import { useMiQr } from './usar-mi-qr';

const bs = (monto: number) => `Bs ${monto.toLocaleString('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const CARGAR = '/perfil/qr/cargar';
const REVISION = '/perfil/qr/revision';

function ImagenQr({ ruta }: { ruta: string }) {
	const [url, setUrl] = useState<string | null>(null);
	useEffect(() => {
		let creada: string | null = null;
		let cerrado = false;
		void fuenteDelNavegador()?.bajarQr(ruta).then((archivo) => {
			if (cerrado || !archivo) return;
			creada = URL.createObjectURL(archivo);
			setUrl(creada);
		});
		return () => {
			cerrado = true;
			if (creada) URL.revokeObjectURL(creada);
			setUrl(null);
		};
	}, [ruta]);
	return url ? <img src={url} alt="Tu código QR para cobrar" className="h-44 w-44 object-contain" /> : null;
}

const fotos = (qr: QrResumen) => qr.de_otra_persona && (
	<p className="text-sm text-remata-secondary">{qr.fotos_borradas ? 'Ya borramos las fotos.' : 'Estamos borrando las fotos.'}</p>
);

function Vigente({ qr, nombre }: { qr: QrResumen; nombre: string }) {
	return (
		<div className={tarjeta}>
			<ImagenQr ruta={qr.imagen_path} />
			<p className="font-bold text-remata-ink">{(qr.de_otra_persona && qr.titular_nombre) || nombre}</p>
			<p className="text-sm text-remata-secondary">{qr.vencido ? 'Venció' : 'Vence'} el {fechaLarga(qr.vence_en)}</p>
		</div>
	);
}

const Etiqueta = ({ children }: { children: ReactNode }) => (
	<p className="self-start rounded-full border border-remata-line bg-white px-3 py-1 text-xs font-semibold text-remata-accent">{children}</p>
);

type Vista = { etiqueta?: string; titulo: string; cuerpo: ReactNode };

function vista({ vigente, nuevo, espera, esperando }: MiQr, nombre: string, cancelar: (id: string, texto: string) => ReactNode): Vista {
	const sirve = vigente && !vigente.vencido ? vigente : null;
	const plata = esperando > 0 && <p>Tenés {bs(esperando)} esperando y te los pagamos cuando tengas un QR aprobado.</p>;
	const otroPropio = <Link href={CARGAR} className={secundario}>Usar un QR a mi nombre</Link>;
	const anterior = sirve && (
		<>
			<p>Mientras tanto usamos tu QR anterior.</p>
			<Vigente qr={sirve} nombre={nombre} />
		</>
	);

	if (nuevo?.estado === 'faltan_fotos') {
		return {
			etiqueta: 'Faltan fotos',
			titulo: 'Mandanos las fotos',
			cuerpo: (
				<>
					<p>Como el QR es de otra persona, tenemos que comprobar quiénes son los dos.</p>
					{anterior}
					<Link href={REVISION} className={principal}>Mandar las fotos</Link>
					{otroPropio}
					{cancelar(nuevo.qr_id, sirve ? 'Cancelar el cambio' : 'Cancelar')}
				</>
			),
		};
	}
	if (nuevo?.estado === 'en_revision') {
		const demorado = !nuevo.revision_vence_en || Date.parse(nuevo.revision_vence_en) <= Date.now();
		return {
			etiqueta: 'En revisión',
			titulo: nuevo.de_otra_persona ? 'Estamos revisando tu QR' : 'Estamos comprobando el nombre',
			cuerpo: (
				<>
					<p>{demorado ? 'Estamos demorados con la revisión.' : `Te respondemos antes del ${fechaHora(nuevo.revision_vence_en!)}.`}</p>
					<Aviso>
						<p><b>Podés seguir vendiendo.</b> {!sirve && 'Tu plata te espera: te la pagamos cuando aprobemos el QR.'}</p>
					</Aviso>
					{anterior}
					{nuevo.de_otra_persona && otroPropio}
					{cancelar(nuevo.qr_id, sirve ? 'Cancelar el cambio' : 'Cancelar la revisión')}
				</>
			),
		};
	}
	if (nuevo?.estado === 'rechazado') {
		return {
			etiqueta: 'Falta corregir',
			titulo: 'No pudimos aprobar el QR',
			cuerpo: (
				<>
					{nuevo.motivo && <Aviso><p className="break-words font-semibold">{nuevo.motivo}</p></Aviso>}
					<p><b>Tu plata no se pierde.</b></p>
					{plata}
					{fotos(nuevo)}
					{anterior}
					{nuevo.de_otra_persona && <Link href={REVISION} className={principal}>Mandar las fotos de nuevo</Link>}
					{nuevo.de_otra_persona ? otroPropio : <Link href={CARGAR} className={principal}>Cargar otro QR</Link>}
				</>
			),
		};
	}
	if (nuevo?.estado === 'aprobado') {
		return {
			etiqueta: 'QR aprobado',
			titulo: 'Tu QR nuevo está aprobado',
			cuerpo: (
				<>
					{nuevo.rige_desde && <p>Empieza a regir el {fechaHora(nuevo.rige_desde)}.</p>}
					{fotos(nuevo)}
					{anterior}
					{cancelar(nuevo.qr_id, 'Cancelar el cambio')}
				</>
			),
		};
	}
	if (nuevo?.estado === 'dado_de_baja') {
		return {
			etiqueta: 'Dado de baja',
			titulo: 'Dimos de baja ese QR',
			cuerpo: (
				<>
					{nuevo.motivo && <Aviso><p className="break-words">{nuevo.motivo}</p></Aviso>}
					{plata}
					{fotos(nuevo)}
					{anterior}
					<Link href={CARGAR} className={principal}>Cargar otro QR</Link>
				</>
			),
		};
	}
	if (vigente?.vencido) {
		return {
			etiqueta: 'Vencido',
			titulo: 'Tu QR venció',
			cuerpo: (
				<>
					<p>No podemos pagarte en un QR vencido. <b>Tu plata no se pierde:</b> te espera hasta que cargues uno nuevo.</p>
					{plata}
					<Vigente qr={vigente} nombre={nombre} />
					<Link href={CARGAR} className={principal}>Cargar un QR nuevo</Link>
				</>
			),
		};
	}
	if (vigente?.por_vencer) {
		const dias = diasHasta(vigente.vence_en, hoyLaPaz());
		return {
			etiqueta: `Vence en ${dias} ${dias === 1 ? 'día' : 'días'}`,
			titulo: 'Renová tu QR',
			cuerpo: (
				<>
					<p>Si se vence, no vamos a poder pagarte. <b>Tu plata no se pierde:</b> te espera hasta que cargues uno nuevo.</p>
					<Vigente qr={vigente} nombre={nombre} />
					<Link href={CARGAR} className={principal}>Cargar un QR nuevo</Link>
				</>
			),
		};
	}
	if (vigente) {
		return {
			etiqueta: espera === null ? 'Listo para cobrar' : undefined,
			titulo: 'Tu QR para cobrar',
			cuerpo: (
				<>
					<Vigente qr={vigente} nombre={nombre} />
					{fotos(vigente)}
					<p>Tus próximos cobros llegan a este QR. Te avisamos un mes antes de que venza.</p>
					<Link href="/perfil/cobros" className={principal}>Ver mis cobros</Link>
					<Link href={CARGAR} className={secundario}>Cambiar mi QR</Link>
				</>
			),
		};
	}
	return {
		titulo: 'Cargá tu QR para cobrar',
		cuerpo: (
			<>
				<p>Es el mismo que usás en Yape, Yolo o tu banco. Lo cargás una vez y ahí te pagamos tus ventas.</p>
				{plata}
				<Link href={CARGAR} className={principal}>Cargar mi QR</Link>
				<Aviso><p><b>El comprador nunca ve tu QR.</b> Paga dentro de Remata y la plata te llega a vos cuando se libera.</p></Aviso>
			</>
		),
	};
}

export function useCancelar(releer: () => Promise<void>, alCancelar?: () => void) {
	const [enviando, setEnviando] = useState(false);
	const [fallo, setFallo] = useState<Pick<Fallo, 'codigo' | 'error'> | null>(null);
	async function cancelar(id: string) {
		if (enviando) return;
		const fuente = fuenteDelNavegador();
		if (!fuente) return setFallo(NO_DISPONIBLE);
		setEnviando(true);
		const r = await fuente.cancelar(id);
		await releer();
		setEnviando(false);
		setFallo(r.ok ? null : r);
		if (r.ok) alCancelar?.();
	}
	return { enviando, fallo, cancelar };
}

export function EstadoQr({ usuarioId, nombre }: { usuarioId: string; nombre: string }) {
	const { datos, fallo, releer } = useMiQr(usuarioId);
	const encabezado = useRef<HTMLHeadingElement>(null);
	const { enviando, fallo: falloCancelar, cancelar } = useCancelar(releer, () => encabezado.current?.focus());

	if (!datos) {
		return fallo ? (
			<div className="flex flex-col gap-3">
				<MensajeFallo fallo={fallo} />
				<button type="button" className={secundario} onClick={() => void releer()}>Reintentar</button>
			</div>
		) : <p role="status">Cargando tu QR…</p>;
	}

	const v = vista(datos, nombre, (id, texto) => (
		<button type="button" className={secundario} disabled={enviando} onClick={() => void cancelar(id)}>{texto}</button>
	));
	return (
		<div className="flex flex-col gap-4 text-remata-ink">
			{v.etiqueta && <Etiqueta>{v.etiqueta}</Etiqueta>}
			<h1 ref={encabezado} tabIndex={-1} className={titulo}>{v.titulo}</h1>
			<p className="sr-only" aria-live="polite">{v.titulo}</p>
			<MensajeFallo fallo={falloCancelar} />
			{v.cuerpo}
		</div>
	);
}
