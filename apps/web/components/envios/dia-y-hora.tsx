'use client';

import { useState } from 'react';
import { diaTexto, horaLaPaz } from '@/lib/entrega/horario-texto';

export function Opcion({ name, checked, onChange, children }: { name: string; checked: boolean; onChange(): void; children: string }) {
	return (
		<label className="relative inline-flex">
			<input type="radio" name={name} checked={checked} onChange={onChange}
				className="peer absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0" />
			<span className="flex min-h-11 min-w-11 items-center justify-center rounded-full border border-remata-control-outline bg-white px-4 text-sm font-bold text-remata-ink peer-checked:border-remata-ink peer-checked:bg-remata-ink peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-remata-ink">
				{children}
			</span>
		</label>
	);
}

/** Primero el día y después la hora: puede haber más de cien horarios. */
export function DiaYHora({ horarios, elegido, onElegir }: { horarios: string[]; elegido: string; onElegir(horario: string): void }) {
	const [pedido, setPedido] = useState('');
	const dias = [...new Set(horarios.map(diaTexto))];
	const dia = dias.includes(pedido) ? pedido : dias[0];
	const grupo = 'flex min-w-0 flex-wrap gap-2';
	return (
		<>
			<fieldset className="min-w-0">
				<legend className="mb-2 font-bold">¿Qué día?</legend>
				<div className={grupo}>
					{dias.map((d) => (
						<Opcion key={d} name="dia" checked={d === dia} onChange={() => { setPedido(d); onElegir(''); }}>{d}</Opcion>
					))}
				</div>
			</fieldset>
			<fieldset className="min-w-0">
				<legend className="mb-2 font-bold">¿A qué hora?</legend>
				<div className={grupo}>
					{horarios.filter((h) => diaTexto(h) === dia).map((h) => (
						<Opcion key={h} name="hora" checked={elegido === h} onChange={() => onElegir(h)}>
							{`${horaLaPaz(h)} a ${horaLaPaz(Date.parse(h) + 3_600_000)}`}
						</Opcion>
					))}
				</div>
			</fieldset>
		</>
	);
}
