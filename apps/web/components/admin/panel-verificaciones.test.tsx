import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PanelVerificaciones } from './panel-verificaciones';

type Respuesta = { data: unknown; error: unknown };
const falso = vi.hoisted(() => ({ cliente: null as unknown }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => falso.cliente }));

const AHORA = '2026-12-30T12:00:00Z';
const pedido = {
	id: 'v1', usuario_id: 'u1', nombre: 'Ana', apellido: 'Rojas', usuario: 'anita',
	enviado_en: '2026-12-29T15:00:00Z', decidido_en: null, es_propia: false,
};
const propio = { ...pedido, id: 'v2', usuario_id: 'yo', nombre: 'Marco', apellido: 'Paz', usuario: 'marco', es_propia: true };
const verificada = { ...pedido, id: 'v3', usuario_id: 'u3', nombre: 'Luis', apellido: 'Soto', usuario: 'luis', decidido_en: '2026-12-28T15:00:00Z' };

let pendientes: unknown[];
let verificadas: unknown[];
const respuestas = new Map<string, unknown>();
const rpc = vi.fn(async (funcion: string, args?: Record<string, unknown>): Promise<Respuesta> => {
	if (respuestas.has(funcion)) {
		const r = respuestas.get(funcion);
		if (r instanceof Error) throw r;
		return { data: r, error: null };
	}
	if (funcion === 'verificaciones_admin') {
		return { data: { ok: true, verificaciones: args?.p_estado === 'en_revision' ? pendientes : verificadas }, error: null };
	}
	if (funcion === 'abrir_foto_verificacion') {
		return { data: { ok: true, path: `u1/${String(args?.p_foto)}.jpg`, vence_en: new Date(Date.now() + 300_000).toISOString() }, error: null };
	}
	return { data: { ok: true }, error: null };
});
const download = vi.fn(async () => ({ data: new Blob(['sintetica']) as Blob | null, error: null }));
const from = vi.fn(() => ({ download }));
const crear = vi.fn();
const revocar = vi.fn();
let n = 0;

beforeEach(() => {
	vi.clearAllMocks();
	respuestas.clear();
	pendientes = [pedido, propio];
	verificadas = [verificada];
	n = 0;
	falso.cliente = { rpc, storage: { from } };
	crear.mockImplementation(() => `blob:${++n}`);
	vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: crear, revokeObjectURL: revocar }));
	HTMLDialogElement.prototype.showModal = function () { this.open = true; };
	HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const llamadas = (f: string) => rpc.mock.calls.filter(([x]) => x === f).map(([, a]) => a);
const boton = (name: RegExp | string) => screen.getByRole('button', { name });

async function revisar() {
	const r = render(<PanelVerificaciones />);
	fireEvent.click(await screen.findByRole('button', { name: /Revisar a Ana Rojas/ }));
	return r;
}
const imagen = (foto: string) => screen.queryByRole('img', { name: `${foto} de Ana Rojas` });
async function abrir(foto: string, nombre = `Abrir ${foto}`) {
	fireEvent.click(boton(nombre));
	return screen.findByRole('img', { name: `${foto} de Ana Rojas` });
}
async function abrirTodas() {
	await abrir('Carnet, frente');
	await abrir('Carnet, dorso');
	await abrir('Selfie');
}
function completar(carnet = 'E-123456') {
	for (const c of screen.getAllByRole('checkbox')) fireEvent.click(c);
	fireEvent.change(screen.getByLabelText('Número de carnet'), { target: { value: carnet } });
}
const carnet = () => (screen.getByLabelText('Número de carnet') as HTMLInputElement).value;

it('lista pendientes y verificadas con usuario y fecha de La Paz', async () => {
	render(<PanelVerificaciones />);
	expect(await screen.findByText(/Ana Rojas/)).toBeTruthy();
	expect(screen.getByText(/@anita/).textContent).toContain('29 de diciembre de 2026');
	expect(screen.getByText(/@anita/).textContent).toContain('11:00');
	expect(screen.getByRole('heading', { name: /Por revisar/ })).toBeTruthy();
	expect(screen.getByRole('heading', { name: /Verificadas/ })).toBeTruthy();
	expect(llamadas('verificaciones_admin')).toEqual([{ p_estado: 'en_revision' }, { p_estado: 'verificada' }]);
	expect(screen.queryByText(/Se muestran 200/)).toBeNull();
});

it('avisa cuando una lista llega a 200', async () => {
	pendientes = Array.from({ length: 200 }, (_, i) => ({ ...pedido, id: `p${i}` }));
	render(<PanelVerificaciones />);
	expect(await screen.findByText(/Se muestran 200/)).toBeTruthy();
});

it('un pedido propio se ve pero no se revisa ni se quita', async () => {
	verificadas = [{ ...verificada, es_propia: true }];
	render(<PanelVerificaciones />);
	await screen.findByText(/Marco Paz/);
	expect(screen.queryByRole('button', { name: /Revisar a Marco/ })).toBeNull();
	expect(screen.queryByRole('button', { name: /Quitar/ })).toBeNull();
	expect(screen.getAllByText(/lo tiene que (revisar|hacer) otra persona/)).toHaveLength(2);
});

it('baja la foto con la sesión, la muestra en la revisión y la suelta al ocultarla', async () => {
	await revisar();
	const img = await abrir('Carnet, frente');
	expect(img.getAttribute('src')).toBe('blob:1');
	expect(screen.queryByRole('dialog')).toBeNull();
	expect(llamadas('abrir_foto_verificacion')).toEqual([{ p_id: 'v1', p_foto: 'anverso' }]);
	expect(from).toHaveBeenCalledWith('verificaciones');
	expect(download).toHaveBeenCalledWith('u1/anverso.jpg');
	fireEvent.click(boton('Ocultar Carnet, frente'));
	expect(imagen('Carnet, frente')).toBeNull();
	expect(revocar).toHaveBeenCalledWith('blob:1');
	expect((await abrir('Carnet, frente', 'Abrir de nuevo Carnet, frente')).getAttribute('src')).toBe('blob:2');
});

it('muestra las tres a la vez y al reemplazar una suelta la anterior', async () => {
	await revisar();
	await abrirTodas();
	expect(screen.getAllByRole('img')).toHaveLength(3);
	expect(revocar).not.toHaveBeenCalled();
	await abrir('Selfie', 'Abrir de nuevo Selfie');
	await waitFor(() => expect(imagen('Selfie')?.getAttribute('src')).toBe('blob:4'));
	expect(revocar.mock.calls).toEqual([['blob:3']]);
});

it('una foto que tarda no frena las otras', async () => {
	download.mockImplementationOnce(() => new Promise(() => {}));
	await revisar();
	fireEvent.click(boton('Abrir Carnet, frente'));
	expect((await abrir('Selfie')).getAttribute('src')).toBe('blob:1');
});

it('cada foto vence a los 5 minutos de haberla pedido', async () => {
	vi.useFakeTimers({ now: new Date(AHORA), shouldAdvanceTime: true });
	await revisar();
	await abrir('Carnet, frente');
	await act(() => vi.advanceTimersByTimeAsync(120_000));
	await abrir('Selfie');
	await act(() => vi.advanceTimersByTimeAsync(180_000));
	expect(imagen('Carnet, frente')).toBeNull();
	expect(imagen('Selfie')).toBeTruthy();
	expect(revocar.mock.calls).toEqual([['blob:1']]);
	expect(screen.getByText(/Pasaron los 5 minutos/)).toBeTruthy();
	await act(() => vi.advanceTimersByTimeAsync(120_000));
	expect(imagen('Selfie')).toBeNull();
	expect(revocar).toHaveBeenCalledWith('blob:2');
	expect((await abrir('Selfie', 'Abrir de nuevo Selfie')).getAttribute('src')).toBe('blob:3');
});

it('con el reloj 10 minutos adelantado la foto igual se ve 5 minutos', async () => {
	vi.useFakeTimers({ now: new Date(AHORA), shouldAdvanceTime: true });
	respuestas.set('abrir_foto_verificacion', { ok: true, path: 'u1/selfie.jpg', vence_en: new Date(Date.parse(AHORA) - 300_000).toISOString() });
	await revisar();
	await abrir('Selfie');
	await act(() => vi.advanceTimersByTimeAsync(290_000));
	expect(imagen('Selfie')).toBeTruthy();
	await act(() => vi.advanceTimersByTimeAsync(10_000));
	expect(imagen('Selfie')).toBeNull();
});

it('si llega con el permiso vencido no la muestra ni la cuenta como abierta', async () => {
	vi.useFakeTimers({ now: new Date(AHORA), shouldAdvanceTime: true });
	download.mockImplementationOnce(async () => {
		vi.setSystemTime(Date.now() + 300_000);
		return { data: new Blob(['sintetica']), error: null };
	});
	await revisar();
	fireEvent.click(boton('Abrir Selfie'));
	expect(await screen.findByText(/Pasaron los 5 minutos/)).toBeTruthy();
	expect(screen.queryByRole('img')).toBeNull();
	expect(screen.queryByText('Ya la abriste')).toBeNull();
});

it('la foto agrandada se cierra cuando vence', async () => {
	vi.useFakeTimers({ now: new Date(AHORA), shouldAdvanceTime: true });
	await revisar();
	await abrir('Selfie');
	fireEvent.click(boton('Agrandar Selfie'));
	expect(within(screen.getByRole('dialog')).getByRole('img').getAttribute('src')).toBe('blob:1');
	await act(() => vi.advanceTimersByTimeAsync(300_000));
	expect(screen.queryByRole('dialog')).toBeNull();
	expect(screen.queryByRole('img')).toBeNull();
	expect(revocar).toHaveBeenCalledWith('blob:1');
	expect(document.activeElement).toBe(boton('Abrir de nuevo Selfie'));
	await abrir('Selfie', 'Abrir de nuevo Selfie');
	expect(screen.queryByRole('dialog')).toBeNull();
});

it('suelta todas las fotos al desmontar', async () => {
	const { unmount } = await revisar();
	await abrirTodas();
	unmount();
	expect(revocar.mock.calls.map(([u]) => u).sort()).toEqual(['blob:1', 'blob:2', 'blob:3']);
});

it('si la foto no baja, lo dice y no la cuenta como abierta', async () => {
	download.mockResolvedValueOnce({ data: null, error: null });
	await revisar();
	fireEvent.click(boton('Abrir Selfie'));
	expect(await screen.findByText(/No pudimos mostrar la foto/)).toBeTruthy();
	expect(screen.queryByText('Ya la abriste')).toBeNull();
});

it('solo deja aprobar con las tres fotos, los tres controles y el carnet', async () => {
	await revisar();
	const aprobar = boton('Aprobar') as HTMLButtonElement;
	completar();
	expect(aprobar.disabled).toBe(true);
	await abrir('Carnet, frente');
	await abrir('Carnet, dorso');
	expect(aprobar.disabled).toBe(true);
	await abrir('Selfie');
	expect(aprobar.disabled).toBe(false);
	fireEvent.change(screen.getByLabelText('Número de carnet'), { target: { value: '  ' } });
	expect(aprobar.disabled).toBe(true);
	fireEvent.change(screen.getByLabelText('Número de carnet'), { target: { value: '1' } });
	fireEvent.click(screen.getAllByRole('checkbox')[1]!);
	expect(aprobar.disabled).toBe(true);
});

it('aprueba, vuelve a la lista actualizada y no deja el carnet', async () => {
	await revisar();
	await abrirTodas();
	completar();
	pendientes = [];
	fireEvent.click(boton('Aprobar'));
	expect(await screen.findByText(/Aprobaste a Ana Rojas/)).toBeTruthy();
	expect(llamadas('aprobar_verificacion')).toEqual([{
		p_id: 'v1', p_legible: true, p_nombre_coincide: true, p_selfie_coincide: true, p_carnet: 'E-123456',
	}]);
	expect(screen.queryByLabelText('Número de carnet')).toBeNull();
	expect(llamadas('verificaciones_admin')).toHaveLength(4);
	expect(window.location.href).not.toContain('123456');
	expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
});

it('al cerrar la revisión el carnet se borra', async () => {
	await revisar();
	completar();
	fireEvent.click(boton(/Volver a la lista/));
	fireEvent.click(boton(/Revisar a Ana Rojas/));
	expect(carnet()).toBe('');
});

it.each([
	['CARNET_EN_USO', 'Ese carnet ya está en otra cuenta verificada.'],
	['CARNET_INVALIDO', 'Escribí el número de carnet.'],
	['CUENTA_RESTRINGIDA', 'La cuenta está suspendida.'],
	['ES_PROPIA', 'No podés revisar tu propia verificación.'],
	['NO_AUTORIZADO', 'No podés revisar verificaciones.'],
])('con %s muestra el error y conserva lo escrito', async (codigo, error) => {
	await revisar();
	await abrirTodas();
	completar();
	respuestas.set('aprobar_verificacion', { ok: false, codigo, error });
	fireEvent.click(boton('Aprobar'));
	expect((await screen.findByRole('alert')).textContent).toBe(error);
	expect(!!screen.queryByText(/alguien del equipo|otra persona del equipo/)).toBe(['ES_PROPIA', 'NO_AUTORIZADO'].includes(codigo));
	expect(carnet()).toBe('E-123456');
	expect(screen.getAllByRole('checkbox').every((c) => (c as HTMLInputElement).checked)).toBe(true);
});

it('sin conexión conserva lo escrito y no registra el carnet', async () => {
	const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
	await revisar();
	await abrirTodas();
	completar();
	respuestas.set('aprobar_verificacion', new Error('red'));
	fireEvent.click(boton('Aprobar'));
	expect((await screen.findByRole('alert')).textContent).toMatch(/Revisá tu conexión/);
	expect(carnet()).toBe('E-123456');
	expect(JSON.stringify(registro.mock.calls)).not.toContain('123456');
	registro.mockRestore();
});

it('con FALTA_ABRIR pide abrir las fotos otra vez sin perder lo escrito', async () => {
	await revisar();
	await abrirTodas();
	completar();
	respuestas.set('aprobar_verificacion', { ok: false, codigo: 'FALTA_ABRIR', error: 'Abrí las tres fotos antes de aprobar.' });
	fireEvent.click(boton('Aprobar'));
	expect(await screen.findByText('Abrí las tres fotos antes de aprobar.')).toBeTruthy();
	expect(screen.queryByText('Ya la abriste')).toBeNull();
	expect(carnet()).toBe('E-123456');
});

it('con FOTO_NO_DISPONIBLE lo dice junto a las fotos y conserva lo escrito', async () => {
	await revisar();
	completar();
	respuestas.set('abrir_foto_verificacion', { ok: false, codigo: 'FOTO_NO_DISPONIBLE', error: 'Esa foto ya no se puede ver.' });
	fireEvent.click(boton('Abrir Selfie'));
	expect((await screen.findByRole('alert')).textContent).toBe('Esa foto ya no se puede ver.');
	expect(carnet()).toBe('E-123456');
});

it.each(['YA_DECIDIDA', 'NO_ENCONTRADA'])('con %s vuelve a la lista actualizada y explica por qué', async (codigo) => {
	await revisar();
	await abrirTodas();
	completar();
	respuestas.set('aprobar_verificacion', { ok: false, codigo, error: 'Ese pedido ya no está en revisión.' });
	pendientes = [];
	fireEvent.click(boton('Aprobar'));
	expect(await screen.findByText('Ese pedido ya no está en revisión.')).toBeTruthy();
	expect(screen.queryByLabelText('Número de carnet')).toBeNull();
	await waitFor(() => expect(screen.queryByText(/Ana Rojas/)).toBeNull());
});

it('rechaza con un motivo que la persona va a leer', async () => {
	await revisar();
	fireEvent.click(boton('Rechazar'));
	const dialogo = screen.getByRole('dialog');
	expect(dialogo.textContent).toContain('va a leer');
	fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, rechazar' }));
	expect(llamadas('rechazar_verificacion')).toHaveLength(0);
	const motivo = within(dialogo).getByRole('textbox') as HTMLTextAreaElement;
	expect(motivo.maxLength).toBe(500);
	fireEvent.change(motivo, { target: { value: ' La foto está borrosa. ' } });
	respuestas.set('rechazar_verificacion', { ok: false, codigo: 'MOTIVO_INVALIDO', error: 'Escribí un motivo de hasta 500 caracteres.' });
	fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, rechazar' }));
	expect(await within(dialogo).findByRole('alert')).toBeTruthy();
	expect(motivo.value).toBe(' La foto está borrosa. ');
	respuestas.delete('rechazar_verificacion');
	fireEvent.click(await within(dialogo).findByRole('button', { name: 'Sí, rechazar' }));
	expect(await screen.findByText(/Rechazaste el pedido de Ana Rojas/)).toBeTruthy();
	expect(llamadas('rechazar_verificacion')[1]).toEqual({ p_id: 'v1', p_motivo: 'La foto está borrosa.' });
});

it('quita Verificado con motivo y confirmación', async () => {
	render(<PanelVerificaciones />);
	fireEvent.click(await screen.findByRole('button', { name: /Quitar Verificado a Luis Soto/ }));
	const dialogo = screen.getByRole('dialog');
	fireEvent.change(within(dialogo).getByRole('textbox'), { target: { value: 'Nos avisaron de un problema.' } });
	verificadas = [];
	fireEvent.click(within(dialogo).getByRole('button', { name: 'Sí, quitar' }));
	expect(await screen.findByText(/Quitaste el Verificado a Luis Soto/)).toBeTruthy();
	expect(llamadas('quitar_verificacion')).toEqual([{ p_usuario_id: 'u3', p_motivo: 'Nos avisaron de un problema.' }]);
	await waitFor(() => expect(screen.queryByRole('button', { name: /Quitar Verificado a Luis/ })).toBeNull());
});

it('si no puede leer las listas lo dice y deja reintentar', async () => {
	const registro = vi.spyOn(console, 'error').mockImplementation(() => {});
	respuestas.set('verificaciones_admin', new Error('red'));
	render(<PanelVerificaciones />);
	expect((await screen.findByRole('alert')).textContent).toMatch(/conexión/);
	respuestas.delete('verificaciones_admin');
	fireEvent.click(boton('Reintentar'));
	expect(await screen.findByText(/Ana Rojas/)).toBeTruthy();
	registro.mockRestore();
});
