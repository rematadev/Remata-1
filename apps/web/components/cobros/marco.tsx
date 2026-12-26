import Link from 'next/link';
import type { ReactNode } from 'react';

export function MarcoQr({ volver, texto, children }: { volver: '/perfil' | '/perfil/qr'; texto: string; children: ReactNode }) {
	return (
		<main className="container-shell py-8">
			<div className="mx-auto max-w-xl">
				<Link href={volver} className="mb-4 inline-flex min-h-11 items-center text-sm font-semibold text-remata-accent">← {texto}</Link>
				{children}
			</div>
		</main>
	);
}
