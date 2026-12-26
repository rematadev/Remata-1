import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { simularUrls } from './muestra';

const { cliente, preparar } = vi.hoisted(() => ({ cliente: vi.fn(), preparar: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: cliente }));
vi.mock('@/lib/cobros/imagen', () => ({ prepararFoto: preparar }));

import { MisCobros } from './mis-cobros';

type Fila = Record<string, unknown>;
type Base = Record<'cobros' | 'ordenes' | 'productos' | 'perfiles_publicos' | 'entregas' | 'reclamos' | 'reclamo_agregados' | 'resoluciones', Fila[]>;

let db: Base;
let espera: string | null;
let habilitada: boolean;
let sinRed: boolean;
const upload = vi.fn();
const accion = vi.fn();

function falso() {
	const canal = { on: () => canal, subscribe: () => canal };
	return {
		from: (tabla: keyof Base) => ({
			select: () => {
				let filas = [...db[tabla]];
				const q = {
					eq: (col: string, v: unknown) => { filas = filas.filter((f) => f[col] === v); return q; },
					in: (col: string, v: unknown[]) => { filas = filas.filter((f) => v.includes(f[col])); return q; },
					order: (col: string) => { filas.sort((a, b) => String(b[col]).localeCompare(String(a[col]))); return q; },
					limit: (n: number) => { filas = filas.slice(0, n); return q; },
					then: (ok: (r: unknown) => unknown) => Promise.resolve(sinRed ? { data: null, error: {} } : { data: filas, error: null }).then(ok),
				};
				return q;
			},
		}),
		rpc: async (funcion: string, args?: Fila) => {
			if (funcion === 'mi_cuenta_remata_habilitada') return { data: habilitada, error: null };
			if (funcion === 'mi_qr_cobro') return { data: { ok: true, vigente: null, nuevo: null, espera, esperando: 0, retenido: 0 }, error: null };
			return accion(funcion, args);
		},
		storage: { from: () => ({ upload, download: async () => ({ data: new Blob(['x']), error: null }) }) },
		channel: () => canal,
		removeChannel: () => {},
		realtime: { setAuth: async () => {} },
	};
}

function venta(id: string, cambios: { cobro?: Fila; orden?: Fila; titulo?: string; comprador?: string } = {}) {
	db.cobros.push({ orden_id: id, vendedor_id: 'u1', monto: 800, comision: 56, neto: 744, moneda: 'BOB', estado: 'retenido',
		pagado_en: null, devuelto_en: null, updated_at: '2026-12-26T10:00:00Z', ...cambios.cobro });
	db.ordenes.push({ id, subasta_id: `s-${id}`, producto_id: `p-${id}`, comprador_id: `c-${id}`, estado: 'pago_confirmado', ...cambios.orden });
	db.productos.push({ id: `p-${id}`, titulo: cambios.titulo ?? 'Guitarra criolla', fotos: [] });
	db.perfiles_publicos.push({ id: `c-${id}`, nombre_completo: cambios.comprador ?? 'Diego Molina' });
}
const reclamo = (id: string, cambios: Fila = {}) => db.reclamos.push({ orden_id: id, motivo: 'roto', texto: 'Una pata se salió.', fotos: [],
	estado: 'abierto', vendedor_vence_en: '2026-12-27T22:00:00Z', remata_vence_en: '2026-12-28T22:00:00Z',
	version_texto: null, version_fotos: [], version_en: null, ...cambios });

const pasar = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
async function ver() {
	const r = render(<MisCobros usuarioId="u1" />);
	await pasar();
	await pasar();
	return r;
}
const texto = () => document.body.textContent ?? '';
const tarjeta = (id: string) => document.getElementById(`orden-${id}`)!;
const grupo = (nombre: string) => screen.getByRole('region', { name: nombre });
const tocar = async (elemento: HTMLElement) => { fireEvent.click(elemento); await pasar(); await pasar(); };
const elegirFoto = async (etiqueta: string) => {
	fireEvent.change(screen.getByLabelText(`Galería: ${etiqueta}`), { target: { files: [new File(['a'], 'a.png', { type: 'image/png' })] } });
	await pasar();
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-26T16:00:00Z'));
	simularUrls();
	db = { cobros: [], ordenes: [], productos: [], perfiles_publicos: [], entregas: [], reclamos: [], reclamo_agregados: [], resoluciones: [] };
	espera = null;
	habilitada = true;
	sinRed = false;
	upload.mockReset().mockResolvedValue({ error: null });
	accion.mockReset().mockResolvedValue({ data: { ok: true, libera_en: '2026-12-27T16:00:00Z' }, error: null });
	preparar.mockReset().mockResolvedValue(new Blob(['jpg'], { type: 'image/jpeg' }));
	const c = falso();
	cliente.mockReturnValue(c);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	window.location.hash = '';
});

describe('/perfil/cobros', () => {
	it('suma en centavos lo seguro y deja aparte lo frenado', async () => {
		venta('a', { cobro: { monto: 0.2, comision: 0.1, neto: 0.1 } });
		venta('b', { cobro: { monto: 0.3, comision: 0.1, neto: 0.2, estado: 'por_pagar' } });
		venta('c', { cobro: { monto: 420, comision: 29.4, neto: 390.6, estado: 'frenado' } });
		reclamo('c');
		venta('d', { cobro: { neto: 99, estado: 'pagado', pagado_en: '2026-12-24T19:42:00Z' } });
		await ver();
		const total = grupo('Total por cobrar').textContent;
		expect(total).toContain('Vas a cobrarBs 0,30');
		expect(total).toContain('Aparte, Bs 390,60 frenados por un reclamo.');
		expect(total).not.toContain('390,90');
	});

	it('para entregar: asegura la plata, abre las cuentas y lleva a la orden', async () => {
		venta('a');
		await ver();
		const c = within(tarjeta('a'));
		expect(grupo('Para entregar')).toContainElement(tarjeta('a'));
		expect(tarjeta('a').textContent).toContain('Diego ya pagó. Entregá tranquilo, tu plata está asegurada.');
		expect(tarjeta('a').textContent).toContain('La compró Diego Molina');
		expect(tarjeta('a').textContent).toContain('Comisión de Remata (7 %)− Bs 56');
		expect(c.getByRole('button', { name: 'Registrar la entrega' })).toBeInTheDocument();
		expect(c.getByRole('link', { name: 'Ver la orden' })).toHaveAttribute('href', '/ordenes/s-a');
	});

	it('una venta de live sin coordinar no deja registrar la entrega', async () => {
		venta('a', { orden: { subasta_id: null, estado: 'coordinando' }, cobro: { monto: 50, comision: 5, neto: 45 } });
		await ver();
		expect(tarjeta('a').textContent).toContain('Falta acordar la entrega');
		expect(tarjeta('a').textContent).not.toContain('7 %');
		expect(within(tarjeta('a')).queryByRole('button', { name: 'Registrar la entrega' })).toBeNull();
		expect(within(tarjeta('a')).getByRole('link', { name: 'Coordinar la entrega' })).toHaveAttribute('href', '/ordenes/live/a');
	});

	it('entregado: dice la fecha máxima en hora de La Paz', async () => {
		venta('a', { orden: { estado: 'entregado' } });
		db.entregas.push({ orden_id: 'a', libera_en: '2026-12-27T14:00:00Z' });
		await ver();
		expect(grupo('Entregado, falta que se libere')).toContainElement(tarjeta('a'));
		expect(tarjeta('a').textContent).toContain('Se libera como máximo el domingo 27 de diciembre a las 10:00. Antes, si Diego confirma.');
	});

	it('reclamo: muestra lo que dijo el comprador, lo agregado y los plazos', async () => {
		venta('a', { cobro: { estado: 'frenado' }, comprador: 'Martín Suárez' });
		reclamo('a', { fotos: ['c-a/a/1.jpg'] });
		db.reclamo_agregados.push({ orden_id: 'a', texto: 'También está rayada.', fotos: [], created_at: '2026-12-26T12:00:00Z' });
		await ver();
		const t = tarjeta('a').textContent;
		expect(grupo('Con un reclamo')).toContainElement(tarjeta('a'));
		expect(t).toContain('Recibirías');
		expect(t).toContain('Pago frenado');
		expect(t).toContain('Martín dice que llegó roto.');
		expect(t).toContain('Una pata se salió.');
		expect(t).toContain('También está rayada.');
		expect(t).toContain('antes del domingo 27 de diciembre a las 18:00');
		expect(t).toContain('Remata decide antes del lunes 28 de diciembre a las 18:00.');
		expect(within(tarjeta('a')).getByRole('img', { name: 'Foto de Martín 1' })).toBeInTheDocument();
		expect(within(tarjeta('a')).getByRole('button', { name: 'Contar mi versión' })).toBeInTheDocument();
	});

	it('con el plazo vencido no ofrece responder; pasado el de Remata sigue en revisión', async () => {
		venta('a', { cobro: { estado: 'frenado' } });
		reclamo('a', { vendedor_vence_en: '2026-12-26T15:00:00Z' });
		venta('b', { cobro: { estado: 'frenado' } });
		reclamo('b', { vendedor_vence_en: '2026-12-24T15:00:00Z', remata_vence_en: '2026-12-25T15:00:00Z' });
		await ver();
		expect(tarjeta('a').textContent).toContain('Pasó tu plazo para contar tu versión. Remata decide antes del lunes 28');
		expect(tarjeta('b').textContent).toContain('El reclamo sigue en revisión.');
		expect(tarjeta('b').textContent).not.toContain('decide antes');
		expect(screen.queryByRole('button', { name: 'Contar mi versión' })).toBeNull();
	});

	it('muestra la versión ya enviada sin volver a pedirla', async () => {
		venta('a', { cobro: { estado: 'frenado' } });
		reclamo('a', { version_texto: 'Salió entera de casa.', version_en: '2026-12-26T12:00:00Z' });
		await ver();
		expect(tarjeta('a').textContent).toContain('Recibimos tu versión.');
		expect(tarjeta('a').textContent).toContain('Salió entera de casa.');
		expect(screen.queryByRole('button', { name: 'Contar mi versión' })).toBeNull();
	});

	it.each([
		['sin_qr', 'Cargá tu QR'], ['faltan_fotos', 'Faltan las fotos'], ['en_revision', 'Estamos revisando tu QR'],
		['rechazado', 'No pudimos aprobar tu QR'], ['por_regir', 'todavía no rige'], ['vencido', 'Tu QR venció'],
	])('liberado con espera %s: explica qué falta y lleva al QR', async (codigo, frase) => {
		espera = codigo;
		venta('a', { cobro: { estado: 'por_pagar' }, orden: { estado: 'completada' } });
		await ver();
		expect(tarjeta('a').textContent).toContain(frase);
		expect(tarjeta('a').textContent).toContain('Tu plata no se pierde.');
		expect(within(tarjeta('a')).getByRole('link', { name: 'Ver mi QR' })).toHaveAttribute('href', '/perfil/qr');
	});

	it('liberado: camino a su QR, o sin enlace con los pagos apagados', async () => {
		venta('a', { cobro: { estado: 'por_pagar' } });
		await ver();
		expect(tarjeta('a').textContent).toContain('Ya se liberó. Va camino a tu QR.');
		cleanup();
		espera = 'pagos_apagados';
		await ver();
		expect(tarjeta('a').textContent).toContain('Los pagos con QR están apagados');
		expect(within(tarjeta('a')).queryByRole('link', { name: 'Ver mi QR' })).toBeNull();
	});

	it('cobrados y devueltos, con fecha y explicación; solo las últimas 20', async () => {
		for (let i = 10; i < 32; i++) venta(`t${i}`, { cobro: { estado: 'pagado', pagado_en: '2026-12-24T19:42:00Z', updated_at: `2026-12-${i}` } });
		venta('z', { cobro: { estado: 'devuelto', updated_at: '2026-12-99' } });
		db.resoluciones.push({ orden_id: 'z', decision: 'devolver_comprador', explicacion: 'Llegó rota.' });
		await ver();
		expect(tarjeta('t31').textContent).toContain('Enviado a tu QR el jueves 24 de diciembre a las 15:42');
		expect(tarjeta('z').textContent).toContain('se le devuelve al comprador');
		expect(tarjeta('z').textContent).toContain('Llegó rota.');
		expect(tarjeta('t12')).toBeNull();
		expect(document.querySelectorAll('article')).toHaveLength(20);
	});

	it('vacío explica cómo se cobra', async () => {
		await ver();
		expect(texto()).toContain('Todavía no tenés cobros');
		expect(texto()).toContain('24 horas');
		expect(screen.queryByRole('region', { name: 'Total por cobrar' })).toBeNull();
	});

	it('con la cuenta suspendida no promete liberaciones', async () => {
		habilitada = false;
		await ver();
		expect(texto()).toContain('Tu cuenta está suspendida');
		expect(texto()).toContain('no se libera sola');
		expect(texto()).not.toContain('Todavía no tenés cobros');
	});

	it('si no puede leer, avisa y deja reintentar', async () => {
		sinRed = true;
		venta('a');
		await ver();
		expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar tus cobros');
		sinRed = false;
		await tocar(screen.getByRole('button', { name: 'Reintentar' }));
		expect(tarjeta('a')).not.toBeNull();
	});

	it('el enlace con #orden- enfoca ese cobro una sola vez', async () => {
		const desplazar = vi.fn();
		Element.prototype.scrollIntoView = desplazar;
		window.location.hash = '#orden-b';
		venta('a');
		venta('b');
		await ver();
		expect(document.activeElement).toBe(tarjeta('b'));
		(document.activeElement as HTMLElement).blur();
		await pasar(30_000);
		expect(desplazar).toHaveBeenCalledTimes(1);
		expect(document.activeElement).toBe(document.body);
		delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
	});
});

describe('registrar la entrega', () => {
	const abrir = async () => {
		await ver();
		const boton = within(tarjeta('a')).getByRole('button', { name: 'Registrar la entrega' });
		boton.focus();
		await tocar(boton);
		return boton;
	};
	const enviar = () => tocar(screen.getByRole('button', { name: 'Ya lo entregué' }));

	it('sin foto no llama a la base', async () => {
		venta('a');
		await abrir();
		await enviar();
		expect(screen.getByRole('alert').textContent).toContain('Falta la foto. Sin ella no podemos registrar la entrega.');
		expect(upload).not.toHaveBeenCalled();
		expect(accion).not.toHaveBeenCalled();
	});

	it('reintenta tras un corte sin volver a subir y avisa la fecha', async () => {
		venta('a');
		await abrir();
		await elegirFoto('Foto de la entrega');
		accion.mockRejectedValueOnce(new Error('red'));
		await enviar();
		expect(screen.getByRole('alert').textContent).toContain('Revisá tu conexión');
		expect(screen.getByRole('img', { name: 'Foto de la entrega' })).toBeInTheDocument();
		await enviar();
		expect(upload).toHaveBeenCalledTimes(1);
		expect(accion).toHaveBeenLastCalledWith('registrar_entrega', { p_orden_id: 'a', p_foto_path: upload.mock.calls[0][0] });
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(screen.getByRole('status', { name: 'Novedades' }).textContent)
			.toContain('Entrega registrada. Se libera como máximo el domingo 27 de diciembre a las 12:00.');
		// Con un reclamo ya no es cierto que se libera sola.
		db.cobros[0].estado = 'frenado';
		reclamo('a');
		await pasar(60_000);
		expect(screen.getByRole('status', { name: 'Novedades' }).textContent).toBe('');
	});

	it('con FOTO_INVALIDA vuelve a subir', async () => {
		venta('a');
		await abrir();
		await elegirFoto('Foto de la entrega');
		accion.mockResolvedValueOnce({ data: { ok: false, codigo: 'FOTO_INVALIDA', error: 'Revisá las fotos y volvé a subirlas.' }, error: null });
		await enviar();
		expect(screen.getByRole('alert').textContent).toBe('Revisá las fotos y volvé a subirlas.');
		await enviar();
		expect(upload).toHaveBeenCalledTimes(2);
	});

	it('no envía dos veces', async () => {
		venta('a');
		await abrir();
		await elegirFoto('Foto de la entrega');
		accion.mockReturnValue(new Promise(() => {}));
		const boton = screen.getByRole('button', { name: 'Ya lo entregué' });
		fireEvent.click(boton);
		fireEvent.click(boton);
		await pasar();
		expect(accion).toHaveBeenCalledTimes(1);
		expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
	});

	it('al cancelar devuelve el foco', async () => {
		venta('a');
		const boton = await abrir();
		await tocar(screen.getByRole('button', { name: 'Cancelar' }));
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.activeElement).toBe(boton);
	});

	it('si el caso cambia, el formulario sigue y explica por qué no se puede enviar', async () => {
		venta('a');
		await abrir();
		await elegirFoto('Foto de la entrega');
		db.cobros[0].estado = 'frenado';
		reclamo('a', { motivo: 'no_llego' });
		await pasar(30_000);
		const dialogo = within(screen.getByRole('dialog'));
		expect(dialogo.getByRole('img', { name: 'Foto de la entrega' })).toBeInTheDocument();
		expect(screen.getByRole('dialog').textContent).toContain('Hay un reclamo. Ya no podés registrar la entrega.');
		expect(dialogo.getByRole('button', { name: 'Ya lo entregué' })).toBeDisabled();
	});
});

describe('contar mi versión', () => {
	const abrir = async () => {
		venta('a', { cobro: { estado: 'frenado' } });
		reclamo('a');
		await ver();
		await tocar(screen.getByRole('button', { name: 'Contar mi versión' }));
	};
	const campo = () => screen.getByLabelText('Contanos qué pasó') as HTMLTextAreaElement;
	const enviar = () => tocar(screen.getByRole('button', { name: 'Enviar' }));

	it('pide texto y lo manda con hasta 5 fotos', async () => {
		await abrir();
		await enviar();
		expect(screen.getByRole('alert').textContent).toContain('Contanos qué pasó, aunque sea en una frase.');
		expect(accion).not.toHaveBeenCalled();
		expect(campo().maxLength).toBe(1000);
		fireEvent.change(campo(), { target: { value: 'Salió entera.' } });
		await elegirFoto('Tu foto');
		await enviar();
		expect(accion).toHaveBeenCalledWith('responder_reclamo', { p_orden_id: 'a', p_texto: 'Salió entera.', p_fotos: [upload.mock.calls[0][0]] });
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('lo escrito sobrevive a una relectura y a un error de la base', async () => {
		await abrir();
		fireEvent.change(campo(), { target: { value: 'Salió entera.' } });
		await pasar(30_000);
		sinRed = true;
		await pasar(30_000);
		accion.mockResolvedValueOnce({ data: { ok: false, codigo: 'PLAZO_VENCIDO', error: 'Pasó tu plazo para responder.' }, error: null });
		await enviar();
		expect(campo().value).toBe('Salió entera.');
		expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('Pasó tu plazo para responder.');
	});

	it('si vence el plazo con el formulario abierto, lo explica', async () => {
		await abrir();
		fireEvent.change(campo(), { target: { value: 'Salió entera.' } });
		vi.setSystemTime(new Date('2026-12-27T23:00:00Z'));
		await pasar(30_000);
		expect(campo().value).toBe('Salió entera.');
		expect(screen.getByRole('dialog').textContent).toContain('Pasó tu plazo para responder.');
		expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
	});
});

describe('volver a publicar lo devuelto', () => {
	const boton = () => screen.queryByRole('button', { name: 'Volver a publicar' });

	it('solo se ofrece en una venta devuelta', async () => {
		venta('a');
		venta('b', { cobro: { estado: 'pagado' } });
		await ver();
		expect(boton()).toBeNull();
	});

	it('pregunta si ya lo tiene y recién ahí crea la publicación', async () => {
		venta('a', { cobro: { estado: 'devuelto', republicado_id: null } });
		await ver();
		await tocar(boton()!);
		expect(accion).not.toHaveBeenCalled();
		expect(within(screen.getByRole('dialog')).getByText('Guitarra criolla')).toBeTruthy();
		accion.mockImplementationOnce(async () => {
			db.cobros[0].republicado_id = 'p2';
			return { data: { ok: true, producto_id: 'p2' }, error: null };
		});
		await tocar(screen.getByRole('button', { name: 'Sí, ya lo tengo' }));
		expect(accion).toHaveBeenCalledExactlyOnceWith('republicar_devuelto', { p_orden_id: 'a' });
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(screen.getByRole('status', { name: 'Novedades' }).textContent).toContain('Sin publicar');
		expect(boton()).toBeNull();
		expect(screen.getByRole('link', { name: 'Ver en mis publicaciones' }).getAttribute('href')).toBe('/mis-subastas');
	});

	it('si la base dice que no, lo explica y no lo da por hecho', async () => {
		venta('a', { cobro: { estado: 'devuelto', republicado_id: null } });
		await ver();
		await tocar(boton()!);
		accion.mockResolvedValueOnce({ data: { ok: false, codigo: 'PRODUCTO_NO_DISPONIBLE', error: 'Este producto ya no se puede publicar.' }, error: null });
		await tocar(screen.getByRole('button', { name: 'Sí, ya lo tengo' }));
		expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toBe('Este producto ya no se puede publicar.');
		await tocar(screen.getByRole('button', { name: 'Cancelar' }));
		expect(boton()).toBeTruthy();
	});
});
