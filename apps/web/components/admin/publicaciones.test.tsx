import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Publicaciones, type Publicacion } from './publicaciones';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({ rpc }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const pub = (n: number, extra: Partial<Publicacion> = {}): Publicacion => ({
  subasta_id: `s${n}`, titulo: `Cosa ${n}`, foto: null, vendedor_id: 'u1', vendedor_nombre: 'Rodri', vendedor_usuario: 'rodri',
  precio: 10, moneda: 'BOB', total_pujas: 0, estado: 'activa', motivo: null, es_propia: false, es_del_equipo: false,
  puede_ocultar: true, puede_restaurar: false, puede_cancelar: true, creada_en: `2026-12-${n}`,
  puede_corregir: false, corregida_en: null, ...extra,
});
const filtros = { q: '', estado: null, usuario: null };

it('muestra las acciones permitidas y explica cuando no hay', () => {
  render(<Publicaciones inicial={[pub(1), pub(2, { estado: 'vendida', puede_ocultar: false, puede_cancelar: false })]} filtros={filtros} />);
  expect(screen.getAllByRole('button', { name: /^Ocultar/ })).toHaveLength(1);
  expect(screen.getByText('Ya tiene una venta: no se cambia.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
});

it('carga más desde la última recibida', async () => {
  rpc.mockResolvedValue({ data: { ok: true, publicaciones: [pub(99)] }, error: null });
  render(<Publicaciones inicial={Array.from({ length: 50 }, (_, i) => pub(i + 1))} filtros={filtros} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cargar más' })); });
  expect(rpc).toHaveBeenCalledWith('publicaciones_admin', expect.objectContaining({ p_antes_de: '2026-12-50' }));
  expect(screen.getByText('Cosa 99')).toBeTruthy();
});

it('ofrece corregir solo donde se puede y marca las corregidas', () => {
  render(<Publicaciones inicial={[pub(1, { puede_corregir: true, corregida_en: '2026-01-02T18:00:00Z' }), pub(2)]} filtros={filtros} />);
  expect(screen.getAllByRole('button', { name: /^Corregir/ })).toHaveLength(1);
  expect(screen.getByText('Corregida el 2 de enero')).toBeTruthy();
});
