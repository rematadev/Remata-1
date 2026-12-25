import { createClient } from '@supabase/supabase-js';
import { expect, it, vi } from 'vitest';
import type { SupabasePublicClient } from '@/lib/supabase/server';
import { crearFuenteModeracion } from './fuente';

const live = '11111111-1111-4111-8111-111111111111';
const reserva = '22222222-2222-4222-8222-222222222222';
const pago = {
  reserva_id: reserva, live_producto_id: live, titulo: 'Lámpara', foto: null, precio: 120, moneda: 'BOB',
  comprador_nombre: 'Andrea S.', vendido: false, pago_reportado_en: null, vence_en: '2026-12-25T12:00:00Z',
};
function fuente(...respuestas: unknown[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const r of respuestas) fetch.mockResolvedValueOnce(Response.json(r));
  const cliente = createClient('https://supabase.invalid', 'mock', {
    global: { fetch }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) as unknown as SupabasePublicClient;
  return { moderacion: crearFuenteModeracion(cliente, null), fetch };
}

it('valida la lista del RPC, conserva el orden y descarta datos ajenos al contrato', async () => {
  const vendido = { ...pago, reserva_id: live, vendido: true };
  const { moderacion, fetch } = fuente({ ok: true, pagos: [{ ...pago, comprador_telefono: 'privado' }, vendido] },
    { ok: true, pagos: [{ ...pago, precio: '120' }] });
  expect(await moderacion.listaPagos(live)).toEqual({ ok: true, pagos: [pago, vendido] });
  expect(fetch).toHaveBeenNthCalledWith(1, 'https://supabase.invalid/rest/v1/rpc/listar_pagos_moderacion_live',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ p_live_id: live }) }));
  expect(await moderacion.listaPagos(live)).toMatchObject({ ok: false, codigo: 'SIN_RESPUESTA' });
});

it('confirma por id, no expone la orden y distingue una reserva vencida de una respuesta perdida', async () => {
  const { moderacion, fetch } = fuente({ ok: true, orden_id: 'privado' }, { ok: false, codigo: 'RESERVA_VENCIDA', error: 'La reserva venció.' });
  fetch.mockRejectedValueOnce(Error('Se perdió la respuesta'));
  expect(await moderacion.confirmarPago(reserva)).toEqual({ ok: true });
  expect(fetch).toHaveBeenNthCalledWith(1, 'https://supabase.invalid/rest/v1/rpc/confirmar_pago_reserva',
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ p_reserva_id: reserva }) }));
  expect(await moderacion.confirmarPago(reserva)).toEqual({ ok: false, codigo: 'RESERVA_VENCIDA', error: 'La reserva venció.' });
  expect(await moderacion.confirmarPago(reserva)).toMatchObject({ ok: false, codigo: 'SIN_RESPUESTA' });
});
