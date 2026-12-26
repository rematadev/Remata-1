import { AvisoVerificar } from '@/components/cobros/comun';
import { MarcoQr } from '@/components/cobros/marco';
import { RevisionQr } from '@/components/cobros/revision-qr';
import { vendedorDeCobros } from '@/lib/cobros/servidor';

export const dynamic = 'force-dynamic';

export default async function RevisionQrPage() {
	const { usuarioId, usuario, verificado } = await vendedorDeCobros();
	return (
		<MarcoQr volver="/perfil/qr" texto="Tu QR">
			{verificado ? <RevisionQr usuarioId={usuarioId} usuario={usuario} /> : <AvisoVerificar />}
		</MarcoQr>
	);
}
