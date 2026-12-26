import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearFuenteCobros, type ClienteCobros } from './fuente';

function cliente() {
	const canal = { on: vi.fn(), subscribe: vi.fn() };
	canal.on.mockReturnValue(canal);
	const upload = vi.fn().mockResolvedValue({ error: null });
	const download = vi.fn().mockResolvedValue({ data: new Blob(['x']), error: null });
	const falso = {
		rpc: vi.fn().mockResolvedValue({ data: { ok: true }, error: null }),
		storage: { from: vi.fn(() => ({ upload, download })) },
		channel: vi.fn(() => canal),
		removeChannel: vi.fn(),
		realtime: { setAuth: vi.fn().mockResolvedValue(undefined) },
	};
	return { falso, canal, upload, fuente: crearFuenteCobros(falso as unknown as ClienteCobros) };
}
afterEach(() => vi.restoreAllMocks());

describe('fuente de cobros', () => {
	it('lee el estado con mi_qr_cobro', async () => {
		const { falso, fuente } = cliente();
		falso.rpc.mockResolvedValue({ data: { ok: true, vigente: null, nuevo: null, espera: 'sin_qr', esperando: '325.50', retenido: 0 }, error: null });
		await expect(fuente.leer()).resolves.toEqual({ ok: true, datos: { vigente: null, nuevo: null, espera: 'sin_qr', esperando: 325.5, retenido: 0 } });
		expect(falso.rpc).toHaveBeenCalledWith('mi_qr_cobro', undefined);
	});

	it('sube cada imagen como JPG en la carpeta propia, con nombre nuevo', async () => {
		const { falso, upload, fuente } = cliente();
		const r = await fuente.subirImagen('revision-qr', 'u1', new Blob(['x']));
		expect(r).toEqual({ ok: true, ruta: upload.mock.calls[0][0] });
		expect(upload.mock.calls[0][0]).toMatch(/^u1\/[0-9a-f-]{36}\.jpg$/);
		expect(upload.mock.calls[0][2]).toEqual({ contentType: 'image/jpeg' });
		expect(falso.storage.from).toHaveBeenCalledWith('revision-qr');
	});

	it('muestra el límite diario y no repite en consola lo que devuelve el servidor', async () => {
		const consola = vi.spyOn(console, 'error').mockImplementation(() => {});
		const { upload, falso, fuente } = cliente();
		upload.mockResolvedValueOnce({ error: { message: 'Llegaste al límite de fotos por hoy.' } });
		await expect(fuente.subirImagen('qr-cobro', 'u1', new Blob())).resolves.toMatchObject({ ok: false, error: 'Llegaste al límite de fotos por hoy.' });
		upload.mockResolvedValueOnce({ error: { message: 'ruta u1/secreta.jpg' } });
		await expect(fuente.subirImagen('qr-cobro', 'u1', new Blob())).resolves.toMatchObject({ ok: false, error: 'No pudimos subir la foto. Revisá tu conexión y volvé a intentar.' });
		falso.rpc.mockResolvedValueOnce({ data: null, error: { message: '000201SECRETO' } });
		await expect(fuente.cargar({ ruta: 'u1/a.jpg', contenido: '000201SECRETO', vence: '2028-01-01', deOtraPersona: false })).resolves.toMatchObject({ ok: false, codigo: null });
		falso.rpc.mockRejectedValueOnce(new Error('red'));
		await expect(fuente.cancelar('q1')).resolves.toMatchObject({ ok: false });
		expect(JSON.stringify(consola.mock.calls)).not.toMatch(/SECRETO|secreta/);
	});

	it('llama a las funciones de la base con sus parámetros', async () => {
		const { falso, fuente } = cliente();
		await fuente.cargar({ ruta: 'u1/a.jpg', contenido: 'c', vence: '2028-01-01', deOtraPersona: true });
		expect(falso.rpc).toHaveBeenLastCalledWith('cargar_qr_cobro', { p_imagen_path: 'u1/a.jpg', p_contenido: 'c', p_vence_en: '2028-01-01', p_de_otra_persona: true, p_sin_monto: true });
		await fuente.enviarFotos('q1', 'Rosa Rojas', ['a', 'b']);
		expect(falso.rpc).toHaveBeenLastCalledWith('enviar_fotos_qr', { p_qr_id: 'q1', p_titular_nombre: 'Rosa Rojas', p_fotos: ['a', 'b'] });
		await fuente.cancelar('q1');
		expect(falso.rpc).toHaveBeenLastCalledWith('cancelar_qr_cobro', { p_qr_id: 'q1' });
	});

	it.each([
		['QR_NO_DISPONIBLE', 'Ese QR no se puede usar.'],
		['CUENTA_RESTRINGIDA', 'Tu cuenta está suspendida.'],
		['NO_VERIFICADO', 'Verificá tu celular para continuar.'],
		['OTRO', 'Texto de la base.'],
	])('traduce %s', async (codigo, texto) => {
		const { falso, fuente } = cliente();
		falso.rpc.mockResolvedValue({ data: { ok: false, codigo, error: codigo === 'OTRO' ? 'Texto de la base.' : 'x' }, error: null });
		await expect(fuente.cancelar('q1')).resolves.toEqual({ ok: false, codigo, error: texto });
	});

	it('escucha solo los QR propios y suelta el canal', async () => {
		const { falso, canal, fuente } = cliente();
		const cambiar = vi.fn();
		const soltar = fuente.suscribir('u1', cambiar);
		await Promise.resolve();
		expect(canal.on).toHaveBeenCalledWith('postgres_changes', { event: '*', schema: 'public', table: 'qr_vendedor', filter: 'vendedor_id=eq.u1' }, cambiar);
		canal.subscribe.mock.calls[0][0]('SUBSCRIBED');
		expect(cambiar).toHaveBeenCalled();
		soltar();
		expect(falso.removeChannel).toHaveBeenCalledWith(canal);
	});
});
