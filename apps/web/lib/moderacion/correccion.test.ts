import { afterEach, expect, it, vi } from 'vitest';
import { cuandoCorregida, leerCorreccion } from './correccion';

const estado = vi.hoisted(() => ({ fecha: null as string | null, mensaje: '' }));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => {
    const consulta = { select: () => consulta, eq: () => consulta, is: () => consulta, maybeSingle: async () => ({ data: { mensaje: estado.mensaje } }) };
    return { rpc: async () => ({ data: estado.fecha, error: null }), from: () => consulta };
  },
}));
afterEach(() => { estado.fecha = null; estado.mensaje = ''; });

it('dice hoy con hora o la fecha, en hora de Bolivia', () => {
  const ahora = new Date('2027-01-02T22:00:00Z');
  expect(cuandoCorregida('2027-01-02T18:20:00Z', ahora)).toBe('hoy a las 14:20');
  expect(cuandoCorregida('2027-01-02T02:00:00Z', ahora)).toBe('el 1 de enero');
});

it('sin corrección no muestra nada, y el aviso solo a quien lo tiene sin leer', async () => {
  expect(await leerCorreccion('s1', 'u1')).toEqual({ corregida: null, aviso: null });
  estado.fecha = '2026-01-02T18:00:00Z';
  estado.mensaje = 'Remata corrigió el título de "Bici". Tu puja sigue en pie.';
  expect(await leerCorreccion('s1', 'u1')).toEqual({ corregida: 'el 2 de enero', aviso: estado.mensaje });
  expect((await leerCorreccion('s1', null)).aviso).toBeNull();
});
