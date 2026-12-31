import Link from 'next/link';
import { secundario } from '@/components/cobros/comun';
import type { EstadoVerificacion, Verificacion } from '@/lib/verificacion/estado';

const TEXTOS: Record<EstadoVerificacion, string> = {
	sin_pedir: 'Mandanos fotos de tu carnet y una selfie para que comprobemos tu identidad.',
	en_revision: 'Estamos revisando tus fotos.',
	verificada: 'Tu cuenta está verificada. Remata comprobó tu identidad.',
	rechazada: 'No pudimos verificarte.',
	quitada: 'Quitamos tu “Verificado”.',
	cancelada: 'Tu verificación se canceló.',
};

function enlace({ estado, puede_enviar }: Verificacion) {
	if (estado === 'en_revision') return 'Ver mi pedido';
	if (!puede_enviar) return 'Ver mi verificación';
	return estado === 'sin_pedir' ? 'Pedir verificación' : 'Mandar las fotos de nuevo';
}

/** Si no se pudo leer el estado, la tarjeta no aparece. */
export function SeccionVerificacionPerfil({ verificacion }: { verificacion: Verificacion | null }) {
	if (!verificacion) return null;
	return (
		<section aria-labelledby="verificacion-titulo" className="mt-4 flex flex-col gap-3 rounded-2xl border border-remata-stone/10 bg-white p-5">
			<h2 id="verificacion-titulo" className="text-base font-bold text-remata-ink">Verificado por Remata</h2>
			<p role="status" className="text-sm text-remata-ink">{TEXTOS[verificacion.estado]}</p>
			{verificacion.motivo && <p className="break-words text-sm font-semibold text-remata-ink">{verificacion.motivo}</p>}
			<Link href="/perfil/verificacion" className={secundario}>{enlace(verificacion)}</Link>
		</section>
	);
}
