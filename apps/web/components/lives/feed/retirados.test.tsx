import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Live } from '@/lib/lives/feed/types';
import { ListaChat } from './chat';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({ rpc }) }));
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const live = (ocultos: string[]) => ({ id: 'l1', mensajesOcultos: ocultos }) as unknown as Live;
const mensajes = [{ id: 'm1', autorNombre: 'Pao', texto: 'Escríbanme', creadoEn: '1', esVendedor: false }];

it('no pregunta si no se ocultó nada', async () => {
  await act(async () => { render(<ListaChat live={live([])} mensajes={mensajes} propios={[]} activo userId="u1" />); });
  expect(rpc).not.toHaveBeenCalled();
});

it('quien lo escribió ve el aviso con el motivo', async () => {
  rpc.mockResolvedValue({ data: { ok: true, avisos: [
    { accion: 'mensaje_ocultado', objetivo_tipo: 'mensaje', objetivo_id: 'm1', live_id: 'l1', motivo: 'Vende por fuera', vigente: true },
  ] }, error: null });
  await act(async () => { render(<ListaChat live={live(['m1'])} mensajes={mensajes} propios={['m1']} activo userId="u1" />); });
  expect(screen.getByText('Remata ocultó tu mensaje')).toBeTruthy();
  expect(screen.getByText(/Vende por fuera/)).toBeTruthy();
  expect(screen.queryByText('Escríbanme')).toBeNull();
});

it('los demás solo dejan de verlo', async () => {
  rpc.mockResolvedValue({ data: { ok: true, avisos: [] }, error: null });
  await act(async () => { render(<ListaChat live={live(['m1'])} mensajes={mensajes} propios={[]} activo userId="u2" />); });
  expect(screen.queryByText('Escríbanme')).toBeNull();
  expect(screen.queryByText(/ocultó/)).toBeNull();
});
