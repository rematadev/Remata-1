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
