import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fuenteFalsa, miQr, qr, simularUrls } from './muestra';

const { fuente } = vi.hoisted(() => ({ fuente: vi.fn() }));
vi.mock('@/lib/cobros/fuente', () => ({ fuenteDelNavegador: fuente }));

import { EstadoQr } from './estado-qr';
import { SeccionQrPerfil } from './seccion-perfil';

let falsa: ReturnType<typeof fuenteFalsa>;
async function ver(datos = miQr(), vista: 'pagina' | 'perfil' = 'pagina') {
	falsa = fuenteFalsa(datos);
	fuente.mockReturnValue(falsa);
	const r = render(vista === 'pagina' ? <EstadoQr usuarioId="u1" nombre="Ana Paz" /> : <SeccionQrPerfil usuarioId="u1" />);
	await act(async () => {});
	return r;
}
const titulo = () => screen.getByRole('heading', { level: 1 }).textContent;
const texto = () => document.body.textContent ?? '';

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-26T16:00:00Z'));
	simularUrls();
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe('/perfil/qr', () => {
	it('sin QR invita a cargarlo y no promete nada', async () => {
		await ver();
		expect(screen.getByRole('link', { name: 'Cargar mi QR' })).toHaveAttribute('href', '/perfil/qr/cargar');
		expect(texto()).not.toContain('Listo para cobrar');
	});

	it('un QR propio recién guardado está comprobándose, no listo', async () => {
		await ver(miQr({ nuevo: qr({ estado: 'en_revision', rige_desde: null }), espera: 'en_revision' }));
		expect(titulo()).toBe('Estamos comprobando el nombre');
		expect(texto()).toContain('Podés seguir vendiendo.');
		expect(texto()).toContain('Te respondemos antes del domingo 27 de diciembre a las 16:00.');
		expect(texto()).not.toContain('Listo para cobrar');
	});

	it('pasado el plazo dice que está demorado, sin prometer otra hora', async () => {
		await ver(miQr({ nuevo: qr({ estado: 'en_revision', de_otra_persona: true, revision_vence_en: '2026-12-26T15:00:00Z' }), espera: 'en_revision' }));
		expect(texto()).toContain('Estamos demorados con la revisión.');
		expect(texto()).not.toContain('Te respondemos antes');
	});

	it('dice listo para cobrar solo con un QR vigente y sin espera', async () => {
		await ver(miQr({ vigente: qr(), espera: null }));
		expect(texto()).toContain('Listo para cobrar');
		expect(texto()).toContain('Vence el 26 de diciembre de 2028');
		expect(screen.getByRole('img', { name: 'Tu código QR para cobrar' })).toBeInTheDocument();
		expect(falsa.bajarQr).toHaveBeenCalledWith('u1/a.jpg');
		expect(screen.getByRole('link', { name: 'Ver mis cobros' })).toHaveAttribute('href', '/perfil/cobros');
		cleanup();
		await ver(miQr({ vigente: qr(), espera: 'pagos_apagados' }));
		expect(texto()).not.toContain('Listo para cobrar');
	});

	it('rechazado muestra el motivo, lo que espera y las dos salidas', async () => {
		await ver(miQr({ nuevo: qr({ estado: 'rechazado', de_otra_persona: true, motivo: 'No se lee el papel.', fotos_borradas: false }), espera: 'rechazado', esperando: 325.5 }));
		expect(texto()).toContain('No se lee el papel.');
		expect(texto()).toContain('Tenés Bs 325,50 esperando');
		expect(texto()).toContain('Estamos borrando las fotos.');
		expect(texto()).not.toContain('Ya borramos');
		expect(screen.getByRole('link', { name: 'Mandar las fotos de nuevo' })).toHaveAttribute('href', '/perfil/qr/revision');
		expect(screen.getByRole('link', { name: 'Usar un QR a mi nombre' })).toHaveAttribute('href', '/perfil/qr/cargar');
	});

	it('dice que borró las fotos solo cuando la base lo confirma', async () => {
		await ver(miQr({ vigente: qr({ de_otra_persona: true, titular_nombre: 'Rosa Rojas', fotos_borradas: true }), espera: null }));
		expect(texto()).toContain('Rosa Rojas');
		expect(texto()).toContain('Ya borramos las fotos.');
	});

	it('faltan fotos, por vencer, vencido y dado de baja', async () => {
		await ver(miQr({ nuevo: qr({ estado: 'faltan_fotos', de_otra_persona: true }), espera: 'faltan_fotos' }));
		expect(screen.getByRole('link', { name: 'Mandar las fotos' })).toHaveAttribute('href', '/perfil/qr/revision');
		cleanup();
		await ver(miQr({ vigente: qr({ vence_en: '2027-01-07', por_vencer: true }), espera: null }));
		expect(texto()).toContain('Vence en 12 días');
		cleanup();
		await ver(miQr({ vigente: qr({ vence_en: '2026-12-01', vencido: true, por_vencer: true }), espera: 'vencido', esperando: 100 }));
		expect(titulo()).toBe('Tu QR venció');
		expect(texto()).toContain('Tu plata no se pierde');
		expect(texto()).not.toContain('Listo para cobrar');
		cleanup();
		await ver(miQr({ nuevo: qr({ estado: 'dado_de_baja', motivo: 'El titular lo pidió.' }) }));
		expect(titulo()).toBe('Dimos de baja ese QR');
		expect(texto()).toContain('El titular lo pidió.');
	});

	it('por regir dice cuándo empieza, cuál se usa y deja cancelarlo', async () => {
		await ver(miQr({ vigente: qr({ qr_id: 'viejo' }), nuevo: qr({ qr_id: 'q2', rige_desde: '2026-12-27T16:00:00Z' }), espera: null }));
		expect(texto()).toContain('Empieza a regir el domingo 27 de diciembre a las 12:00.');
		expect(texto()).toContain('Mientras tanto usamos tu QR anterior.');
		await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancelar el cambio' })); });
		expect(falsa.cancelar).toHaveBeenCalledWith('q2');
		expect(falsa.leer.mock.calls.length).toBeGreaterThan(1);
	});

	it('se actualiza solo: aviso de la base, respaldo y al volver a la pestaña', async () => {
		const { unmount } = await ver();
		const avisar = falsa.suscribir.mock.calls[0][1] as () => void;
		expect(falsa.suscribir.mock.calls[0][0]).toBe('u1');
		falsa.leer.mockResolvedValue({ ok: true, datos: miQr({ vigente: qr(), espera: null }) });
		await act(async () => { avisar(); });
		expect(texto()).toContain('Listo para cobrar');
		const antes = falsa.leer.mock.calls.length;
		await act(async () => { vi.advanceTimersByTime(30_000); });
		await act(async () => { fireEvent(document, new Event('visibilitychange')); });
		expect(falsa.leer.mock.calls.length).toBe(antes + 2);
		falsa.leer.mockResolvedValue({ ok: false, codigo: null, error: 'Sin red.' });
		await act(async () => { avisar(); });
		expect(texto()).toContain('Listo para cobrar');
		unmount();
		expect(falsa.suscribir.mock.results[0].value).toHaveBeenCalled();
	});

	it('si no puede leer, lo dice y deja reintentar', async () => {
		falsa = fuenteFalsa();
		falsa.leer.mockResolvedValue({ ok: false, codigo: 'CUENTA_RESTRINGIDA', error: 'Tu cuenta está suspendida.' });
		fuente.mockReturnValue(falsa);
		render(<EstadoQr usuarioId="u1" nombre="Ana" />);
		await act(async () => {});
		expect(screen.getByRole('alert')).toHaveTextContent('Tu cuenta está suspendida.');
		expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
	});
});

describe('sección del perfil', () => {
	it('resume el estado y lleva a la pantalla que toca', async () => {
		await ver(miQr(), 'perfil');
		expect(screen.getByRole('region', { name: 'Tu QR para cobrar' })).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Cargar mi QR' })).toHaveAttribute('href', '/perfil/qr/cargar');
		expect(screen.queryByText(/¿No fuiste vos\?/)).toBeNull();
	});

	it('avisa de un cambio cuando ya había un QR sirviendo', async () => {
		await ver(miQr({ vigente: qr({ qr_id: 'viejo' }), nuevo: qr({ qr_id: 'q2', estado: 'en_revision' }), espera: null }), 'perfil');
		expect(screen.getByRole('alert')).toHaveTextContent('Cambiaste tu QR. ¿No fuiste vos?');
		expect(screen.getByRole('link', { name: 'Cambiar mi contraseña' })).toHaveAttribute('href', '/auth/recuperar');
		await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancelar el cambio' })); });
		expect(falsa.cancelar).toHaveBeenCalledWith('q2');
	});

	it('el primer QR no es un cambio, y uno vencido tampoco servía', async () => {
		await ver(miQr({ nuevo: qr({ estado: 'en_revision' }) }), 'perfil');
		expect(screen.queryByText(/¿No fuiste vos\?/)).toBeNull();
		cleanup();
		await ver(miQr({ vigente: qr({ vencido: true }), nuevo: qr({ estado: 'en_revision' }) }), 'perfil');
		expect(screen.queryByText(/¿No fuiste vos\?/)).toBeNull();
	});
});

describe('enlace a Mis cobros', () => {
	it('está en la sección del perfil', async () => {
		await ver(miQr(), 'perfil');
		expect(screen.getByRole('link', { name: 'Ver mis cobros' })).toHaveAttribute('href', '/perfil/cobros');
	});
});
