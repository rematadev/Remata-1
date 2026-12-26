import { MisCobros } from '@/components/cobros/mis-cobros';
import { MarcoQr } from '@/components/cobros/marco';
import { vendedorDeMisCobros } from '@/lib/cobros/servidor';

export const dynamic = 'force-dynamic';

export default async function MisCobrosPage() {
	const usuarioId = await vendedorDeMisCobros();
	return (
		<MarcoQr volver="/perfil" texto="Mi perfil">
			<MisCobros usuarioId={usuarioId} />
		</MarcoQr>
	);
}
