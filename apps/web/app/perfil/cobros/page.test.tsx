import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { estado } = vi.hoisted(() => ({ estado: { usuario: 'u1' as string | null, pagos: false, cobros: [] as unknown[] } }));
vi.mock('next/navigation', () => ({ redirect: (destino: string) => { throw new Error(`NEXT_REDIRECT ${destino}`); } }));
vi.mock('@/lib/supabase/server', () => ({
	createServerSupabaseClient: async () => ({
		auth: { getUser: async () => ({ data: { user: estado.usuario ? { id: estado.usuario } : null } }) },
		rpc: async () => ({ data: estado.pagos }),
		from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({ data: estado.cobros, error: null }) }) }) }),
	}),
}));
vi.mock('@/components/cobros/mis-cobros', () => ({ MisCobros: ({ usuarioId }: { usuarioId: string }) => <p>cobros de {usuarioId}</p> }));

import Pagina from './page';

beforeEach(() => { Object.assign(estado, { usuario: 'u1', pagos: false, cobros: [] }); });
afterEach(cleanup);

describe('/perfil/cobros', () => {
	it('sin sesión manda a entrar', async () => {
		estado.usuario = null;
		await expect(Pagina()).rejects.toThrow('NEXT_REDIRECT /auth?redirect=/perfil/cobros');
	});
	it('sin cobros y con los pagos apagados vuelve al perfil', async () => {
		await expect(Pagina()).rejects.toThrow('NEXT_REDIRECT /perfil');
	});
	it.each([[false, [{ orden_id: 'a' }]], [true, []]])('pagos %s: muestra la pantalla', async (pagos, cobros) => {
		Object.assign(estado, { pagos, cobros });
		render(await Pagina());
		expect(screen.getByText('cobros de u1')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: '← Mi perfil' })).toHaveAttribute('href', '/perfil');
	});
});
