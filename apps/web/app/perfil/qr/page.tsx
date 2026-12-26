import { EstadoQr } from '@/components/cobros/estado-qr';
import { MarcoQr } from '@/components/cobros/marco';
import { vendedorDeCobros } from '@/lib/cobros/servidor';

export const dynamic = 'force-dynamic';

export default async function MiQrPage() {
	const { usuarioId, nombre } = await vendedorDeCobros();
	return (
		<MarcoQr volver="/perfil" texto="Mi perfil">
			<EstadoQr usuarioId={usuarioId} nombre={nombre} />
		</MarcoQr>
	);
}
