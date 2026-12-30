import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { crearFuenteEvidencia, type ClienteEvidencia } from '@/lib/evidencia/fuente';
import { FotoPrivada } from './foto-privada';
import { SelectorFotos } from './selector-fotos';
import { useFotos } from './use-fotos';

const { preparar, bajar } = vi.hoisted(() => ({ preparar: vi.fn(), bajar: vi.fn() }));
vi.mock('@/lib/cobros/imagen', () => ({ prepararFoto: preparar }));
vi.mock('@/lib/evidencia/fuente', async (real) => ({ ...(await real<typeof import('@/lib/evidencia/fuente')>()), evidenciaDelNavegador: () => ({ bajar }) }));

const canal = { on: vi.fn(), subscribe: vi.fn() };
const upload = vi.fn();
const rpc = vi.fn();
const cliente = {
	rpc, storage: { from: vi.fn(() => ({ upload, download: vi.fn() })) },
	channel: vi.fn(() => canal), removeChannel: vi.fn(), realtime: { setAuth: vi.fn(async () => {}) },
};
const fuente = crearFuenteEvidencia(cliente as unknown as ClienteEvidencia);
const archivo = (n = 'a') => new File([n], `${n}.png`, { type: 'image/png' });

beforeEach(() => {
	let n = 0;
	URL.createObjectURL = vi.fn(() => `blob:${n++}`);
	URL.revokeObjectURL = vi.fn();
	preparar.mockReset().mockImplementation(async () => new Blob(['jpg'], { type: 'image/jpeg' }));
	upload.mockReset().mockResolvedValue({ error: null });
	rpc.mockReset();
	bajar.mockReset();
	canal.on.mockReset().mockReturnValue(canal);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('fuente de evidencia', () => {
	it('sube a la carpeta de la persona y de la orden', async () => {
		const r = await fuente.subir('u1', 'o1', new Blob());
		expect(r).toEqual({ ok: true, ruta: upload.mock.calls[0][0] });
		expect(upload.mock.calls[0][0]).toMatch(/^u1\/o1\/[0-9a-f-]{36}\.jpg$/);
	});
	it('muestra lo que responde la base y no registra textos ajenos', async () => {
		rpc.mockResolvedValueOnce({ data: { ok: false, codigo: 'PLAZO_VENCIDO', error: 'Ya pasó el plazo.' }, error: null });
		await expect(fuente.accion('abrir_reclamo', {})).resolves.toEqual({ ok: false, codigo: 'PLAZO_VENCIDO', error: 'Ya pasó el plazo.' });
		rpc.mockResolvedValueOnce({ data: null, error: { message: 'texto del reclamo' } });
		await expect(fuente.accion('abrir_reclamo', {})).resolves.toMatchObject({ ok: false, codigo: null });
		upload.mockResolvedValueOnce({ error: { message: 'ruta u1/secreta' } });
		await expect(fuente.subir('u1', 'o1', new Blob())).resolves.toMatchObject({ error: expect.stringContaining('No pudimos subir') });
		expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toMatch(/texto del reclamo|secreta/);
	});
	it('no abre el canal si ya se soltó', async () => {
		fuente.suscribir([{ tabla: 'entregas', filtro: 'orden_id=eq.o1' }], () => {})();
		await Promise.resolve();
		expect(cliente.channel).not.toHaveBeenCalled();
	});
});

describe('fotos elegidas', () => {
	it('respeta el máximo y libera lo que sobra', async () => {
		const { result } = renderHook(() => useFotos(2));
		await act(() => result.current.agregar([archivo('a'), archivo('b'), archivo('c')]));
		expect(result.current.fotos).toHaveLength(2);
		expect(result.current.aviso).toBe('Podés mandar hasta 2 fotos.');
		expect(result.current.preparando).toBe(false);
		expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
	});
	it('con lugar para una, la nueva reemplaza a la anterior', async () => {
		const { result } = renderHook(() => useFotos(1));
		await act(() => result.current.agregar([archivo()]));
		await act(() => result.current.agregar([archivo()]));
		expect(result.current.fotos).toEqual([{ id: 1, url: 'blob:1' }]);
		expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:0');
	});
	it('tras un corte sube solo lo que falta, con las mismas rutas', async () => {
		const { result } = renderHook(() => useFotos(5));
		await act(() => result.current.agregar([archivo('a'), archivo('b')]));
		upload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'red' } });
		await expect(result.current.subir(fuente, 'u1', 'o1')).resolves.toMatchObject({ ok: false });
		const r = await result.current.subir(fuente, 'u1', 'o1');
		expect(upload).toHaveBeenCalledTimes(3);
		expect(r).toEqual({ ok: true, rutas: [upload.mock.calls[0][0], upload.mock.calls[2][0]] });
		result.current.olvidarSubidas();
		await result.current.subir(fuente, 'u1', 'o1');
		expect(upload).toHaveBeenCalledTimes(5);
	});
	it('avisa si una foto no se puede leer y se queda con las demás', async () => {
		preparar.mockResolvedValueOnce(null);
		const Prueba = () => { const f = useFotos(3); return <SelectorFotos fotos={f} id="f" etiqueta="Foto del problema" />; };
		render(<Prueba />);
		fireEvent.change(screen.getByLabelText('Galería: Foto del problema'), { target: { files: [archivo('a'), archivo('b')] } });
		await screen.findByRole('img', { name: 'Foto del problema 1' });
		expect(screen.getByRole('alert').textContent).toBe('No pudimos usar esa foto. Probá con otra.');
		await waitFor(() => expect((screen.getByLabelText('Cámara: Foto del problema') as HTMLInputElement).disabled).toBe(false));
		fireEvent.click(screen.getByRole('button', { name: 'Quitar foto del problema 1' }));
		expect(screen.queryByRole('img')).toBeNull();
	});
});

it('con fotos ya guardadas: van primero, se manda su dirección y sobreviven al desmontaje de prueba', async () => {
	const { result } = renderHook(() => useFotos(6, { iniciales: ['https://x/a.jpg'] }), { wrapper: StrictMode });
	expect(result.current.fotos.map((f) => f.url)).toEqual(['https://x/a.jpg']);
	await act(() => result.current.agregar([archivo('b')]));
	act(() => result.current.hacerPortada(result.current.fotos[1]!.id));
	const r = await result.current.subir(fuente, 'u1', 'o1');
	expect(r).toEqual({ ok: true, rutas: [upload.mock.calls[0]![0], 'https://x/a.jpg'] });
	expect(upload).toHaveBeenCalledTimes(1);
});

it('una foto privada que falla se puede reintentar', async () => {
	bajar.mockResolvedValueOnce(null).mockResolvedValueOnce(new Blob(['x']));
	render(<FotoPrivada ruta="u1/o1/a.jpg" alt="Foto de la entrega" />);
	fireEvent.click(await screen.findByRole('button', { name: /Reintentar/ }));
	expect((await screen.findByRole('img', { name: 'Foto de la entrega' })).getAttribute('src')).toBe('blob:0');
});
