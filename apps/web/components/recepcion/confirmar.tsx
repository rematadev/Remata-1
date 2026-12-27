'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { principal, secundario } from '@/components/cobros/comun';

/** Diálogo nativo que devuelve el foco a lo que lo abrió. */
export function Dialogo({ abre, clase, titulo, children }: {
	abre: string; clase: string; titulo: string; children(cerrar: () => void): ReactNode;
}) {
	const [abierto, setAbierto] = useState(false);
	const dialogo = useRef<HTMLDialogElement>(null);
	const boton = useRef<HTMLButtonElement>(null);
	const cerrar = () => dialogo.current?.close();
	useEffect(() => {
		if (abierto) dialogo.current?.showModal();
	}, [abierto]);

	return (
		<>
			<button ref={boton} type="button" className={clase} onClick={() => setAbierto(true)}>{abre}</button>
			{abierto && (
				<dialog ref={dialogo} aria-label={titulo} onClose={() => { setAbierto(false); boton.current?.focus(); }}
					className="m-auto max-h-[90dvh] w-full max-w-md overflow-auto rounded-2xl p-5 text-remata-ink backdrop:bg-remata-ink/65">
					<div className="flex flex-col gap-4">
						<h2 className="text-lg font-bold">{titulo}</h2>
						{children(cerrar)}
					</div>
				</dialog>
			)}
		</>
	);
}

/** El "sí" ordena el pago: se confirma una vez más antes de enviarlo. */
export function Confirmar({ titulo, vendedor, abre, clase, ocupado, sinEntrega, onConfirmar }: {
	titulo: string; vendedor: string; abre: string; clase: string; ocupado: boolean;
	/** Todavía no se marcó la entrega. */
	sinEntrega?: boolean;
	onConfirmar(): Promise<boolean>;
}) {
	return (
		<Dialogo abre={abre} clase={clase} titulo={sinEntrega ? '¿Ya tenés el producto?' : `¿Está todo bien con “${titulo}”?`}>
			{(cerrar) => (
				<>
					{sinEntrega
						? <p>Al confirmar, le pagamos a {vendedor}.</p>
						: <p>Al confirmar, se ordena el pago a {vendedor}. <b>Después no vas a poder reclamar.</b></p>}
					<button type="button" className={principal} disabled={ocupado} onClick={() => void onConfirmar().then(cerrar)}>Sí, confirmar</button>
					<button type="button" className={secundario} onClick={cerrar}>Volver</button>
				</>
			)}
		</Dialogo>
	);
}
