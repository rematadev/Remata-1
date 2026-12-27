import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PanelPagos } from './panel-pagos';

type Fila = Record<string, unknown>;
const falso = vi.hoisted(() => ({ cliente: null as unknown, leido: null as string | null }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => falso.cliente }));
vi.mock('@/lib/cobros/imagen', () => ({ abrirImagen: async () => ({ ancho: 1, alto: 1 }) }));
vi.mock('@/lib/cobros/leer-qr', () => ({ buscarQr: async () => falso.leido }));

const AHORA = '2026-12-26T22:00:00Z';

const reclamo: Fila = {
	tipo: 'reclamo', orden_id: 'o1', titulo: 'Mesa ratona', monto: 420, comision: 29.4, neto: 390.6, moneda: 'BOB',
	comprador_nombre: 'Martín Suárez', vendedor_nombre: 'Valeria Rojas', motivo: 'roto', texto: 'Una pata se salió.',
	fotos: ['c/o1/a.jpg'], creado_en: '2026-12-26T22:00:00Z',
	agregados: [{ texto: 'Mandé otra foto.', fotos: ['c/o1/b.jpg'], creado_en: '2026-12-26T22:00:00Z' }],
	version_texto: 'Salió entera.', version_fotos: ['v/o1/c.jpg'], version_en: '2026-12-26T22:00:00Z',
	vendedor_vence_en: '2026-12-27T22:00:00Z', remata_vence_en: '2026-12-28T22:00:00Z',
	foto_entrega: 'v/o1/e.jpg', entregada_en: '2026-12-26T19:00:00Z', libera_en: '2026-12-27T19:00:00Z',
	pagado_en: '2026-12-26T12:00:00Z', modalidad: 'delivery', direccion: 'Av. Busch', horario: '2026-12-26T19:00:00Z',
	faltas_comprador: 0, faltas_vendedor: 0, envios: [],
};
const devolucion: Fila = {
	tipo: 'devolucion', origen: 'pago_tardio', pago_id: 'p9', orden_id: null, titulo: 'Lámpara de pie', monto: 350,
	moneda: 'BOB', comprador_nombre: 'Diego Paz', creado_en: '2026-12-26T18:00:00Z',
};
const trabada: Fila = {
	...reclamo, tipo: 'sin_movimiento', orden_id: 'o2', titulo: 'Silla', motivo: null, texto: null, fotos: null, creado_en: null,
	agregados: [], version_texto: null, version_fotos: null, version_en: null, vendedor_vence_en: null,
	remata_vence_en: null, foto_entrega: null, entregada_en: null, libera_en: null, pagado_en: '2026-12-18T12:00:00Z',
};
const suspendido: Fila = {
	...trabada, tipo: 'vendedor_suspendido', orden_id: 'o3', titulo: 'Bici', foto_entrega: 'v/o3/e.jpg',
	entregada_en: '2026-12-20T12:00:00Z', libera_en: '2026-12-21T12:00:00Z',
};
const viaje: Fila = {
	horario: '2026-12-24T15:00:00Z', estado: 'no_salio', paga: 'comprador', costo: 20, falto: 'comprador',
	costo_en: '2026-12-24T14:10:00Z', aprobado_en: null, pedido_en: null, cerrado_en: '2026-12-24T15:00:00Z',
};
const qrAjeno: Fila = {
	qr_id: 'q1', vendedor_id: 'n', vendedor_nombre: 'Nadia Vargas', vendedor_usuario: 'nadia.deco', de_otra_persona: true,
	titular_nombre: 'Rosa Vargas', imagen_path: 'n/qr.jpg', contenido: 'QR-ROSA', vence_en: '2028-12-01',
	enviado_en: '2026-12-26T20:00:00Z', revision_vence_en: '2026-12-27T20:00:00Z', atrasado: false, rechazos_previos: 0,
	es_cambio: false, retenido: 611, cuenta_suspendida: false, puede_revisar: true,
};
const qrPropio: Fila = { ...qrAjeno, qr_id: 'q2', de_otra_persona: false, titular_nombre: null };

let casos: Fila[];
let qrs: Fila[];
let cobros: Fila[];
let qrVendedor: Fila[];
let avisar: () => void;
const respuestas = new Map<string, unknown>();
const rpc = vi.fn(async (funcion: string, args?: Record<string, unknown>) => {
	if (respuestas.has(funcion)) {
		const r = respuestas.get(funcion);
		return typeof r === 'function' ? await r(args) : { data: r, error: null };
	}
	if (funcion === 'casos_remata') return { data: { ok: true, casos }, error: null };
	if (funcion === 'numeros_remata') {
		return { data: { ok: true, qr_creados: 184, pagados: 151, pendientes: 9, vencidos: 24, retenido: 38420 }, error: null };
	}
	if (funcion === 'qr_por_comprobar') return { data: { ok: true, qrs }, error: null };
	if (funcion === 'buscar_cuentas_admin') return { data: [{ id: args?.p_busqueda, nombre: 'Sofía Méndez', usuario: 'sofi', estado: 'habilitada' }], error: null };
	if (funcion === 'abrir_foto_qr') return { data: { ok: true, path: `n/${args?.p_persona}-${args?.p_tipo}.jpg` }, error: null };
	return { data: { ok: true }, error: null };
});
const download = vi.fn(async () => ({ data: new Blob(['x']), error: null }));

function consulta(tabla: string) {
	const filtros: ((f: Fila) => boolean)[] = [];
	const c = {
		select: () => c,
		eq: (col: string, v: unknown) => (filtros.push((f) => f[col] === v), c),
		in: (col: string, v: unknown[]) => (filtros.push((f) => v.includes(f[col])), c),
		then: (ok: (r: unknown) => unknown) => Promise.resolve({
			data: (tabla === 'cobros' ? cobros : qrVendedor).filter((f) => filtros.every((x) => x(f))), error: null,
		}).then(ok),
	};
	return c;
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date(AHORA));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	let n = 0;
	URL.createObjectURL = vi.fn(() => `blob:${n++}`);
	URL.revokeObjectURL = vi.fn();
	HTMLDialogElement.prototype.showModal = function () { this.open = true; };
	HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
	casos = [reclamo]; qrs = []; cobros = []; qrVendedor = [];
	falso.leido = 'QR-ROSA';
	respuestas.clear();
	rpc.mockClear(); download.mockClear();
	const canal = { on: (_t: string, _f: unknown, fn: () => void) => ((avisar = fn), canal), subscribe: () => canal };
	falso.cliente = {
		rpc, from: consulta,
		storage: { from: () => ({ download }) },
		channel: () => canal, removeChannel: () => {}, realtime: { setAuth: async () => {} },
	};
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const llamadas = (funcion: string) => rpc.mock.calls.filter(([f]) => f === funcion);
const boton = (nombre: string | RegExp) => screen.getByRole('button', { name: nombre });
const tocar = (nombre: string | RegExp) => fireEvent.click(boton(nombre));
const releer = () => act(async () => { avisar(); });
async function abrir(nombre: RegExp) {
	render(<PanelPagos />);
	fireEvent.click(await screen.findByRole('button', { name: nombre }));
}
const escribir = (etiqueta: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value } });

it('muestra los números y la lista, con lo que vence antes primero', async () => {
	casos = [devolucion, reclamo];
	qrs = [qrAjeno];
	render(<PanelPagos />);
	await screen.findByText('Para resolver · 3');
	for (const t of ['184', '151', '9', '24', 'Bs 38.420']) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
	const filas = within(screen.getByRole('list', { name: /Para resolver/ })).getAllByRole('button').map((b) => b.textContent);
	expect(filas[0]).toContain('El QR es de otra persona');
	expect(filas[0]).toContain('Quedan 22 h');
	expect(filas[1]).toContain('Mesa ratona: llegó roto');
	expect(filas[2]).toContain('Devolver a Diego');
});

it('marca lo atrasado', async () => {
	casos = [{ ...reclamo, remata_vence_en: '2026-12-26T19:00:00Z' }];
	render(<PanelPagos />);
	expect((await screen.findByRole('button', { name: /Mesa ratona/ })).textContent).toContain('Atrasado 3 h');
});

it('dice cuando no queda nada', async () => {
	casos = [];
	render(<PanelPagos />);
	expect(await screen.findByText('No queda nada para resolver.')).toBeTruthy();
});

it('un reclamo muestra las dos partes, las fotos, lo agregado y los montos exactos', async () => {
	await abrir(/Mesa ratona/);
	for (const t of ['“Una pata se salió.”', '“Salió entera.”', 'Mandé otra foto.', 'Bs 420', 'Bs 390,60', 'Bs 29,40']) {
		expect(screen.getAllByText(t).length).toBeGreaterThan(0);
	}
	expect(screen.getByText(/Responder antes del lunes 28, 18:00/)).toBeTruthy();
	await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(4));
	expect(boton('Devolver Bs 420 a Martín')).toBeTruthy();
	expect(boton('Pagar Bs 390,60 a Valeria')).toBeTruthy();
});

it('sin explicación no decide; con explicación llama una sola vez y queda Resuelto con foco', async () => {
	await abrir(/Mesa ratona/);
	tocar('Devolver Bs 420 a Martín');
	tocar('Sí, devolver');
	expect(screen.getByRole('alert').textContent).toBe('Escribí una explicación antes de seguir.');
	escribir('Explicación para las dos personas', '   ');
	tocar('Sí, devolver');
	expect(llamadas('resolver_caso')).toHaveLength(0);

	let terminar = () => {};
	respuestas.set('resolver_caso', () => new Promise((ok) => { terminar = () => { casos = []; ok({ data: { ok: true }, error: null }); }; }));
	escribir('Explicación para las dos personas', ' Llegó rota. ');
	tocar('Sí, devolver');
	fireEvent.submit(screen.getByRole('dialog').querySelector('form')!);
	// Una relectura en medio no desmonta lo que se está mandando.
	await releer();
	expect(screen.getByRole('dialog')).toBeTruthy();
	await act(async () => terminar());
	const titulo = await screen.findByRole('heading', { name: 'Resuelto' });
	expect(document.activeElement).toBe(titulo);
	expect(llamadas('resolver_caso')).toEqual([['resolver_caso', { p_orden_id: 'o1', p_decision: 'devolver_comprador', p_explicacion: 'Llegó rota.' }]]);
	expect(screen.queryByText(/Les avisamos/)).toBeNull();
});

it('un corte de red no borra lo escrito', async () => {
	respuestas.set('resolver_caso', () => Promise.reject(new Error('sin red')));
	await abrir(/Mesa ratona/);
	tocar('Pagar Bs 390,60 a Valeria');
	escribir('Explicación para las dos personas', 'Todo en orden.');
	await act(async () => tocar('Sí, pagar'));
	expect(screen.getByRole('alert').textContent).toContain('Revisá tu conexión');
	expect(screen.getByLabelText('Explicación para las dos personas')).toHaveProperty('value', 'Todo en orden.');
});

it('muestra el error de la base', async () => {
	respuestas.set('resolver_caso', { ok: false, codigo: 'NO_AUTORIZADO', error: 'No podés resolver este caso.' });
	await abrir(/Mesa ratona/);
	tocar('Pagar Bs 390,60 a Valeria');
	escribir('Explicación para las dos personas', 'x');
	await act(async () => tocar('Sí, pagar'));
	expect(screen.getByRole('alert').textContent).toBe('No podés resolver este caso.');
});

it('una relectura no desmonta el formulario; si otro lo resolvió, lo explica', async () => {
	await abrir(/Mesa ratona/);
	tocar('Pagar Bs 390,60 a Valeria');
	escribir('Explicación para las dos personas', 'A medias');
	await releer();
	expect(screen.getByLabelText('Explicación para las dos personas')).toHaveProperty('value', 'A medias');
	casos = [];
	await releer();
	expect(screen.queryByRole('dialog')).toBeNull();
	const titulo = screen.getByRole('heading', { name: 'Este caso ya no está para resolver' });
	expect(document.activeElement).toBe(titulo);
});

it('una venta sin movimiento y un vendedor suspendido también se deciden', async () => {
	casos = [trabada, suspendido];
	await abrir(/Silla: sin entrega/);
	expect(screen.getByText(/no hay entrega registrada ni reclamo/)).toBeTruthy();
	expect(boton('Devolver Bs 420 a Martín')).toBeTruthy();
	tocar(/Bici: vendedor suspendido/);
	expect(screen.getByText(/está suspendida\. La plata sigue retenida/)).toBeTruthy();
	expect(boton('Pagar Bs 390,60 a Valeria')).toBeTruthy();
});

it('un «no llegó» sin texto ni fotos no muestra comillas vacías ni reprocha las fotos', async () => {
	casos = [{ ...reclamo, motivo: 'no_llego', texto: null, fotos: [], agregados: [], foto_entrega: null }];
	await abrir(/Mesa ratona: no llegó/);
	expect(screen.getByText(/Avisó que no le llegó/)).toBeTruthy();
	expect(screen.queryByText('No mandó fotos.')).toBeNull();
	expect(screen.queryByText('“”')).toBeNull();
});

it('sin respuesta en 24 horas lo explica y se decide', async () => {
	casos = [{ ...suspendido, tipo: 'sin_respuesta', foto_entrega: null }];
	await abrir(/Bici: sin respuesta/);
	expect(screen.getByText(/Martín no respondió si le llegó\. La plata sigue retenida/)).toBeTruthy();
	expect(screen.getByText(/Marcó la entrega/)).toBeTruthy();
	expect(boton(/^Devolver/)).toBeTruthy();
	expect(boton(/^Pagar/)).toBeTruthy();
});

it('los envíos fallidos dicen quién faltó en cada intento', async () => {
	casos = [{
		...trabada, tipo: 'envios_fallidos', faltas_comprador: 2, faltas_vendedor: 1,
		envios: [
			viaje,
			{ ...viaje, horario: '2026-12-25T15:00:00Z', estado: 'fallido', aprobado_en: 'x', pedido_en: 'x' },
			{ ...viaje, horario: '2026-12-26T15:00:00Z', falto: 'vendedor', costo: null },
		],
	}];
	await abrir(/Silla: no se pudo entregar/);
	expect(screen.getByText(/2 por Martín y 1 por Valeria/)).toBeTruthy();
	const filas = within(screen.getByRole('list', { name: 'Envíos' })).getAllByRole('listitem').map((l) => l.textContent);
	expect(filas[0]).toMatch(/no salió: Martín no aprobó el costo.*Lo paga Martín · Bs 20/);
	expect(filas[1]).toMatch(/Valeria avisó que Martín no estaba/);
	expect(filas[2]).toMatch(/no salió: Valeria no cargó el costo/);
});

it('un Yango pedido y sin cerrar se dice', async () => {
	casos = [{ ...trabada, envios: [{ ...viaje, estado: 'pedido', falto: null }] }];
	await abrir(/Silla: sin entrega/);
	expect(screen.getByText(/Valeria pidió el Yango y no dijo cómo terminó/)).toBeTruthy();
});

it('la devolución pide confirmación y no dice que se movió plata', async () => {
	casos = [devolucion];
	await abrir(/Devolver a Diego/);
	tocar('Ordenar la devolución');
	expect(llamadas('marcar_pago_devuelto')).toHaveLength(0);
	expect(screen.getByRole('dialog').textContent).toContain('no se mueve plata real');
	await act(async () => tocar('Sí, devolver'));
	expect(llamadas('marcar_pago_devuelto')).toEqual([['marcar_pago_devuelto', { p_pago_id: 'p9' }]]);
	expect(screen.getByRole('heading', { name: 'Resuelto' })).toBeTruthy();
});

it('un cobro sin QR que sirva se informa, sin prometer avisos; con QR vigente no aparece', async () => {
	casos = [];
	cobros = [
		{ orden_id: 'o5', vendedor_id: 's', neto: 232.5, estado: 'por_pagar', liberado_en: '2026-12-26T20:00:00Z' },
		{ orden_id: 'o6', vendedor_id: 'ok', neto: 10, estado: 'por_pagar', liberado_en: '2026-12-26T20:00:00Z' },
	];
	qrVendedor = [
		{ vendedor_id: 's', estado: 'aprobado', vence_en: '2026-12-26', rige_desde: '2025-01-01T00:00:00Z', aprobado_en: '2025-01-01T00:00:00Z', created_at: '2025-01-01T00:00:00Z' },
		{ vendedor_id: 'ok', estado: 'aprobado', vence_en: '2028-01-01', rige_desde: '2025-01-01T00:00:00Z', aprobado_en: '2025-01-01T00:00:00Z', created_at: '2025-01-01T00:00:00Z' },
	];
	await abrir(/El QR de Sofía está vencido/);
	expect(screen.getByText('Para resolver · 1')).toBeTruthy();
	expect(screen.getByText('Bs 232,50', { selector: 'dd' })).toBeTruthy();
	expect(screen.queryByRole('button', { name: /Pedirle/ })).toBeNull();
	expect(screen.queryByText(/avisamos/i)).toBeNull();
});

it('un vendedor suspendido con un QR que sirve también se ve: esa plata no sale sola', async () => {
	casos = [];
	cobros = [{ orden_id: 'o5', vendedor_id: 's', neto: 232.5, estado: 'por_pagar', liberado_en: '2026-12-26T20:00:00Z' }];
	qrVendedor = [{ vendedor_id: 's', estado: 'aprobado', vence_en: '2028-01-01', rige_desde: '2025-01-01T00:00:00Z', aprobado_en: '2025-01-01T00:00:00Z', created_at: '2025-01-01T00:00:00Z' }];
	respuestas.set('buscar_cuentas_admin', [{ id: 's', nombre: 'Sofía Méndez', usuario: 'sofi', estado: 'baneada' }]);
	await abrir(/La cuenta de Sofía está suspendida/);
	expect(screen.getByText(/El pago no sale mientras siga así/)).toBeTruthy();
});

it('el aviso de lo que falta se va al completarlo', async () => {
	await abrir(/Mesa ratona/);
	fireEvent.click(screen.getByRole('button', { name: /^Pagar Bs/ }));
	fireEvent.click(screen.getByRole('button', { name: 'Sí, pagar' }));
	expect(screen.getByText('Escribí una explicación antes de seguir.')).toBeTruthy();
	fireEvent.change(screen.getByLabelText('Explicación para las dos personas'), { target: { value: 'Llegó sana.' } });
	expect(screen.queryByText('Escribí una explicación antes de seguir.')).toBeNull();
});

const FOTOS = ['Nadia: carnet, frente', 'Nadia: carnet, dorso', 'Nadia: con carnet y papel',
	'Rosa: carnet, frente', 'Rosa: carnet, dorso', 'Rosa: con carnet y papel'];
const CONTROLES = [/aparece Rosa Vargas/, /Las caras coinciden/, /mayores de edad/, /@nadia\.deco/];
const marcar = () => CONTROLES.forEach((c) => fireEvent.click(screen.getByRole('checkbox', { name: c })));
const abrirFotos = async () => {
	for (const f of FOTOS) {
		await act(async () => tocar(new RegExp(`^${f}`)));
		tocar('Cerrar');
	}
};
const cargado = () => screen.findByText(/La imagen coincide/);

it('un QR ajeno no se aprueba sin las seis fotos; el carnet no queda después', async () => {
	casos = []; qrs = [qrAjeno];
	await abrir(/El QR es de otra persona/);
	await cargado();
	for (const c of screen.getAllByRole('checkbox')) expect(c).toHaveProperty('checked', false);
	expect(screen.getByText(/queda registrada con tu nombre/)).toBeTruthy();
	tocar('Aprobar el QR');
	expect(screen.getByRole('alert').textContent).toBe('Para aprobar, comprobá los cuatro puntos.');
	marcar();
	escribir('Número de carnet del titular', '1234567 SC');
	tocar('Aprobar el QR');
	expect(screen.getByRole('alert').textContent).toBe('Abrí las seis fotos antes de aprobar.');
	expect(llamadas('aprobar_qr_cobro')).toHaveLength(0);
	expect(llamadas('abrir_foto_qr')).toHaveLength(0);

	await abrirFotos();
	expect(llamadas('abrir_foto_qr')[0]).toEqual(['abrir_foto_qr', { p_qr_id: 'q1', p_persona: 'vendedor', p_tipo: 'frente' }]);
	expect(URL.revokeObjectURL).toHaveBeenCalledTimes(6);
	expect(screen.getAllByText('Ya la abriste')).toHaveLength(6);
	expect(screen.queryByRole('alert')).toBeNull();

	// Las fotos abiertas siguen marcadas al volver al caso.
	tocar(/El QR es de otra persona/);
	respuestas.set('aprobar_qr_cobro', () => { qrs = []; return { data: { ok: true, estado: 'aprobado', rige_desde: AHORA }, error: null }; });
	await act(async () => tocar('Aprobar el QR'));
	expect(llamadas('aprobar_qr_cobro')).toEqual([['aprobar_qr_cobro', {
		p_qr_id: 'q1', p_nombre_coincide: true, p_caras_coinciden: true, p_carnets_vigentes: true,
		p_papel_correcto: true, p_carnet_titular: '1234567 SC',
	}]]);
	expect(screen.getByRole('heading', { name: 'Resuelto' })).toBeTruthy();
	expect(screen.getByText(/Se van a borrar las fotos/)).toBeTruthy();
	expect(screen.queryByText(/Ya borramos/)).toBeNull();
	expect(document.body.innerHTML).not.toContain('1234567');
});

it('dice «Ya borramos las fotos» solo con fotos_borradas, y muestra el error de la base', async () => {
	casos = []; qrs = [qrAjeno];
	await abrir(/El QR es de otra persona/);
	await cargado();
	await abrirFotos();
	marcar();
	escribir('Número de carnet del titular', '1234567');
	respuestas.set('aprobar_qr_cobro', { ok: false, codigo: 'TITULAR_NO_DISPONIBLE', error: 'Ese titular no se puede usar.' });
	await act(async () => tocar('Aprobar el QR'));
	expect(screen.getByRole('alert').textContent).toBe('Ese titular no se puede usar.');
	expect(screen.getByLabelText('Número de carnet del titular')).toHaveProperty('value', '1234567');
	respuestas.set('aprobar_qr_cobro', { ok: true, fotos_borradas: true });
	await act(async () => tocar('Aprobar el QR'));
	expect(screen.getByText(/Ya borramos las fotos/)).toBeTruthy();
});

it('un QR propio se aprueba con el control del nombre', async () => {
	casos = []; qrs = [qrPropio];
	await abrir(/Comprobar el nombre del QR/);
	await cargado();
	expect(screen.getAllByRole('checkbox')).toHaveLength(1);
	expect(screen.queryByLabelText('Número de carnet del titular')).toBeNull();
	fireEvent.click(screen.getByRole('checkbox', { name: /aparece Nadia Vargas/ }));
	await act(async () => tocar('Aprobar el QR'));
	expect(llamadas('aprobar_qr_cobro')[0][1]).toMatchObject({ p_nombre_coincide: true, p_caras_coinciden: false, p_carnet_titular: null });
});

it.each([
	['QR-OTRO', /La imagen NO coincide/],
	[null, /No pudimos leer el QR de la imagen/],
])('si la imagen lee %s lo dice y no deja aprobar', async (leido, texto) => {
	falso.leido = leido;
	casos = []; qrs = [qrPropio];
	await abrir(/Comprobar el nombre del QR/);
	expect(await screen.findByText(texto)).toBeTruthy();
	expect(boton('Aprobar el QR')).toHaveProperty('disabled', true);
});

it('rechazar exige un motivo', async () => {
	casos = []; qrs = [qrAjeno];
	await abrir(/El QR es de otra persona/);
	tocar('Rechazar');
	tocar('Sí, rechazar');
	expect(llamadas('rechazar_qr_cobro')).toHaveLength(0);
	escribir('Motivo para Nadia', 'La foto está borrosa.');
	await act(async () => tocar('Sí, rechazar'));
	expect(llamadas('rechazar_qr_cobro')).toEqual([['rechazar_qr_cobro', { p_qr_id: 'q1', p_motivo: 'La foto está borrosa.' }]]);
	expect(screen.getByText(/Se van a borrar las fotos/)).toBeTruthy();
});

it('en el teléfono se puede volver a la lista y el foco vuelve a la fila', async () => {
	await abrir(/Mesa ratona/);
	tocar('Volver a la lista');
	expect(screen.queryByRole('button', { name: /Devolver Bs/ })).toBeNull();
	expect(document.activeElement).toBe(boton(/Mesa ratona/));
});

it('si la lectura falla deja lo que había y permite reintentar', async () => {
	await abrir(/Mesa ratona/);
	respuestas.set('casos_remata', () => Promise.reject(new Error('sin red')));
	await releer();
	expect(screen.getByRole('alert').textContent).toContain('No pudimos');
	expect(boton('Devolver Bs 420 a Martín')).toBeTruthy();
	respuestas.clear();
	await act(async () => tocar('Reintentar'));
	expect(screen.queryByRole('alert')).toBeNull();
});
