import { redirect } from 'next/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';

type Servidor = NonNullable<Awaited<ReturnType<typeof createServerSupabaseClient>>>;

async function activos(supabase: Servidor) {
	// `pagos_activos` todavía no está en los tipos generados.
	const { data } = await (supabase as unknown as { rpc(f: string): PromiseLike<{ data: unknown }> }).rpc('pagos_activos');
	return data === true;
}

/** Ante cualquier duda, los pagos están apagados. */
export async function pagosActivos(): Promise<boolean> {
	try {
		const supabase = await createServerSupabaseClient();
		return supabase ? await activos(supabase) : false;
	} catch {
		return false;
	}
}

/** Quien puede entrar a las pantallas del QR: con sesión y pagos prendidos. */
export async function vendedorDeCobros() {
	const supabase = await createServerSupabaseClient();
	if (!supabase) redirect('/perfil');
	const { data: { user } } = await supabase.auth.getUser();
	if (!user) redirect('/auth?redirect=/perfil');
	if (!(await activos(supabase))) redirect('/perfil');
	const { data } = await supabase.schema('public').from('usuarios')
		.select('nombre_usuario, nombre_completo').eq('id', user.id).maybeSingle();
	return {
		usuarioId: user.id,
		usuario: data?.nombre_usuario ?? '',
		nombre: data?.nombre_completo ?? '',
		verificado: Boolean(user.phone_confirmed_at),
	};
}
