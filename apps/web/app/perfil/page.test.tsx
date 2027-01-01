import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { usuario, leer, redirigir } = vi.hoisted(() => ({
	usuario: vi.fn(),
	leer: vi.fn(),
	redirigir: vi.fn((destino: string) => { throw new Error(`NEXT_REDIRECT ${destino}`); }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), redirect: redirigir }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: usuario }));
vi.mock('@/lib/auth/actions/actualizar-datos-cuenta', () => ({ actualizarDatosCuenta: vi.fn() }));
vi.mock('@/lib/auth/actions/sign-out', () => ({ signOut: vi.fn() }));
vi.mock('@/lib/cobros/servidor', () => ({ pagosActivos: async () => true, tieneCobros: async () => false }));
vi.mock('@/components/cobros/seccion-perfil', () => ({ SeccionQrPerfil: () => <section><h2>Tu QR para cobrar</h2></section> }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: async () => ({ rpc: leer }) }));

import PerfilPage from './page';
import VerificacionPage from './verificacion/page';

const respuesta = (cambios: Record<string, unknown> = {}) => ({
	data: { ok: true, estado: 'sin_pedir', motivo: null, enviado_en: null, puede_enviar: true, por_que_no: null, ...cambios },
	error: null,
});
const sesion = { status: 'authenticated', user: { id: 'u1', phone: '71234567', profile: { fullName: 'Ana Paz', nombre: 'Ana', apellido: 'Paz', storeSlug: null } } };
const tarjeta = () => within(screen.getByRole('region', { name: 'Verificado por Remata' }));

beforeEach(() => {
	usuario.mockResolvedValue(sesion);
	leer.mockResolvedValue(respuesta());
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('/perfil — Verificado por Remata', () => {
	it('va entre Mis datos y el QR', async () => {
		render(await PerfilPage());
		expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent))
			.toEqual(['Mis datos', 'Verificado por Remata', 'Tu QR para cobrar', 'Cuenta', 'Actividad']);
		expect(leer).toHaveBeenCalledWith('mi_verificacion');
	});

	it.each([
		['sin_pedir', 'que comprobemos tu identidad', 'Pedir verificación'],
		['en_revision', 'Estamos revisando tus fotos.', 'Ver mi pedido'],
		['verificada', 'Remata comprobó tu identidad.', 'Ver mi verificación'],
		['rechazada', 'No pudimos verificarte.', 'Mandar las fotos de nuevo'],
		['quitada', 'Quitamos tu “Verificado”.', 'Mandar las fotos de nuevo'],
		['cancelada', 'se canceló', 'Mandar las fotos de nuevo'],
	])('%s: estado y enlace', async (estado, texto, enlace) => {
		leer.mockResolvedValue(respuesta({ estado, puede_enviar: !['en_revision', 'verificada'].includes(estado) }));
		render(await PerfilPage());
		expect(tarjeta().getByRole('status').textContent).toContain(texto);
		expect(tarjeta().getByRole('link', { name: enlace }).getAttribute('href')).toBe('/perfil/verificacion');
	});

	it.each(['rechazada', 'quitada'])('%s: muestra el motivo', async (estado) => {
		leer.mockResolvedValue(respuesta({ estado, motivo: 'El carnet no se lee.' }));
		render(await PerfilPage());
		expect(tarjeta().getByText('El carnet no se lee.')).toBeTruthy();
	});

	it.each([
		['un error', () => leer.mockResolvedValue({ data: null, error: { message: 'x' } })],
		['una excepción', () => leer.mockRejectedValue(new Error('x'))],
	])('con %s al leer, el resto del perfil sigue', async (_nombre, romper) => {
		romper();
		render(await PerfilPage());
		expect(screen.queryByRole('region', { name: 'Verificado por Remata' })).toBeNull();
		expect(screen.getByRole('region', { name: 'Mis datos' })).toBeTruthy();
		expect(screen.getByRole('region', { name: 'Cuenta' })).toBeTruthy();
	});
});

describe('/perfil/verificacion', () => {
	it('pide sesión', async () => {
		usuario.mockResolvedValue({ status: 'anonymous', user: null });
		await expect(VerificacionPage()).rejects.toThrow('NEXT_REDIRECT /auth?redirect=/perfil/verificacion');
	});

	it('pide el perfil completo', async () => {
		usuario.mockResolvedValue({ status: 'authenticated', user: { id: 'u1', profile: null } });
		await expect(VerificacionPage()).rejects.toThrow('NEXT_REDIRECT /auth/completar-perfil?redirect=/perfil/verificacion');
	});
});
