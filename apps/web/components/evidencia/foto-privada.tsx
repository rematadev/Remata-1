'use client';

import { useEffect, useState } from 'react';
import { evidenciaDelNavegador } from '@/lib/evidencia/fuente';

/** Muestra una foto privada bajándola con la sesión de quien mira. */
export function FotoPrivada({ ruta, alt, className, bucket }: { ruta: string; alt: string; className?: string; bucket?: string }) {
	const [url, setUrl] = useState<string | null>();
	const [intento, setIntento] = useState(0);
	useEffect(() => {
		let vivo = true;
		let propia: string | undefined;
		setUrl(undefined);
		void (evidenciaDelNavegador()?.bajar(ruta, bucket) ?? Promise.resolve(null)).then((blob) => {
			if (!vivo) return;
			propia = blob ? URL.createObjectURL(blob) : undefined;
			setUrl(propia ?? null);
		});
		return () => { vivo = false; if (propia) URL.revokeObjectURL(propia); };
	}, [ruta, intento, bucket]);

	if (url) return <img src={url} alt={alt} className={className} />;
	if (url === undefined) return <p role="status" className="text-sm text-remata-secondary">Cargando la foto…</p>;
	return (
		<button type="button" className="min-h-11 text-sm font-semibold text-remata-accent underline" onClick={() => setIntento((n) => n + 1)}>
			No pudimos mostrar la foto. Reintentar
		</button>
	);
}
