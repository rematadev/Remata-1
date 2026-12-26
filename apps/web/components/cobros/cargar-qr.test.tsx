import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fuenteFalsa, simularUrls } from './muestra';

const { fuente, push, preparar } = vi.hoisted(() => ({ fuente: vi.fn(), push: vi.fn(), preparar: vi.fn() }));
vi.mock('@/lib/cobros/fuente', () => ({ fuenteDelNavegador: fuente }));
vi.mock('@/lib/cobros/leer-qr', () => ({ prepararQr: preparar }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

import { CargarQr } from './cargar-qr';

const jpg = new Blob(['jpg'], { type: 'image/jpeg' });
let falsa: ReturnType<typeof fuenteFalsa>;
const elegir = () => act(async () => {
	fireEvent.change(screen.getByLabelText('Elegir la imagen de mi QR'), { target: { files: [new File(['x'], 'qr.png', { type: 'image/png' })] } });
});
const pulsar = (nombre: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nombre })); });
const completar = (dueno = /Mío/) => {
	fireEvent.change(screen.getByLabelText('¿Cuándo vence?'), { target: { value: '2028-12-26' } });
	fireEvent.click(screen.getByRole('radio', { name: dueno }));
	fireEvent.click(screen.getByRole('checkbox', { name: 'Lo creé sin monto' }));
};

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-26T16:00:00Z'));
	simularUrls();
	falsa = fuenteFalsa();
	fuente.mockReturnValue(falsa);
	preparar.mockResolvedValue({ ok: true, contenido: 'contenido-del-qr', jpg });
	render(<CargarQr usuarioId="u1" nombre="Ana Paz" />);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe('cargar mi QR', () => {
	it('explica por qué no se leyó y deja elegir otra', async () => {
		preparar.mockResolvedValueOnce({ ok: false, motivo: 'sin_qr' });
		await elegir();
		expect(screen.getByRole('alert')).toHaveTextContent('No encontramos un QR en esa imagen.');
		await elegir();
		expect(screen.getByRole('heading', { level: 1, name: '¿Es este tu QR?' })).toHaveFocus();
		expect(screen.queryByRole('alert')).toBeNull();
	});

	it('no marca nada de antemano y pone cada error al lado de su campo', async () => {
		await elegir();
		for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
		expect(screen.getByRole('checkbox')).not.toBeChecked();
		await pulsar('Guardar mi QR');
		expect(screen.getByLabelText('¿Cuándo vence?')).toHaveAccessibleDescription('Escribí la fecha de vencimiento.');
		expect(screen.getByRole('group', { name: '¿A nombre de quién está?' })).toHaveAccessibleDescription('Elegí a nombre de quién está.');
		expect(screen.getByRole('checkbox')).toHaveAccessibleDescription('Confirmá que lo creaste sin monto.');
		expect(screen.getByLabelText('¿Cuándo vence?')).toHaveFocus();
		expect(falsa.subirImagen).not.toHaveBeenCalled();
	});

	it('limita la fecha a entre 1 mes y 2 años', async () => {
		await elegir();
		const fecha = screen.getByLabelText('¿Cuándo vence?');
		expect(fecha).toHaveAttribute('min', '2027-01-26');
		expect(fecha).toHaveAttribute('max', '2028-12-26');
	});

	it('guarda un QR propio y lleva a ver que se está comprobando', async () => {
		await elegir();
		completar();
		await pulsar('Guardar mi QR');
		expect(falsa.subirImagen).toHaveBeenCalledWith('qr-cobro', 'u1', jpg);
		expect(falsa.cargar).toHaveBeenCalledWith(expect.objectContaining({ contenido: 'contenido-del-qr', vence: '2028-12-26', deOtraPersona: false }));
		expect(push).toHaveBeenCalledWith('/perfil/qr');
		expect(document.body.textContent).not.toContain('Listo para cobrar');
	});

	it('el de otra persona sigue a las fotos', async () => {
		await elegir();
		completar(/De otra persona/);
		await pulsar('Continuar');
		expect(push).toHaveBeenCalledWith('/perfil/qr/revision');
	});

	it('si falla el guardado, reintenta sin subir la imagen de nuevo', async () => {
		falsa.cargar.mockResolvedValueOnce({ ok: false, codigo: null, error: 'Sin red.' });
		await elegir();
		completar();
		await pulsar('Guardar mi QR');
		expect(screen.getByRole('alert')).toHaveTextContent('Sin red.');
		await pulsar('Guardar mi QR');
		expect(falsa.subirImagen).toHaveBeenCalledTimes(1);
		expect(push).toHaveBeenCalledTimes(1);
	});

	it('manda a verificar el celular', async () => {
		falsa.cargar.mockResolvedValue({ ok: false, codigo: 'NO_VERIFICADO', error: 'Verificá tu celular para continuar.' });
		await elegir();
		completar();
		await pulsar('Guardar mi QR');
		expect(screen.getByRole('link', { name: 'Verificar celular' })).toHaveAttribute('href', expect.stringContaining('/auth/celular'));
	});

	it('avisa antes de guardar que el QR tiene monto', async () => {
		preparar.mockResolvedValue({ ok: true, contenido: '0002015406150.006304ABCD', jpg });
		await elegir();
		expect(screen.getByRole('alert')).toHaveTextContent('Este QR tiene un monto fijo de 150.00.');
		expect(document.body.textContent).not.toContain('0002015406');
		// Con monto fijo no sirve para cobrar: solo se puede elegir otra imagen.
		expect(screen.queryByLabelText('Lo creé sin monto')).toBeNull();
		expect(screen.queryByRole('button', { name: 'Guardar mi QR' })).toBeNull();
		expect(screen.getByRole('button', { name: 'Elegir otra imagen' })).toBeTruthy();
	});
});
