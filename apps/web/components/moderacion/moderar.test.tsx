import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Live } from '@/lib/lives/feed/types';
import { ModerarLive } from './moderar-live';
import { ModerarSubasta } from './moderar-subasta';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), refresh: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const PUB = {
  subasta_id: 's1', titulo: 'Consola', precio: 780, moneda: 'BOB', total_pujas: 6, estado: 'activa',
  puede_ocultar: true, puede_restaurar: false, puede_cancelar: true,
};
const tocar = (nombre: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole('button', { name: nombre })); });
const escribir = (valor: string) => fireEvent.change(screen.getByLabelText(/Motivo/), { target: { value: valor } });
const conPublicacion = (pub: object | null, respuesta: unknown = { ok: true }) => mocks.rpc.mockImplementation(async (fn: string) =>
  ({ data: fn === 'publicaciones_admin' ? (pub ? { ok: true, publicaciones: [pub] } : { ok: false, codigo: 'NO_AUTORIZADO' }) : respuesta, error: null }));

describe('Moderar como Remata en la subasta', () => {
  it('no aparece para quien no es del equipo ni si la consulta falla', async () => {
    conPublicacion(null);
    await act(async () => { render(<ModerarSubasta subastaId="s1" />); });
    expect(screen.queryByText('Moderar como Remata')).toBeNull();
    cleanup();
    mocks.rpc.mockRejectedValue(new Error('x'));
    await act(async () => { render(<ModerarSubasta subastaId="s1" />); });
    expect(screen.queryByText('Moderar como Remata')).toBeNull();
  });

  it('no aparece si la base no permite ninguna acción', async () => {
    conPublicacion({ ...PUB, puede_ocultar: false, puede_cancelar: false });
    await act(async () => { render(<ModerarSubasta subastaId="s1" />); });
    expect(screen.queryByText('Moderar como Remata')).toBeNull();
  });

  it('ofrece solo lo permitido, pide motivo y conserva lo escrito si falla', async () => {
    conPublicacion(PUB, { ok: false, codigo: 'CON_VENTA' });
    await act(async () => { render(<ModerarSubasta subastaId="s1" />); });
    expect(screen.getByText('Solo lo ve el equipo de Remata')).toBeTruthy();
    await tocar('Moderar como Remata');
    expect(screen.queryByRole('button', { name: /Restaurar/ })).toBeNull();
    await tocar(/Ocultar la subasta/);
    expect(screen.getByRole('dialog').textContent).toContain('Esta subasta ya tiene 6 pujas.');
    await tocar('Sí, ocultar');
    expect(screen.getByRole('alert').textContent).toContain('Escribí el motivo');
    escribir('Foto falsa');
    await tocar('Sí, ocultar');
    expect(screen.getByRole('alert').textContent).toContain('venta');
    expect((screen.getByLabelText(/Motivo/) as HTMLTextAreaElement).value).toBe('Foto falsa');
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it('en una acción grave «No, volver» va primero', async () => {
    conPublicacion(PUB);
    await act(async () => { render(<ModerarSubasta subastaId="s1" />); });
    await tocar('Moderar como Remata');
    await tocar(/Cancelar la subasta/);
    const botones = within(screen.getByRole('dialog')).getAllByRole('button').map((b) => b.textContent);
    expect(botones).toEqual(['No, volver', 'Cancelar la subasta']);
  });
});

const LIVE = {
  id: 'l1', vendedorNombre: 'Valeria Rojas', estado: 'en_vivo', productoMostradoId: 'p1', mensajesOcultos: [],
  productos: [
    { id: 'p1', titulo: 'Parlante', precio: 250, moneda: 'BOB', estado: 'disponible' },
    { id: 'p2', titulo: 'Mochila', precio: 180, moneda: 'BOB', estado: 'vendido' },
  ],
} as unknown as Live;
const MENSAJES = [{ id: 'm1', autorNombre: 'Pao', texto: 'Hola', creadoEn: '2026-12-31', esVendedor: false }];

describe('Moderar como Remata en el live', () => {
  const ver = async (puede: boolean) => {
    mocks.rpc.mockImplementation(async (fn: string) => ({ data: fn === 'puede_moderar_live' ? puede : { ok: true }, error: null }));
    const onCambio = vi.fn();
    await act(async () => { render(<ModerarLive live={LIVE} mensajes={MENSAJES} onCambio={onCambio} />); });
    return onCambio;
  };

  it('sin permiso no muestra nada', async () => {
    await ver(false);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('oculta el mensaje elegido y actualiza el live', async () => {
    const onCambio = await ver(true);
    await tocar(/Moderar como Remata/);
    await tocar(/Ocultar un mensaje/);
    escribir('Vende por fuera');
    await tocar('Ocultar mensaje');
    expect(screen.getByRole('alert').textContent).toContain('Elegí un mensaje');
    fireEvent.click(screen.getByRole('radio', { name: /Pao/ }));
    await tocar('Ocultar mensaje');
    expect(mocks.rpc).toHaveBeenLastCalledWith('ocultar_mensaje_live_admin', { p_mensaje_id: 'm1', p_motivo: 'Vende por fuera' });
    expect(onCambio).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('no ofrece sacar lo ya vendido', async () => {
    await ver(true);
    await tocar(/Moderar como Remata/);
    await tocar(/Sacar un producto/);
    expect(screen.getAllByRole('radio')).toHaveLength(1);
  });
});

describe('Silenciar a alguien en el live', () => {
  const persona = (cambio: object) => ({
    usuario_id: 'u1', nombre: 'Pao Ríos', foto: null, ultimo_texto: 'Escríbanme', ultimo_en: '2026-12-31T15:00:00Z', mensajes: 3, silencio: null, ...cambio,
  });
  const abrir = async (personas: () => unknown, respuesta: unknown = { ok: true }) => {
    mocks.rpc.mockImplementation(async (fn: string) => ({
      data: fn === 'puede_moderar_live' ? true : fn === 'personas_chat_admin' ? personas() : respuesta, error: null,
    }));
    await act(async () => { render(<ModerarLive live={LIVE} mensajes={MENSAJES} onCambio={vi.fn()} />); });
    await tocar(/Moderar como Remata/);
    await tocar(/Silenciar a alguien/);
  };

  it('ofrece la opción entre ocultar un mensaje y sacar un producto', async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    await act(async () => { render(<ModerarLive live={LIVE} mensajes={MENSAJES} onCambio={vi.fn()} />); });
    await tocar(/Moderar como Remata/);
    const textos = within(screen.getByRole('dialog')).getAllByRole('button').map((b) => b.textContent ?? '');
    const lugar = textos.findIndex((t) => t.startsWith('Silenciar a alguien'));
    expect(textos[lugar - 1]).toContain('Ocultar un mensaje');
    expect(textos[lugar + 1]).toContain('Sacar un producto');
  });

  it('no deja elegir a quien ya está silenciada por 7 días', async () => {
    const hasta = new Date(Date.now() + 6 * 24 * 60 * 60_000).toISOString();
    await abrir(() => ({ ok: true, personas: [persona({ silencio: { id: 's', alcance: 'todos', hasta } })] }));
    expect(screen.getByText(/^Silenciada hasta/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Pao/ })).toBeNull();
  });

  it('a quien está silenciada en este live se lo puede alargar', async () => {
    await abrir(() => ({ ok: true, personas: [persona({ silencio: { id: 's', alcance: 'live', hasta: null } })] }));
    await tocar(/Pao/);
    expect(screen.getByText('Silenciada en este live. Podés alargarlo.')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /Solo en este live/ })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /7 días/ }));
    escribir('Sigue igual');
    await tocar('Silenciar a Pao');
    expect(mocks.rpc).toHaveBeenCalledWith('silenciar_chat_admin', expect.objectContaining({ p_alcance: '7d' }));
  });

  it('avisa la lista vacía', async () => {
    await abrir(() => ({ ok: true, personas: [] }));
    expect(screen.getByText(/Todavía no escribió nadie/)).toBeTruthy();
  });

  it('si la lista falla deja reintentar', async () => {
    let veces = 0;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await abrir(() => (veces++ ? { ok: true, personas: [persona({})] } : { ok: false }));
    expect(screen.getByRole('alert').textContent).toBe('No pudimos cargar la lista.');
    await tocar('Reintentar');
    expect(screen.getByRole('button', { name: /Pao/ })).toBeTruthy();
  });

  it('pide motivo, no pierde nada al volver y silencia', async () => {
    await abrir(() => ({ ok: true, personas: [persona({})] }));
    await tocar(/Pao/);
    await tocar('Silenciar a Pao');
    expect(screen.getByRole('alert').textContent).toContain('Escribí el motivo');
    fireEvent.click(screen.getByRole('radio', { name: /24 horas/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /sus 3 mensajes/ }));
    escribir('Pide pagar por fuera');
    await tocar('No, volver');
    await tocar(/Pao/);
    expect((screen.getByLabelText(/Motivo/) as HTMLTextAreaElement).value).toBe('Pide pagar por fuera');
    await tocar('Silenciar a Pao');
    expect(mocks.rpc).toHaveBeenCalledWith('silenciar_chat_admin', {
      p_live_id: 'l1', p_usuario_id: 'u1', p_alcance: '24h', p_ocultar_mensajes: false, p_motivo: 'Pide pagar por fuera',
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sin mensajes no ofrece ocultarlos y muestra el error de la base', async () => {
    await abrir(() => ({ ok: true, personas: [persona({ mensajes: 0 })] }), { ok: false, codigo: 'ES_VENDEDORA' });
    await tocar(/Pao/);
    expect(screen.queryByRole('checkbox')).toBeNull();
    escribir('Algo');
    await tocar('Silenciar a Pao');
    expect(screen.getByRole('alert').textContent).toContain('su propio live');
  });
});
