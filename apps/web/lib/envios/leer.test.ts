import { afterEach, describe, expect, it, vi } from 'vitest';
import { crearSupabaseFalso } from '@/lib/subastas/supabase-falso.test-helper';
import { leerPuntos } from './leer';

afterEach(() => vi.restoreAllMocks());

const fila = (vendedor_id: string, dia: number, desde: number) => ({ id: `${vendedor_id}-${dia}-${desde}`, vendedor_id, dia, desde, hasta: desde + 2, lugar: 'Plaza' });

describe('leerPuntos', () => {
  it('agrupa por vendedor, ordenados por día y hora', async () => {
    const cliente = crearSupabaseFalso({ puntos_entrega: [fila('a', 6, 10), fila('a', 1, 18), fila('a', 1, 9), fila('b', 2, 9)] });
    const puntos = await leerPuntos(cliente, ['a', 'c', 'a']);
    expect(puntos?.get('a')?.map((p) => [p.dia, p.desde])).toEqual([[1, 9], [1, 18], [6, 10]]);
    expect(puntos?.has('b')).toBe(false);
  });

  it('si falla la lectura devuelve null', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await leerPuntos(crearSupabaseFalso({}, undefined, ['puntos_entrega']), ['a'])).toBeNull();
    expect(await leerPuntos({ from: () => { throw new Error('red'); } }, ['a'])).toBeNull();
  });
});
