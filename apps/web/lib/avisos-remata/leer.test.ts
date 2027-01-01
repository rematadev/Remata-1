import { describe, expect, it, vi } from 'vitest';
import { leerAvisos, leerSituacion } from './leer';

const con = (data: unknown, error: unknown = null) => ({ rpc: vi.fn(async () => ({ data, error })) });
const cuenta = { estado: 'en_revision', accion: 'en_revision', motivo: 'Avisos repetidos.', desde: '2026-12-31T18:00:00Z' };
const aviso = {
  id: 7, accion: 'producto_sacado', objetivo_tipo: 'live_producto', objetivo_id: 'lp1', titulo: 'Mi live',
  detalle: 'Perfume', live_id: 'l1', motivo: 'Perfume abierto.', creado_en: '2026-12-31T18:00:00Z', vigente: true,
};

describe('lectura de avisos de Remata', () => {
  it('lee la situación y los avisos', async () => {
    const db = con({ ok: true, cuenta, equipo: null });
    expect(await leerSituacion(db)).toEqual({ cuenta, equipo: null });
    expect(db.rpc).toHaveBeenCalledWith('mi_situacion_remata', {});
    expect(await leerAvisos(con({ ok: true, avisos: [aviso] }))).toEqual([aviso]);
  });

  it.each([
    ['la base falla', con(null, { message: 'x' })],
    ['la base rechaza', con({ ok: false, codigo: 'NO_AUTORIZADO' })],
    ['llega otra forma', con([])],
    ['la red se cae', { rpc: async () => { throw new TypeError('fetch failed'); } }],
  ])('devuelve null si %s', async (_caso, db) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await leerSituacion(db)).toBeNull();
    expect(await leerAvisos(db)).toBeNull();
  });
});
