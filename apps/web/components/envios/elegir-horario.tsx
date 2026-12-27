'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { llamar } from '@/lib/entrega/rpc';
import type { Enviar } from '@/lib/entrega/usar-al-dia';
import { DiaYHora, Opcion } from './dia-y-hora';
import { aviso, texto } from './piezas';

type Disponibles = { configurado: boolean; paga: 'comprador' | 'vendedor'; retiro: boolean; horarios: string[] };

const RELECTURA_MS = 30_000;

export function ElegirHorario({ ordenId, vendedor, direccionPrevia, cobrar, ocupado, enviar, onElegido }: {
	ordenId: string; vendedor: string; direccionPrevia: string;
	/** Bs a pagar después de elegir; null si no se paga. */
	cobrar: string | null;
	ocupado: boolean; enviar: Enviar; onElegido(): void;
}) {
	const [libres, setLibres] = useState<Disponibles>();
	const [error, setError] = useState('');
	const [modalidad, setModalidad] = useState<'delivery' | 'pickup'>('delivery');
	const [direccion, setDireccion] = useState(direccionPrevia);
	const [horario, setHorario] = useState('');
	const [falta, setFalta] = useState('');
	const campo = useRef<HTMLInputElement>(null);

	const cargar = useCallback(async () => {
		const r = await llamar('horarios_disponibles', { p_orden_id: ordenId });
		if (!r.ok) return setError(r.mensaje);
		setError('');
		setLibres({
			configurado: r.data.configurado === true,
			paga: r.data.paga === 'vendedor' ? 'vendedor' : 'comprador',
			retiro: r.data.retiro_en_persona === true,
			horarios: Array.isArray(r.data.horarios) ? (r.data.horarios as string[]) : [],
		});
	}, [ordenId]);

	useEffect(() => void cargar(), [cargar]);

	// Sin horarios se vuelve a mirar: aparecen apenas quien vende los carga.
	const vacio = libres && !libres.horarios.length;
	useEffect(() => {
		if (!vacio) return;
		const relectura = setInterval(() => void cargar(), RELECTURA_MS);
		return () => clearInterval(relectura);
	}, [vacio, cargar]);

	const fallo = error && (
		<>
			<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>
			<button type="button" className={secundario} onClick={() => void cargar()}>Reintentar</button>
		</>
	);
	if (!libres) return fallo || <p role="status">Buscando horarios…</p>;
	if (vacio) {
		return (
			<>
				{fallo}
				<p role="status" className={aviso}>
					{libres.configurado
						? 'No quedan horarios libres por ahora. Cuando haya, los vas a ver acá.'
						: `${vendedor} todavía no cargó sus horarios. Los vas a ver acá apenas los cargue.`}
				</p>
			</>
		);
	}

	const envio = modalidad === 'delivery' || !libres.retiro;
	const elegido = libres.horarios.includes(horario) ? horario : '';

	async function alEnviar(e: FormEvent) {
		e.preventDefault();
		if (envio && !direccion.trim()) {
			setFalta('Escribí tu dirección.');
			return campo.current?.focus();
		}
		if (!elegido) return setFalta('Elegí el día y la hora.');
		setFalta('');
		const listo = await enviar('elegir_horario', {
			p_orden_id: ordenId, p_modalidad: envio ? 'delivery' : 'pickup',
			p_direccion: envio ? direccion.trim() : null, p_horario: elegido,
		});
		if (listo) onElegido();
		else void cargar();
	}

	return (
		<form className="flex flex-col gap-4" onSubmit={alEnviar} noValidate>
			{fallo}
			{libres.retiro && (
				<fieldset className="min-w-0">
					<legend className="sr-only">Cómo lo recibís</legend>
					<div className="flex flex-wrap gap-2">
						<Opcion name="modalidad" checked={envio} onChange={() => setModalidad('delivery')}>Me lo mandan</Opcion>
						<Opcion name="modalidad" checked={!envio} onChange={() => setModalidad('pickup')}>Lo retiro yo</Opcion>
					</div>
				</fieldset>
			)}
			{envio ? (
				<label className="flex flex-col gap-1 font-bold">Tu dirección
					<input ref={campo} value={direccion} maxLength={200} autoComplete="street-address" onChange={(e) => setDireccion(e.target.value)}
						className="min-h-11 w-full min-w-0 rounded-xl border border-remata-control-outline bg-white px-3 py-2 font-normal" />
				</label>
			) : (
				<p className={texto}>{cobrar ? 'Después de pagar ves la dirección exacta.' : 'Después de confirmar ves la dirección.'}</p>
			)}
			<DiaYHora horarios={libres.horarios} elegido={elegido} onElegir={setHorario} />
			{envio && (
				<p className={aviso}>
					{libres.paga === 'vendedor'
						? <><b>Envío gratis.</b> El Yango lo paga {vendedor}.</>
						: <><b>El Yango se lo pagás al repartidor.</b> Antes de enviarlo te avisamos cuánto cuesta. Si no lo aprobás, no sale.</>}
				</p>
			)}
			{falta && <p role="alert" className="text-sm font-semibold text-red-700">{falta}</p>}
			<button type="submit" className={principal} disabled={ocupado}>
				{cobrar ? `Confirmar y pagar ${cobrar}` : 'Confirmar horario'}
			</button>
		</form>
	);
}
