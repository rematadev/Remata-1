import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { FichaCuenta, type Ficha } from './cuentas';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), refresh: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({ rpc: mocks.rpc }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const FICHA: Ficha = {
  cuenta: {
    id: 'u1', nombre: 'Rodrigo Soliz', usuario: 'rodri', celular: '+591 7•• ••• 42', verificada: true, ventas: 18,
    publicaciones_activas: 5, publicaciones_total: 31, estado: 'habilitada', motivo: null, motivo_por: null, motivo_en: null,
    es_propia: false, es_del_equipo: false, niveles: [], puede_revisar: true, puede_banear: false, puede_reactivar: false,
  },
  historial: [],
};
const ver = (c: Partial<Ficha['cuenta']> = {}) => render(<FichaCuenta ficha={{ ...FICHA, cuenta: { ...FICHA.cuenta, ...c } }} verPublicaciones />);

it('muestra solo los botones que permite la base', () => {
  ver();
  expect(screen.getByRole('button', { name: 'Poner en revisión' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Banear|Reactivar/ })).toBeNull();
});

it('cuenta baneada sin permiso: sin botones y lo explica', () => {
  ver({ estado: 'baneada', puede_revisar: false });
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByText(/Solo el Dueño puede reactivar/)).toBeTruthy();
});

it.each([[{ es_propia: true }, /Es tu cuenta/], [{ es_del_equipo: true }, /del equipo de Remata/]])(
  'propia o del equipo: sin botones, con explicación', (cambio, texto) => {
    ver({ ...cambio, puede_revisar: false });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(texto)).toBeTruthy();
  });

it('pone en revisión una sola vez aunque se toque dos', async () => {
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  ver();
  fireEvent.click(screen.getByRole('button', { name: 'Poner en revisión' }));
  const dialogo = screen.getByRole('dialog');
  fireEvent.change(within(dialogo).getByLabelText(/Motivo/), { target: { value: 'Avisos repetidos' } });
  const si = within(dialogo).getByRole('button', { name: 'Sí, poner en revisión' });
  await act(async () => { fireEvent.click(si); fireEvent.click(si); });
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.refresh).toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('sin las claves de silencio no muestra nada de eso', () => {
  ver();
  expect(screen.queryByText(/Silenciada|Silencios anteriores/)).toBeNull();
});

it('muestra el silencio y deja levantarlo sin motivo', async () => {
  mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  ver({
    silencios_30d: 3,
    silencio: { id: 's1', alcance: 'live', live_titulo: 'Ropa', desde: '2026-12-31T15:00:00Z', hasta: null, motivo: 'Insultos', por: 'Lucía Arnez' },
  });
  expect(screen.getByText('Solo en el live “Ropa”')).toBeTruthy();
  expect(screen.getByText('“Insultos” · Lucía Arnez')).toBeTruthy();
  expect(screen.getByText('2 en los últimos 30 días')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Dejar que escriba' }));
  await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, dejar que escriba' })); });
  expect(mocks.rpc).toHaveBeenCalledWith('levantar_silencio_admin', { p_silencio_id: 's1', p_motivo: '' });
  expect(mocks.refresh).toHaveBeenCalled();
});
