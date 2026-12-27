'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { franjaTexto } from '@/lib/entrega/horario-texto';
import { llamar } from '@/lib/entrega/rpc';
import type { Enviar } from '@/lib/entrega/usar-al-dia';
import { aviso } from './piezas';

type Entrega = { punto_id: string; inicio: string; fin: string; lugar: string };
type Disponibles = { habilitada: boolean; entregas: Entrega[] };

const COORDINAR = 'coordinar';
const clave = (e: Entrega) => `${e.punto_id}|${e.inicio}`;
export const textoCoordinar = (vendedor: string) =>
	`Coordiná con ${vendedor} un Yango o pasá a recogerlo. El envío lo arreglan entre ustedes.`;

export function ElegirEntrega({ ordenId, vendedor, ocupado, enviar, onElegido }: {
	ordenId: string; vendedor: string; ocupado: boolean; enviar: Enviar; onElegido(): void;
}) {
	const [libres, setLibres] = useState<Disponibles>();
	const [error, setError] = useState('');
	const [elegido, setElegido] = useState('');
	const [falta, setFalta] = useState(false);

	const cargar = useCallback(async () => {
		const r = await llamar('entregas_disponibles', { p_orden_id: ordenId });
		if (!r.ok) return setError(r.mensaje);
		setError('');
		setLibres({
			habilitada: r.data.habilitada === true,
			entregas: Array.isArray(r.data.entregas) ? (r.data.entregas as Entrega[]) : [],
		});
	}, [ordenId]);
	useEffect(() => void cargar(), [cargar]);

	const fallo = error && (
		<>
			<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>
			<button type="button" className={secundario} onClick={() => void cargar()}>Reintentar</button>
		</>
	);
	if (!libres) return fallo || <p role="status">Buscando entregas…</p>;
	if (!libres.habilitada) return <p role="status" className={aviso}>Todavía no podés elegir la entrega.</p>;

	const opciones = [
		...libres.entregas.map((e) => ({ valor: clave(e), nombre: franjaTexto(e.inicio, e.fin), detalle: e.lugar })),
		{ valor: COORDINAR, nombre: 'No quiero esperar', detalle: textoCoordinar(vendedor) },
	];
	const marcado = opciones.length === 1 ? COORDINAR : opciones.some((o) => o.valor === elegido) ? elegido : '';

	async function alEnviar(e: FormEvent) {
		e.preventDefault();
		setFalta(!marcado);
		if (!marcado) return;
		const punto = libres!.entregas.find((x) => clave(x) === marcado);
		const listo = await enviar('elegir_entrega', {
			p_orden_id: ordenId, p_forma: punto ? 'punto' : COORDINAR,
			p_punto_id: punto?.punto_id ?? null, p_inicio: punto?.inicio ?? null,
		});
		if (listo) onElegido();
		else void cargar();
	}

	return (
		<form className="flex flex-col gap-4" onSubmit={alEnviar} noValidate>
			{fallo}
			<fieldset className="flex min-w-0 flex-col gap-2">
				<legend className="sr-only">Cómo lo recibís</legend>
				{opciones.map((o) => (
					<label key={o.valor} className="flex min-h-11 cursor-pointer gap-3 rounded-2xl border border-remata-line bg-white p-4">
						<input type="radio" name="entrega" checked={marcado === o.valor} onChange={() => setElegido(o.valor)} />
						<span className="min-w-0 break-words">
							<b className="block">{o.nombre}</b>
							<span className="text-sm text-remata-secondary">{o.detalle}</span>
						</span>
					</label>
				))}
			</fieldset>
			{falta && !marcado && <p role="alert" className="text-sm font-semibold text-red-700">Elegí cómo recibirlo.</p>}
			<button type="submit" className={principal} disabled={ocupado}>Confirmar</button>
		</form>
	);
}
