import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Historial } from './historial';
import { rangoLaPaz } from '@/lib/admin/textos';

vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => null }));
afterEach(cleanup);

it('los días son de La Paz y «hasta» incluye el día', () => {
  expect(rangoLaPaz('2026-12-28', '2026-12-31'))
    .toEqual({ p_desde: '2026-12-28T04:00:00.000Z', p_hasta: '2027-01-01T04:00:00.000Z' });
  expect(rangoLaPaz('', 'x')).toEqual({ p_desde: null, p_hasta: null });
});

it('muestra nombres y palabras, sin ids', () => {
  render(<Historial args={{}} filtrado={false} inicial={[{
    id: 1, actor_id: 'a-1', objetivo_id: 'o-1', objetivo_tipo: 'live', accion: 'live_cortado', motivo: 'Prohibido',
    creado_en: '2026-12-31T20:00:00Z', actor_nombre: 'Carlos Vaca', sobre: 'Liquidación',
  }]} />);
  expect(screen.getByText('Cortó un live')).toBeTruthy();
  expect(screen.getByText('Live: Liquidación')).toBeTruthy();
  expect(document.body.textContent).not.toMatch(/a-1|o-1|live_cortado/);
});

it('sin resultados ofrece quitar filtros', () => {
  render(<Historial args={{}} filtrado inicial={[]} />);
  expect(screen.getByText('No hay acciones con ese filtro')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Quitar filtros' }).getAttribute('href')).toBe('/admin/historial');
});
