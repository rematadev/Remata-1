import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Recepcion } from './recepcion';

const { refresh, router, falso } = vi.hoisted(() => {
	const refresh = vi.fn();
	return { refresh, router: { refresh }, falso: { cliente: null as unknown } };
});
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => falso.cliente }));
vi.mock('@/lib/cobros/imagen', () => ({ prepararFoto: async () => new Blob(['jpg'], { type: 'image/jpeg' }) }));

type Fila = Record<string, unknown>;
let tablas: Record<string, Fila[]>;
let avisar: () => void;
const rpc = vi.fn();
const upload = vi.fn();

// 11:00 en La Paz.
const AHORA = '2026-12-26T15:00:00Z';
const entrega = (libera = '2026-12-27T14:00:00Z') => ({ orden_id: 'o1', foto_path: 'v/o1/e.jpg', registrada_en: '2026-12-26T14:00:00Z', libera_en: libera });
const reclamo = (extra: Fila = {}) => ({
	orden_id: 'o1', motivo: 'roto', texto: 'rajada', fotos: [], estado: 'abierto', created_at: '2026-12-26T15:20:00Z',
	vendedor_vence_en: '2026-12-27T15:20:00Z', remata_vence_en: '2026-12-28T15:20:00Z',
	version_texto: null, version_fotos: [], version_en: null, ...extra,
});

function consulta(tabla: string) {
	const filtros: ((f: Fila) => boolean)[] = [];
	const c = {
		select: () => c,
		eq: (col: string, v: unknown) => (filtros.push((f) => f[col] === v), c),
		in: (col: string, v: unknown[]) => (filtros.push((f) => v.includes(f[col])), c),
		order: () => c,
		limit: () => c,
		then: (ok: (r: unknown) => unknown) =>
			Promise.resolve({ data: structuredClone((tablas[tabla] ?? []).filter((f) => filtros.every((x) => x(f)))), error: null }).then(ok),
	};
	return c;
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(AHORA));
	vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ ahora: Date.parse(AHORA) }) }));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	let n = 0;
	URL.createObjectURL = vi.fn(() => `blob:${n++}`);
	URL.revokeObjectURL = vi.fn();
	HTMLDialogElement.prototype.showModal = function () { this.open = true; };
	HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
	tablas = {
		ordenes: [{ id: 'o1', estado: 'pago_confirmado', live_reserva_id: null, comprador_id: 'yo', vendedor_id: 'v', updated_at: AHORA }],
		pagos: [{ id: 'p1', orden_id: 'o1', live_reserva_id: null, estado: 'pagado', monto: 350, moneda: 'BOB', pagado_en: '2026-12-26T12:00:00Z' }],
		coordinacion_entrega: [{ orden_id: 'o1', modalidad: 'delivery', direccion: 'Av. Busch', horario: '2026-12-26T14:00:00Z', confirmado_comprador_en: 'x', confirmado_vendedor_en: 'x' }],
	};
	rpc.mockReset().mockResolvedValue({ data: { ok: true }, error: null });
	upload.mockReset().mockResolvedValue({ error: null });
	refresh.mockReset();
	const canal = { on: (_t: string, _f: unknown, fn: () => void) => ((avisar = fn), canal), subscribe: () => canal };
	falso.cliente = {
		from: consulta, rpc,
		storage: { from: () => ({ upload, download: async () => ({ data: new Blob(['x']), error: null }) }) },
		channel: () => canal, removeChannel: () => {}, realtime: { setAuth: async () => {} },
	};
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const montar = (calificarHref?: string) =>
	render(<Recepcion ordenId="o1" usuarioId="yo" titulo="Lámpara de pie" vendedor="Valeria Rojas" calificarHref={calificarHref} />);
const h2 = (name: string | RegExp) => screen.findByRole('heading', { level: 2, name });
const boton = (name: string) => screen.getByRole('button', { name });
const releer = () => act(async () => { avisar(); });
const escribir = (texto: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value: texto } });
const foto = async () => {
	fireEvent.change(screen.getByLabelText(/^Galería/), { target: { files: [new File(['a'], 'a.png', { type: 'image/png' })] } });
	await screen.findByRole('img', { name: /1$/ });
};

describe('estados', () => {
	it('sin pago con QR no dibuja nada', async () => {
		tablas.pagos = [];
		const { container } = montar();
		await waitFor(() => expect(container.innerHTML).toBe(''));
	});

	it('antes de la entrega: en camino, con horario y lo que sigue', async () => {
		montar();
		await h2('“Lámpara de pie” está en camino');
		expect(screen.getByText('Pago protegido')).toBeTruthy();
		expect(screen.getByText('Pagaste Bs 350')).toBeTruthy();
		expect(screen.getByText('hoy a las 10:00, en Av. Busch.', { exact: false })).toBeTruthy();
		expect(screen.getByText('Valeria cobra')).toBeTruthy();
		expect(boton('Ver la entrega')).toBeTruthy();
		expect(boton('Tengo un problema')).toBeTruthy();
	});

	it('cuando se acuerda el horario, la página de alrededor se actualiza', async () => {
		const acordada = tablas.coordinacion_entrega;
		tablas.coordinacion_entrega = [{ ...acordada[0], confirmado_vendedor_en: null }];
		montar();
		await h2(/está en camino/);
		expect(refresh).not.toHaveBeenCalled();
		tablas.coordinacion_entrega = acordada;
		await releer();
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	it('entregado: plazo real, foto y confirmación con diálogo', async () => {
		tablas.entregas = [entrega()];
		montar();
		await h2('¿Recibiste “Lámpara de pie”?');
		expect(screen.getByText('Tenés hasta mañana, domingo 27, a las 10:00.')).toBeTruthy();
		expect(screen.getByText('Foto de la entrega, hoy a las 10:00')).toBeTruthy();
		await screen.findByRole('img', { name: 'Foto de la entrega' });
		const abre = boton('Recibí mi producto');
		abre.focus();
		fireEvent.click(abre);
		expect(screen.getByRole('dialog').textContent).toContain('Después no vas a poder reclamar.');
		fireEvent.click(boton('Todavía no'));
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(abre);
		expect(rpc).not.toHaveBeenCalled();
		fireEvent.click(abre);
		const si = boton('Sí, recibí mi producto');
		fireEvent.click(si);
		fireEvent.click(si);
		await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
		expect(rpc.mock.calls).toEqual([['confirmar_recepcion', { p_orden_id: 'o1' }]]);
	});

	it('pasado el plazo no se ofrece reclamar', async () => {
		tablas.entregas = [entrega('2026-12-26T14:30:00Z')];
		montar();
		await h2('¿Recibiste “Lámpara de pie”?');
		expect(screen.queryByRole('button', { name: 'Tengo un problema' })).toBeNull();
		expect(screen.getByText(/ya no podés reclamar/)).toBeTruthy();
		expect(boton('Recibí mi producto')).toBeTruthy();
	});

	it('en revisión: plazo, versión del vendedor y confirmación', async () => {
		tablas.entregas = [entrega()];
		tablas.reclamos = [reclamo({ version_texto: 'Salió sana', version_en: '2026-12-26T16:00:00Z' })];
		montar();
		await h2('Estamos revisando tu reclamo');
		expect(screen.getByText('Pago frenado')).toBeTruthy();
		expect(screen.getByText('antes del lunes 28 a las 11:20')).toBeTruthy();
		expect(screen.getByText('Salió sana')).toBeTruthy();
		expect(boton('Agregar información')).toBeTruthy();
		fireEvent.click(boton('Se arregló: recibí mi producto'));
		expect(screen.getByRole('dialog')).toBeTruthy();
	});

	it('si pasó el plazo de Remata no inventa otro', async () => {
		tablas.reclamos = [reclamo({ remata_vence_en: '2026-12-26T14:00:00Z' })];
		montar();
		await h2('Estamos revisando tu reclamo');
		expect(screen.getByText(/sigue retenida y lo seguimos revisando/)).toBeTruthy();
		expect(screen.queryByText(/Te respondemos/)).toBeNull();
	});

	it('confirmado: listo, sin decir que ya cobró, y calificar solo si hay dónde', async () => {
		tablas.ordenes[0].estado = 'completada';
		tablas.entregas = [entrega()];
		montar('/ordenes/s1#calificar');
		await h2('¡Listo, que la disfrutes!');
		expect(screen.getByText('Ya ordenamos el pago a Valeria.')).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Calificar a Valeria' }).getAttribute('href')).toBe('/ordenes/s1#calificar');
		expect(screen.getByRole('link', { name: 'Ver mis órdenes' })).toBeTruthy();
		cleanup();
		montar();
		await h2('¡Listo, que la disfrutes!');
		expect(screen.queryByRole('link', { name: /Calificar/ })).toBeNull();
	});

	it('liberado solo por las 24 horas', async () => {
		tablas.ordenes[0].estado = 'completada';
		tablas.entregas = [entrega('2026-12-26T14:30:00Z')];
		montar();
		await h2('Compra terminada');
		expect(screen.getByText(/Pasaron las 24 horas sin reclamos/)).toBeTruthy();
	});

	it('reclamo resuelto a favor del vendedor, con la explicación', async () => {
		tablas.ordenes[0].estado = 'completada';
		tablas.reclamos = [reclamo({ estado: 'resuelto_vendedor' })];
		tablas.resoluciones = [{ orden_id: 'o1', decision: 'pagar_vendedor', explicacion: 'Las fotos no muestran daño.', created_at: AHORA }];
		montar();
		await h2('Revisamos tu reclamo');
		expect(screen.getByText('Las fotos no muestran daño.')).toBeTruthy();
	});

	it.each([
		['a_devolver', 'Devolución en camino', 'Te devolvemos los Bs 350'],
		['devuelto', 'Devolución hecha', 'Ya te devolvimos los Bs 350'],
	])('devolución %s', async (estado, etiqueta, titulo) => {
		tablas.ordenes[0].estado = 'cancelada';
		tablas.pagos[0].estado = estado;
		tablas.reclamos = [reclamo({ estado: 'resuelto_comprador' })];
		tablas.resoluciones = [{ orden_id: 'o1', decision: 'devolver_comprador', explicacion: 'Llegó dañada.', created_at: AHORA }];
		montar();
		await h2(titulo);
		expect(screen.getByText(etiqueta)).toBeTruthy();
		expect(screen.getByText('Llegó dañada.')).toBeTruthy();
		expect(screen.getByText('Remata resolvió tu reclamo')).toBeTruthy();
	});
});

describe('reclamo', () => {
	const abrir = async () => {
		montar();
		await h2(/Lámpara/);
		fireEvent.click(boton('Tengo un problema'));
		await h2('¿Qué pasó?');
	};

	it('antes de la entrega solo "No me llegó", sin fotos, y muestra el texto de la base', async () => {
		rpc.mockResolvedValue({ data: { ok: false, codigo: 'TODAVIA_NO', error: 'Todavía no pasó el horario acordado.' }, error: null });
		await abrir();
		expect(screen.getAllByRole('radio')).toHaveLength(1);
		fireEvent.click(screen.getByLabelText('No me llegó'));
		escribir('  Nunca vino  ');
		expect(screen.queryByLabelText(/^Galería/)).toBeNull();
		fireEvent.click(boton('Enviar reclamo'));
		await screen.findByText('Todavía no pasó el horario acordado.');
		expect(rpc).toHaveBeenCalledWith('abrir_reclamo', { p_orden_id: 'o1', p_motivo: 'no_llego', p_texto: 'Nunca vino', p_fotos: [] });
		expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('  Nunca vino  ');
	});

	it('pide motivo, texto y fotos', async () => {
		tablas.entregas = [entrega()];
		await abrir();
		expect(screen.getAllByRole('radio')).toHaveLength(4);
		fireEvent.click(boton('Enviar reclamo'));
		expect(screen.getByText('Elegí qué pasó.')).toBeTruthy();
		fireEvent.click(screen.getByLabelText('Llegó roto o no funciona'));
		fireEvent.click(boton('Enviar reclamo'));
		expect(screen.getByText('Contanos qué pasó, aunque sea en una frase.')).toBeTruthy();
		escribir('rajada');
		fireEvent.click(boton('Enviar reclamo'));
		expect(screen.getByText('Agregá al menos una foto.')).toBeTruthy();
		expect(rpc).not.toHaveBeenCalled();
		expect(upload).not.toHaveBeenCalled();
	});

	it('tras un corte reintenta sin volver a subir, y una relectura no desmonta el formulario', async () => {
		tablas.entregas = [entrega()];
		rpc.mockResolvedValueOnce({ data: null, error: { message: 'red' } });
		await abrir();
		fireEvent.click(screen.getByLabelText('Le falta algo'));
		escribir('falta la pantalla');
		await foto();
		await releer();
		expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('falta la pantalla');
		expect(screen.getByRole('img', { name: /1$/ })).toBeTruthy();
		fireEvent.click(boton('Enviar reclamo'));
		await screen.findByText(/No pudimos completar la acción/);
		expect(screen.getByRole('img', { name: /1$/ })).toBeTruthy();
		fireEvent.click(boton('Enviar reclamo'));
		await h2('¿Recibiste “Lámpara de pie”?');
		expect(upload).toHaveBeenCalledTimes(1);
		expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[0]);
	});

	it('con FOTO_INVALIDA vuelve a subir', async () => {
		tablas.entregas = [entrega()];
		rpc.mockResolvedValueOnce({ data: { ok: false, codigo: 'FOTO_INVALIDA', error: 'Revisá las fotos y volvé a subirlas.' }, error: null });
		await abrir();
		fireEvent.click(screen.getByLabelText('No es lo que compré'));
		escribir('otra cosa');
		await foto();
		fireEvent.click(boton('Enviar reclamo'));
		await screen.findByText('Revisá las fotos y volvé a subirlas.');
		fireEvent.click(boton('Enviar reclamo'));
		await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
	});

	it('si el caso se cierra con el formulario abierto, lo explica', async () => {
		tablas.entregas = [entrega()];
		await abrir();
		tablas.ordenes[0].estado = 'completada';
		await releer();
		await screen.findByText(/Esta compra ya se cerró/);
		expect(screen.queryByRole('textbox')).toBeNull();
		fireEvent.click(boton('Volver a la orden'));
		await h2('¡Listo, que la disfrutes!');
		expect(refresh).toHaveBeenCalled();
	});

	it('agregar información exige texto y la envía', async () => {
		tablas.reclamos = [reclamo()];
		montar();
		await h2('Estamos revisando tu reclamo');
		fireEvent.click(boton('Agregar información'));
		fireEvent.click(boton('Enviar información'));
		expect(screen.getByText('Escribí qué querés agregar.')).toBeTruthy();
		escribir('otra raya');
		fireEvent.click(boton('Enviar información'));
		await screen.findByText('Recibimos tu información.');
		tablas.ordenes[0].estado = 'cancelada';
		tablas.pagos[0].estado = 'devuelto';
		tablas.resoluciones = [{ orden_id: 'o1', decision: 'devolver_comprador', explicacion: 'Está rota.', created_at: AHORA }];
		await releer();
		await h2(/^Ya te devolvimos/);
		expect(screen.queryByText('Recibimos tu información.')).toBeNull();
		expect(rpc).toHaveBeenCalledWith('agregar_info_reclamo', { p_orden_id: 'o1', p_texto: 'otra raya', p_fotos: [] });
	});
});
