import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import type { Fallo } from '@/lib/cobros/fuente';

const boton = 'inline-flex min-h-11 w-full items-center justify-center rounded-full border px-5 py-2 text-center text-sm font-semibold transition-colors motion-reduce:transition-none disabled:opacity-60';
export const principal = `${boton} border-remata-accent bg-remata-accent text-white hover:opacity-90`;
export const secundario = `${boton} border-remata-control-outline bg-white text-remata-ink hover:border-remata-accent hover:text-remata-accent`;
export const titulo = 'text-2xl font-bold text-remata-ink focus:outline-none';
export const tarjeta = 'flex flex-col items-center gap-2 rounded-2xl border border-remata-line bg-white p-5 text-center shadow-[var(--shadow-card)]';

export function Aviso({ children }: { children: ReactNode }) {
	return (
		<div className="flex gap-3 rounded-2xl border border-remata-line bg-white p-4 text-sm text-remata-ink">
			<ShieldCheck size={20} aria-hidden="true" className="shrink-0 text-remata-accent" />
			<div className="min-w-0">{children}</div>
		</div>
	);
}

export function AvisoVerificar() {
	return (
		<div className="flex flex-col gap-3">
			<p className="text-sm text-remata-ink">Verificá tu celular para continuar.</p>
			<Link href={buildAuthPath('/auth/celular', '/perfil/qr')} className={principal}>Verificar celular</Link>
		</div>
	);
}

export function MensajeFallo({ fallo }: { fallo: Pick<Fallo, 'codigo' | 'error'> | null }) {
	if (!fallo) return null;
	return (
		<div className="flex flex-col gap-2">
			<p role="alert" className="text-sm font-semibold text-red-700">{fallo.error}</p>
			{fallo.codigo === 'NO_VERIFICADO' && (
				<Link href={buildAuthPath('/auth/celular', '/perfil/qr')} className={secundario}>Verificar celular</Link>
			)}
		</div>
	);
}

export const NO_DISPONIBLE = { codigo: null, error: 'Los cobros no están disponibles en este entorno.' };
