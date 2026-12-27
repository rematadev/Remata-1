'use client';

import { useState } from 'react';
import { principal, secundario } from '@/components/cobros/comun';
import { franjaTexto } from '@/lib/entrega/horario-texto';
import { llamar } from '@/lib/entrega/rpc';
import { caja } from './piezas';

export function CambiarHorario({ ordenId, actual, etiqueta, ocupado, onElegir }: {
	ordenId: string; actual: string; etiqueta: string; ocupado: boolean; onElegir(horario: string): Promise<boolean>;
}) {
	const [horarios, setHorarios] = useState<string[] | null>(null);
	const [elegido, setElegido] = useState('');
	const [buscando, setBuscando] = useState(false);
	const [error, setError] = useState('');

	async function abrir() {
		setBuscando(true);
		setError('');
		setElegido('');
		const r = await llamar('horarios_disponibles', { p_orden_id: ordenId });
		setBuscando(false);
		if (!r.ok) return setError(r.mensaje);
		const libres = Array.isArray(r.data.horarios) ? (r.data.horarios as string[]) : [];
		setHorarios(libres.filter((h) => Date.parse(h) !== Date.parse(actual)));
	}

	if (!horarios) {
		return (
			<>
				<button type="button" className={secundario} disabled={buscando || ocupado} onClick={() => void abrir()}>
					{buscando ? 'Buscando horarios…' : etiqueta}
				</button>
				{error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
			</>
		);
	}
	return (
		<form className={caja} onSubmit={(e) => {
			e.preventDefault();
			if (elegido) void onElegir(elegido).then(() => setHorarios(null));
		}}>
			<fieldset className="flex max-h-72 flex-col gap-1 overflow-y-auto">
				<legend className="mb-2 font-bold">Elegí el horario nuevo</legend>
				{!horarios.length && <p className="text-sm">No hay otros horarios libres.</p>}
				{horarios.map((h) => (
					<label key={h} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
						<input type="radio" name="horario" checked={elegido === h} onChange={() => setElegido(h)} />
						{franjaTexto(h)}
					</label>
				))}
			</fieldset>
			<button type="submit" className={principal} disabled={!elegido || ocupado}>Confirmar horario nuevo</button>
			<button type="button" className={secundario} disabled={ocupado} onClick={() => setHorarios(null)}>Dejar el horario como está</button>
		</form>
	);
}
