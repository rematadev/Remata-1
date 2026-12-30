'use client';

import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { secundario } from '@/components/cobros/comun';
import type { Fotos } from './use-fotos';

const boton = `${secundario} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-remata-ink`;

/** Elegir fotos con la cámara o de la galería, verlas y sacar las que no van. */
export function SelectorFotos({ fotos, id, etiqueta, bloqueado = false, portada = false }: {
	fotos: Fotos;
	/** Id del botón de la cámara, para llevar el foco cuando falta una foto. */
	id: string;
	etiqueta: string;
	bloqueado?: boolean;
	/** La primera es la portada y las demás se pueden poner adelante. */
	portada?: boolean;
}) {
	const { maximo } = fotos;
	const lleno = maximo > 1 && fotos.fotos.length >= maximo;
	// El botón tocado desaparece: el foco pasa a la marca de la nueva portada.
	const marca = useRef<HTMLParagraphElement>(null);
	const [cambios, setCambios] = useState(0);
	useEffect(() => { if (cambios) marca.current?.focus(); }, [cambios]);
	return (
		<div className="flex flex-col gap-2">
			{fotos.fotos.length > 0 && (
				<ul className={maximo === 1 ? 'grid' : portada ? 'grid grid-cols-2 gap-2 sm:grid-cols-3' : 'grid grid-cols-3 gap-2'}>
					{fotos.fotos.map((foto, i) => (
						<li key={foto.id} className="relative">
							<img src={foto.url} alt={maximo === 1 ? etiqueta : `${etiqueta} ${i + 1}`}
								className={maximo === 1 ? 'max-h-64 w-full rounded-xl bg-remata-line/30 object-contain' : 'aspect-square w-full rounded-xl object-cover'} />
							{maximo > 1 && (
								<button type="button" disabled={bloqueado} aria-label={`Quitar ${etiqueta.toLowerCase()} ${i + 1}`} onClick={() => fotos.quitar(foto.id)}
									className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center">
									<span className="flex h-7 w-7 items-center justify-center rounded-full bg-remata-ink text-white"><X size={16} aria-hidden="true" /></span>
								</button>
							)}
							{portada && (i === 0 ? (
								<p ref={marca} tabIndex={-1} className="flex min-h-11 items-center justify-center text-sm font-bold">Portada</p>
							) : (
								<button type="button" disabled={bloqueado} aria-label={`Usar como portada la ${etiqueta.toLowerCase()} ${i + 1}`}
									onClick={() => { fotos.hacerPortada(foto.id); setCambios((n) => n + 1); }}
									className="min-h-11 w-full text-sm font-semibold underline">
									Usar como portada
								</button>
							))}
						</li>
					))}
				</ul>
			)}
			{!lleno && (
				<div className="grid grid-cols-2 gap-2">
					{(['Cámara', 'Galería'] as const).map((origen) => (
						<label key={origen} className={boton}>
							<input
								id={origen === 'Cámara' ? id : undefined}
								type="file"
								accept="image/*"
								capture={origen === 'Cámara' ? 'environment' : undefined}
								multiple={origen === 'Galería' && maximo > 1}
								className="sr-only"
								aria-label={`${origen}: ${etiqueta}`}
								disabled={bloqueado || fotos.preparando}
								onChange={(e) => {
									const archivos = [...(e.target.files ?? [])];
									e.target.value = '';
									if (archivos.length) void fotos.agregar(archivos);
								}}
							/>
							{origen === 'Galería' ? 'Galería' : maximo === 1 && fotos.fotos.length ? 'Repetir' : 'Sacar foto'}
						</label>
					))}
				</div>
			)}
			<p className="text-sm font-medium empty:hidden" aria-live="polite">{fotos.preparando ? 'Preparando la foto…' : ''}</p>
			{fotos.aviso && <p role="alert" className="text-sm font-semibold text-red-700">{fotos.aviso}</p>}
		</div>
	);
}
