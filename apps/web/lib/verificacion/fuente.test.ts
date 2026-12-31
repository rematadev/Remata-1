import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearFuenteVerificacion } from './fuente';

const DATOS = { ok: true, estado: 'rechazada', motivo: 'No se lee.', enviado_en: '2026-12-29T12:00:00Z', decidido_en: null, puede_enviar: true, por_que_no: null };

function cliente(data: unknown = DATOS, error: unknown = null) {
	const upload = vi.fn().mockResolvedValue({ error: null });
	const from = vi.fn(() => ({ upload, download: vi.fn() }));
	const rpc = vi.fn().mockResolvedValue({ data, error });
	return { rpc, upload, from, fuente: crearFuenteVerificacion({ rpc, storage: { from }, channel: vi.fn(), removeChannel: vi.fn(), realtime: { setAuth: vi.fn() } }) };
}
afterEach(() => vi.restoreAllMocks());

describe('fuente de verificación', () => {
	it('sube el JPEG al bucket privado, en la carpeta de la persona', async () => {
		const c = cliente();
		const r = await c.fuente.subirFoto('u1', new Blob(['x'], { type: 'image/jpeg' }));
		expect(c.from).toHaveBeenCalledWith('verificaciones');
		expect(r.ok && r.ruta).toMatch(/^u1\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/);
		expect(c.upload.mock.calls[0][2]).toEqual({ contentType: 'image/jpeg' });
	});

	it('manda las tres rutas en orden', async () => {
		const c = cliente({ ok: true, estado: 'en_revision', enviado_en: 'x' });
		expect(await c.fuente.enviar(['a', 'b', 'c'])).toEqual({ ok: true });
		expect(c.rpc).toHaveBeenCalledWith('enviar_verificacion', { p_anverso: 'a', p_reverso: 'b', p_selfie: 'c' });
	});

	it('lee el estado y descarta una respuesta que no reconoce', async () => {
		expect(await cliente().fuente.leer()).toMatchObject({ ok: true, datos: { estado: 'rechazada', motivo: 'No se lee.' } });
		expect(await cliente({ ok: true, estado: 'otro' }).fuente.leer()).toMatchObject({ ok: false, codigo: null });
	});

	it('pasa el código y el mensaje de la base', async () => {
		const c = cliente({ ok: false, codigo: 'NO_PENDIENTE', error: 'No tenés un pedido en revisión.' });
		expect(await c.fuente.cancelar()).toEqual({ ok: false, codigo: 'NO_PENDIENTE', error: 'No tenés un pedido en revisión.' });
	});

	it('ante una falla de conexión no registra datos', async () => {
		const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
		const c = cliente(null, { message: 'u1/secreto.jpg' });
		const r = await c.fuente.enviar(['u1/secreto.jpg', 'b', 'c']);
		expect(r).toMatchObject({ ok: false, codigo: null });
		expect(JSON.stringify(registro.mock.calls)).not.toContain('secreto');
	});
});
