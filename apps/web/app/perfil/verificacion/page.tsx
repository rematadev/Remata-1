import { redirect } from 'next/navigation';
import { MarcoQr } from '@/components/cobros/marco';
import { Verificacion } from '@/components/verificacion/verificacion';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';

export const dynamic = 'force-dynamic';

export default async function VerificacionPage() {
	const currentUser = await getCurrentUser();
	if (currentUser.status !== 'authenticated') redirect('/auth?redirect=/perfil/verificacion');
	if (!currentUser.user.profile?.fullName) redirect('/auth/completar-perfil?redirect=/perfil/verificacion');

	return (
		<MarcoQr volver="/perfil" texto="Mi perfil">
			<Verificacion usuarioId={currentUser.user.id} />
		</MarcoQr>
	);
}
