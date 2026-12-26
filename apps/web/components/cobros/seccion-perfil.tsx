'use client';

import Link from 'next/link';
import type { MiQr } from '@/lib/cobros/fuente';
import { fechaLarga } from '@/lib/cobros/fechas';
import { MensajeFallo, secundario } from './comun';
import { useCancelar } from './estado-qr';
import { useMiQr } from './usar-mi-qr';

function resumen({ vigente, nuevo, espera }: MiQr): { texto: string; href: '/perfil/qr' | '/perfil/qr/cargar' | '/perfil/qr/revision'; enlace: string } {
	const ver = (texto: string) => ({ texto, href: '/perfil/qr' as const, enlace: 'Ver mi QR' });
	if (nuevo?.estado === 'faltan_fotos') return { texto: 'Faltan las fotos para revisar tu QR.', href: '/perfil/qr/revision', enlace: 'Mandar las fotos' };
	if (nuevo?.estado === 'en_revision') return ver(nuevo.de_otra_persona ? 'Estamos revisando tu QR.' : 'Estamos comprobando el nombre.');
	if (nuevo?.estado === 'rechazado') return ver('No pudimos aprobar tu QR.');
	if (nuevo?.estado === 'aprobado') return ver('Tu QR nuevo está aprobado y todavía no rige.');
	if (nuevo?.estado === 'dado_de_baja') return ver('Dimos de baja ese QR.');
	if (!vigente) return { texto: 'Cargalo una vez y ahí te pagamos tus ventas.', href: '/perfil/qr/cargar', enlace: 'Cargar mi QR' };
	if (vigente.vencido) return ver('Tu QR venció.');
	const vence = `Vence el ${fechaLarga(vigente.vence_en)}.`;
	if (vigente.por_vencer) return ver(`Renová tu QR. ${vence}`);
	return ver(espera === null ? `Listo para cobrar. ${vence}` : vence);
}

export function SeccionQrPerfil({ usuarioId }: { usuarioId: string }) {
	const { datos, fallo, releer } = useMiQr(usuarioId);
	const { enviando, fallo: falloCancelar, cancelar } = useCancelar(releer);
	const r = datos && resumen(datos);
	const cambio = datos?.vigente && !datos.vigente.vencido
		&& (datos.nuevo?.estado === 'en_revision' || datos.nuevo?.estado === 'aprobado') ? datos.nuevo : null;

	return (
		<section aria-labelledby="mi-qr-titulo" className="mt-4 flex flex-col gap-3 rounded-2xl border border-remata-stone/10 bg-white p-5">
			<h2 id="mi-qr-titulo" className="text-base font-bold text-remata-ink">Tu QR para cobrar</h2>
			{cambio && (
				<div role="alert" className="flex flex-col gap-2 rounded-xl border border-remata-accent p-3">
					<p className="text-sm font-bold text-remata-ink">Cambiaste tu QR. ¿No fuiste vos?</p>
					<button type="button" className={secundario} disabled={enviando} onClick={() => void cancelar(cambio.qr_id)}>
						Cancelar el cambio
					</button>
					<Link href="/auth/recuperar" className={secundario}>Cambiar mi contraseña</Link>
				</div>
			)}
			<MensajeFallo fallo={falloCancelar ?? (datos ? null : fallo)} />
			{r ? (
				<>
					<p role="status" className="text-sm text-remata-ink">{r.texto}</p>
					<Link href={r.href} className={secundario}>{r.enlace}</Link>
				</>
			) : !fallo && <p className="text-sm text-remata-secondary">Cargando…</p>}
			<Link href="/perfil/cobros" className={secundario}>Ver mis cobros</Link>
		</section>
	);
}
