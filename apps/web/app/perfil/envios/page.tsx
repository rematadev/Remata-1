import { redirect } from 'next/navigation';
import { MisEntregas } from '@/components/envios/mis-envios';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';

export const dynamic = 'force-dynamic';

export default async function MisEnviosPage() {
	const currentUser = await getCurrentUser();
	if (currentUser.status !== 'authenticated') redirect('/auth?redirect=/perfil/envios');
	return <MisEntregas usuarioId={currentUser.user.id} />;
}
