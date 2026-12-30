import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { simularUrls } from '@/components/cobros/muestra';
import type { Verificacion as Datos } from '@/lib/verificacion/estado';

const { fuente, preparar } = vi.hoisted(() => ({ fuente: vi.fn(), preparar: vi.fn() }));
vi.mock('@/lib/verificacion/fuente', () => ({ fuenteVerificacion: fuente }));
vi.mock('@/lib/cobros/imagen', () => ({ prepararFoto: preparar }));

import { Verificacion } from './verificacion';

const datos = (cambios: Partial<Datos> = {}): Datos => ({
	estado: 'sin_pedir', motivo: null, enviado_en: null, puede_enviar: true, por_que_no: null, ...cambios,
});
const NOMBRES = ['Carnet, frente', 'Carnet, dorso', 'Selfie'];
let n = 0;
let falsa: ReturnType<typeof falsaFuente>;
let urls: ReturnType<typeof simularUrls>;

function falsaFuente(d: Datos) {
	return {
		leer: vi.fn().mockResolvedValue({ ok: true, datos: d }),
		subirFoto: vi.fn().mockImplementation(async () => ({ ok: true, ruta: `u1/${++n}.jpg` })),
		enviar: vi.fn().mockResolvedValue({ ok: true }),
		cancelar: vi.fn().mockResolvedValue({ ok: true }),
	};
}
async function abrir(d: Datos = datos()) {
	falsa = falsaFuente(d);
	fuente.mockReturnValue(falsa);
	const r = render(<Verificacion usuarioId="u1" />);
	await act(async () => {});
	return r;
}
const poner = (etiqueta: string) => act(async () => {
	fireEvent.change(screen.getByLabelText(etiqueta), { target: { files: [new File([etiqueta], 'f.jpg', { type: 'image/jpeg' })] } });
});
const pulsar = (nombre: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nombre })); });
const ponerTodas = async () => { for (const nombre of NOMBRES) await poner(`Cámara: ${nombre}`); };
const enviar = () => pulsar('Enviar para verificar');
const falla = (codigo: string | null, error: string) => ({ ok: false, codigo, error });

beforeEach(() => {
	n = 0;
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-30T12:00:00Z'));
	urls = simularUrls();
	preparar.mockImplementation(async (f: Blob) => new Blob([f], { type: 'image/jpeg' }));
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe('pedir la verificación', () => {
	it('explica lo esencial antes de enviar', async () => {
		await abrir();
		const texto = document.body.textContent;
		for (const parte of ['Las fotos solo las ve Remata', 'las borramos apenas decide', 'No guardamos el número de tu carnet', 'no es una garantía'])
			expect(texto).toContain(parte);
	});

	it('usa la cámara frontal para la selfie, la trasera para el carnet, y deja elegir de la galería', async () => {
		await abrir();
		expect(screen.getByLabelText('Cámara: Carnet, frente')).toHaveAttribute('capture', 'environment');
		expect(screen.getByLabelText('Cámara: Carnet, dorso')).toHaveAttribute('capture', 'environment');
		expect(screen.getByLabelText('Cámara: Selfie')).toHaveAttribute('capture', 'user');
		for (const nombre of NOMBRES) expect(screen.getByLabelText(`Galería: ${nombre}`)).not.toHaveAttribute('capture');
	});

	it('no sube nada si falta una foto', async () => {
		await abrir();
		await poner('Cámara: Carnet, frente');
		await enviar();
		expect(screen.getByRole('alert')).toHaveTextContent('Faltan 2 fotos.');
		expect(screen.getByLabelText('Cámara: Carnet, dorso')).toHaveFocus();
		expect(falsa.subirFoto).not.toHaveBeenCalled();
	});

	it('muestra la vista previa, deja repetir y libera la anterior', async () => {
		const { unmount } = await abrir();
		await poner('Cámara: Selfie');
		expect(screen.getByRole('img', { name: 'Selfie' })).toHaveAttribute('src', 'blob:1');
		await poner('Galería: Selfie');
		expect(urls.soltar).toHaveBeenCalledWith('blob:1');
		unmount();
		expect(urls.soltar).toHaveBeenCalledWith('blob:2');
	});

	it('avisa si no puede usar una foto', async () => {
		await abrir();
		preparar.mockResolvedValueOnce(null);
		await poner('Galería: Selfie');
		expect(screen.getByRole('alert')).toHaveTextContent('No pudimos usar esa foto.');
	});

	it('sube las tres, las envía en orden, pasa a revisión y no guarda nada en el navegador', async () => {
		const guardar = vi.spyOn(Storage.prototype, 'setItem');
		await abrir();
		await ponerTodas();
		falsa.leer.mockResolvedValue({ ok: true, datos: datos({ estado: 'en_revision', enviado_en: '2026-12-30T02:00:00Z', puede_enviar: false }) });
		await enviar();
		expect(falsa.enviar).toHaveBeenCalledWith(['u1/1.jpg', 'u1/2.jpg', 'u1/3.jpg']);
		expect(screen.getByRole('heading', { level: 1, name: 'Estamos revisando tus fotos' })).toHaveFocus();
		expect(document.body.textContent).toContain('29 de diciembre de 2026');
		expect(urls.soltar).toHaveBeenCalledTimes(3);
		expect(guardar).not.toHaveBeenCalled();
	});

	it('si falla una subida conserva las fotos y al reintentar no repite las ya subidas', async () => {
		await abrir();
		await ponerTodas();
		falsa.subirFoto.mockResolvedValueOnce({ ok: true, ruta: 'u1/a.jpg' }).mockResolvedValueOnce(falla(null, 'Sin conexión.'));
		await enviar();
		expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión.');
		expect(screen.getAllByRole('img')).toHaveLength(3);
		await enviar();
		expect(falsa.subirFoto).toHaveBeenCalledTimes(4);
		expect(falsa.enviar).toHaveBeenCalledWith(['u1/a.jpg', 'u1/1.jpg', 'u1/2.jpg']);
	});

	it('si falla el envío reintenta con las mismas rutas sin volver a subir', async () => {
		await abrir();
		await ponerTodas();
		falsa.enviar.mockResolvedValueOnce(falla(null, 'Sin conexión.'));
		await enviar();
		await enviar();
		expect(falsa.subirFoto).toHaveBeenCalledTimes(3);
		expect(falsa.enviar.mock.calls[1]).toEqual(falsa.enviar.mock.calls[0]);
	});

	it('con FOTO_INVALIDA deja repetir y vuelve a subir', async () => {
		await abrir();
		await ponerTodas();
		falsa.enviar.mockResolvedValueOnce(falla('FOTO_INVALIDA', 'Revisá las fotos y volvé a subirlas.'));
		await enviar();
		expect(screen.getByRole('alert')).toHaveTextContent('Revisá las fotos');
		await poner('Cámara: Selfie');
		await enviar();
		expect(falsa.subirFoto).toHaveBeenCalledTimes(6);
		expect(falsa.enviar).toHaveBeenLastCalledWith(['u1/4.jpg', 'u1/5.jpg', 'u1/6.jpg']);
	});

	it('vuelve a subir las fotos viejas antes de que la base las rechace', async () => {
		await abrir();
		await ponerTodas();
		falsa.enviar.mockResolvedValueOnce(falla(null, 'Sin conexión.'));
		await enviar();
		vi.setSystemTime(new Date('2026-12-30T23:30:00Z'));
		await enviar();
		expect(falsa.subirFoto).toHaveBeenCalledTimes(6);
	});

	it.each([
		['FALTAN_DATOS', 'Completar mis datos', '/auth/completar-datos?redirect=%2Fperfil%2Fverificacion'],
		['SIN_CELULAR', 'Verificar mi celular', '/auth/celular?redirect=%2Fperfil%2Fverificacion'],
		['SIN_SESION', 'Iniciar sesión', '/auth?redirect=%2Fperfil%2Fverificacion'],
	])('%s al enviar: enlaza adonde se arregla', async (codigo, enlace, href) => {
		await abrir();
		await ponerTodas();
		falsa.enviar.mockResolvedValueOnce(falla(codigo, 'Mensaje.'));
		await enviar();
		expect(screen.getByRole('link', { name: enlace })).toHaveAttribute('href', href);
		expect(screen.getAllByRole('img')).toHaveLength(3);
	});

	it.each(['CUENTA_RESTRINGIDA', 'DEMASIADOS_ENVIOS'])('%s al enviar: muestra el mensaje', async (codigo) => {
		await abrir();
		await ponerTodas();
		falsa.enviar.mockResolvedValueOnce(falla(codigo, 'Mensaje de la base.'));
		await enviar();
		expect(screen.getByRole('alert')).toHaveTextContent('Mensaje de la base.');
	});

	it.each([
		['YA_EN_REVISION', 'en_revision', 'Estamos revisando tus fotos'],
		['YA_VERIFICADA', 'verificada', 'Tu cuenta está verificada'],
	] as const)('%s al enviar: muestra el estado real', async (codigo, estado, titulo) => {
		await abrir();
		await ponerTodas();
		falsa.enviar.mockResolvedValueOnce(falla(codigo, 'Mensaje.'));
		falsa.leer.mockResolvedValue({ ok: true, datos: datos({ estado, puede_enviar: false }) });
		await enviar();
		expect(screen.getByRole('heading', { level: 1, name: titulo })).toBeInTheDocument();
	});
});

describe('estados', () => {
	it.each([
		['FALTAN_DATOS', 'Completar mis datos'],
		['SIN_CELULAR', 'Verificar mi celular'],
	] as const)('sin poder enviar por %s enlaza adonde se arregla y no pide fotos', async (por_que_no, enlace) => {
		await abrir(datos({ puede_enviar: false, por_que_no }));
		expect(screen.getByRole('link', { name: enlace })).toBeInTheDocument();
		expect(screen.queryByLabelText('Cámara: Selfie')).toBeNull();
	});

	it.each([
		['CUENTA_RESTRINGIDA', 'Tu cuenta está restringida'],
		['DEMASIADOS_ENVIOS', 'Probá de nuevo mañana'],
	] as const)('sin poder enviar por %s lo dice', async (por_que_no, texto) => {
		await abrir(datos({ estado: 'rechazada', motivo: 'Borrosa.', puede_enviar: false, por_que_no }));
		expect(document.body.textContent).toContain(texto);
		expect(screen.queryByLabelText('Cámara: Selfie')).toBeNull();
	});

	it.each([
		['rechazada', 'El carnet no se lee.'],
		['quitada', 'El carnet no era tuyo.'],
		['cancelada', null],
	] as const)('%s: muestra por qué y deja enviar de nuevo', async (estado, motivo) => {
		await abrir(datos({ estado, motivo }));
		if (motivo) expect(document.body.textContent).toContain(motivo);
		else expect(document.body.textContent).toContain('si cambiaste tu nombre o apellido');
		expect(screen.getByRole('button', { name: 'Enviar para verificar' })).toBeEnabled();
	});

	it('verificada: lo dice y no pide fotos', async () => {
		await abrir(datos({ estado: 'verificada', puede_enviar: false }));
		expect(screen.getByRole('heading', { level: 1, name: 'Tu cuenta está verificada' })).toBeInTheDocument();
		expect(screen.queryByLabelText('Cámara: Selfie')).toBeNull();
	});

	const enRevision = datos({ estado: 'en_revision', enviado_en: '2026-12-29T15:00:00Z', puede_enviar: false });

	it('cancela solo después de confirmar', async () => {
		await abrir(enRevision);
		await pulsar('Cancelar el pedido');
		expect(falsa.cancelar).not.toHaveBeenCalled();
		await pulsar('No, seguir esperando');
		expect(screen.getByRole('button', { name: 'Cancelar el pedido' })).toHaveFocus();
		await pulsar('Cancelar el pedido');
		falsa.leer.mockResolvedValue({ ok: true, datos: datos({ estado: 'cancelada' }) });
		await pulsar('Sí, cancelar');
		expect(falsa.cancelar).toHaveBeenCalledOnce();
		expect(screen.getByRole('button', { name: 'Enviar para verificar' })).toBeInTheDocument();
	});

	it('si no puede cancelar muestra el error y sigue en revisión', async () => {
		await abrir(enRevision);
		falsa.cancelar.mockResolvedValue(falla(null, 'Sin conexión.'));
		await pulsar('Cancelar el pedido');
		await pulsar('Sí, cancelar');
		expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión.');
		expect(screen.getByRole('heading', { level: 1, name: 'Estamos revisando tus fotos' })).toBeInTheDocument();
	});

	it('si no puede leer ofrece reintentar', async () => {
		falsa = falsaFuente(datos());
		falsa.leer.mockResolvedValueOnce(falla(null, 'Sin conexión.'));
		fuente.mockReturnValue(falsa);
		render(<Verificacion usuarioId="u1" />);
		await act(async () => {});
		await pulsar('Reintentar');
		expect(screen.getByRole('button', { name: 'Enviar para verificar' })).toBeInTheDocument();
	});
});
