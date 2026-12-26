import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fuenteFalsa, miQr, qr, simularUrls } from './muestra';

const { fuente, push, preparar } = vi.hoisted(() => ({ fuente: vi.fn(), push: vi.fn(), preparar: vi.fn() }));
vi.mock('@/lib/cobros/fuente', () => ({ fuenteDelNavegador: fuente }));
vi.mock('@/lib/cobros/imagen', () => ({ prepararFoto: preparar }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

import { RevisionQr } from './revision-qr';

const pendiente = miQr({ nuevo: qr({ estado: 'faltan_fotos', de_otra_persona: true }), espera: 'faltan_fotos' });
let falsa: ReturnType<typeof fuenteFalsa>;
let urls: ReturnType<typeof simularUrls>;

async function abrir(datos = pendiente) {
	falsa = fuenteFalsa(datos);
	fuente.mockReturnValue(falsa);
	const r = render(<RevisionQr usuarioId="u1" usuario="ana.paz" />);
	await act(async () => {});
	return r;
}
const poner = (etiqueta: string) => act(async () => {
	fireEvent.change(screen.getByLabelText(etiqueta), { target: { files: [new File([etiqueta], 'f.jpg', { type: 'image/jpeg' })] } });
});
const pulsar = (nombre: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nombre })); });
const MIAS = ['Carnet, frente', 'Carnet, dorso', 'Vos con tu carnet y un papel'];
const SUYAS = ['Carnet, frente', 'Carnet, dorso', 'El titular con su carnet y un papel'];
async function hastaEnviar() {
	for (const n of MIAS) await poner(`Cámara: ${n}`);
	await pulsar('Continuar');
	fireEvent.change(screen.getByLabelText('Nombre completo, como figura en su carnet'), { target: { value: '  Rosa   Rojas ' } });
	for (const n of SUYAS) await poner(`Galería: ${n}`);
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-27T02:00:00Z'));
	urls = simularUrls();
	preparar.mockImplementation(async (f: Blob) => new Blob([f], { type: 'image/jpeg' }));
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe('revisión del QR de otra persona', () => {
	it('pide el papel con la fecha de La Paz y el usuario, y deja usar cámara o galería', async () => {
		await abrir();
		expect(document.body.textContent).toContain('Remata, 26/12/2026');
		expect(document.body.textContent).toContain('@ana.paz');
		for (const n of MIAS) {
			expect(screen.getByLabelText(`Cámara: ${n}`)).toHaveAttribute('capture');
			expect(screen.getByLabelText(`Galería: ${n}`)).not.toHaveAttribute('capture');
		}
	});

	it('no avanza con fotos faltantes ni sin el nombre del titular', async () => {
		await abrir();
		await poner('Cámara: Carnet, frente');
		await pulsar('Continuar');
		expect(screen.getByRole('alert')).toHaveTextContent('Faltan 2 fotos.');
		for (const n of MIAS.slice(1)) await poner(`Cámara: ${n}`);
		await pulsar('Continuar');
		expect(screen.getByRole('heading', { level: 1, name: 'Ahora, el titular del QR' })).toHaveFocus();
		await pulsar('Enviar a revisión');
		expect(screen.getByLabelText('Nombre completo, como figura en su carnet')).toHaveAccessibleDescription('Escribí nombre y apellido del titular.');
		expect(falsa.subirImagen).not.toHaveBeenCalled();
	});

	it('muestra la miniatura, deja repetir y libera la anterior', async () => {
		const { unmount } = await abrir();
		await poner('Cámara: Carnet, frente');
		expect(screen.getByRole('img', { name: 'Carnet, frente' })).toHaveAttribute('src', 'blob:1');
		await poner('Galería: Carnet, frente');
		expect(urls.soltar).toHaveBeenCalledWith('blob:1');
		expect(screen.getByRole('img', { name: 'Carnet, frente' })).toHaveAttribute('src', 'blob:2');
		unmount();
		expect(urls.soltar).toHaveBeenCalledWith('blob:2');
	});

	it('sube las seis en orden, las envía y no guarda nada en el navegador', async () => {
		const guardar = vi.spyOn(Storage.prototype, 'setItem');
		await abrir();
		await hastaEnviar();
		await pulsar('Enviar a revisión');
		expect(falsa.subirImagen).toHaveBeenCalledTimes(6);
		expect(falsa.subirImagen.mock.calls.every(([b, u]) => b === 'revision-qr' && u === 'u1')).toBe(true);
		const rutas = await Promise.all(falsa.subirImagen.mock.results.map(async (r) => (await r.value).ruta));
		expect(falsa.enviarFotos).toHaveBeenCalledWith('q1', 'Rosa Rojas', rutas);
		expect(urls.soltar).toHaveBeenCalledTimes(6);
		expect(push).toHaveBeenCalledWith('/perfil/qr');
		expect(guardar).not.toHaveBeenCalled();
	});

	it('tras un corte sube solo lo que faltaba', async () => {
		await abrir();
		let n = 0;
		falsa.subirImagen.mockImplementation(async () => (++n === 4 ? { ok: false, codigo: null, error: 'Sin red.' } : { ok: true, ruta: `r${n}` }));
		await hastaEnviar();
		await pulsar('Enviar a revisión');
		expect(screen.getByRole('alert')).toHaveTextContent('Sin red.');
		expect(falsa.enviarFotos).not.toHaveBeenCalled();
		await pulsar('Enviar a revisión');
		expect(falsa.subirImagen).toHaveBeenCalledTimes(7);
		expect(falsa.enviarFotos).toHaveBeenCalledWith('q1', 'Rosa Rojas', ['r1', 'r2', 'r3', 'r5', 'r6', 'r7']);
	});

	it('vuelve a subirlas si vencieron o la base no las acepta', async () => {
		await abrir();
		falsa.enviarFotos.mockResolvedValue({ ok: false, codigo: null, error: 'Sin red.' });
		await hastaEnviar();
		await pulsar('Enviar a revisión');
		await pulsar('Enviar a revisión');
		expect(falsa.subirImagen).toHaveBeenCalledTimes(6);
		vi.setSystemTime(Date.now() + 12 * 60 * 60_000);
		falsa.enviarFotos.mockResolvedValueOnce({ ok: false, codigo: 'FOTO_INVALIDA', error: 'Revisá las fotos y volvé a subirlas.' });
		await pulsar('Enviar a revisión');
		expect(falsa.subirImagen).toHaveBeenCalledTimes(12);
		await pulsar('Enviar a revisión');
		expect(falsa.subirImagen).toHaveBeenCalledTimes(18);
	});

	it('sin un QR esperando fotos no muestra el formulario', async () => {
		await abrir(miQr({ vigente: qr(), espera: null }));
		expect(screen.queryByRole('button', { name: 'Continuar' })).toBeNull();
		expect(screen.getByRole('link', { name: 'Ver mi QR' })).toHaveAttribute('href', '/perfil/qr');
	});
});
