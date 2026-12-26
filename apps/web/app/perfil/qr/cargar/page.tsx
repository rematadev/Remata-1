import { CargarQr } from '@/components/cobros/cargar-qr';
import { AvisoVerificar } from '@/components/cobros/comun';
import { MarcoQr } from '@/components/cobros/marco';
import { vendedorDeCobros } from '@/lib/cobros/servidor';

export const dynamic = 'force-dynamic';

export default async function CargarQrPage() {
	const { usuarioId, nombre, verificado } = await vendedorDeCobros();
	return (
		<MarcoQr volver="/perfil/qr" texto="Tu QR">
			{verificado ? <CargarQr usuarioId={usuarioId} nombre={nombre} /> : <AvisoVerificar />}
		</MarcoQr>
	);
}
