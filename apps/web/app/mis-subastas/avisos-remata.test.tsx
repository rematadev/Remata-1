import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MOCK_SUBASTAS } from '@/lib/mocks/data';
import MisSubastasPage from './page';
import { resolverPausa } from './resolver-pausa';

const estado = vi.hoisted(() => ({
  rpcs: {} as Record<string, { data: unknown; error: object | null }>,
  subastas: [] as unknown[],
}));

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({ redirect: (url: string) => { throw Error(url); }, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/publicar/archivados', () => ({ getArchivados: async () => [] }));
vi.mock('@/lib/publicar/borradores', () => ({ getBorradores: async () => ({ tipo: 'ok', borradores: [] }) }));
vi.mock('@/components/lives/reservas-pendientes', () => ({ ReservasPendientes: async () => null }));
vi.mock('@/components/subastas/feed-realtime-refresher', () => ({ FeedRealtimeRefresher: () => null }));
vi.mock('@/components/subastas/subasta-card', () => ({ SubastaCard: ({ subasta }: { subasta: { id: string } }) => <p>card-{subasta.id}</p> }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: 'seller' } }) }));
vi.mock('@/lib/subastas/queries', () => ({ getSubastasPorVendedor: async () => estado.subastas }));
vi.mock('@/lib/subastas/queries-plazos', () => ({ getOrdenesDeSubastas: async () => new Map() }));
vi.mock('@/lib/subastas/queries-ordenes-live', () => ({ getOrdenesLive: async () => [] }));
vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: async () => ({ rpc: async (nombre: string) => estado.rpcs[nombre] ?? { data: [], error: null } }),
}));

const ID = '00000000-0000-4000-8000-000000002004';
const subasta = (cambios: object) => ({ ...MOCK_SUBASTAS[0], id: ID, producto: { ...MOCK_SUBASTAS[0].producto, titulo: 'Bicicleta' }, ...cambios });
const aviso = (accion: string) => ({
  id: 9, accion, objetivo_tipo: 'subasta', objetivo_id: ID, titulo: 'Bicicleta', detalle: null, live_id: null,
  motivo: 'El motivo de Remata.', creado_en: '2026-12-31T18:00:00Z', vigente: true,
});
const avisos = (accion: string) => ({ data: { ok: true, avisos: [aviso(accion)] }, error: null });
const situacion = (cuenta: string, accion: string) => ({
  data: { ok: true, cuenta: { estado: cuenta, accion, motivo: 'Mostró las facturas.', desde: '2026-12-31T18:00:00Z' }, equipo: null },
  error: null,
});
const abrir = async (tab = 'todas') => render(await MisSubastasPage({ searchParams: Promise.resolve({ tab }) }));

beforeEach(() => {
  estado.rpcs = { mi_situacion_remata: situacion('habilitada', '') };
  estado.subastas = [subasta({ estado: 'cancelada' })];
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

it('una oculta muestra el motivo, sin botones y fuera de la grilla', async () => {
  estado.rpcs.mis_avisos_remata = avisos('subasta_ocultada');
  await abrir();
  const tarjeta = screen.getByRole('article');
  expect(within(tarjeta).getByText('Remata ocultó tu subasta')).toBeTruthy();
  expect(within(tarjeta).getByText('El motivo de Remata.')).toBeTruthy();
  expect(within(tarjeta).queryByRole('button')).toBeNull();
  expect(screen.queryByText(`card-${ID}`)).toBeNull();
});

it('una cancelada avisa que no se puede volver a activar', async () => {
  estado.rpcs.mis_avisos_remata = avisos('subasta_cancelada');
  await abrir();
  expect(screen.getByText('No se puede volver a activar.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Reiniciar|Archivar/ })).toBeNull();
});

it('una frenada y restaurada ofrece reiniciar y archivar, una sola vez', async () => {
  estado.rpcs.mis_avisos_remata = avisos('subasta_restaurada');
  estado.rpcs.mis_pausas = { data: [{ id: ID, titulo: 'Bicicleta', precio_base: 100, moneda: 'BOB' }], error: null };
  await abrir();
  expect(screen.getAllByRole('article')).toHaveLength(1);
  expect(screen.getByText('Frenada')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reiniciar subasta' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Confirmar archivo' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Subastas pausadas' })).toBeNull();
});

it('una restaurada que volvió a correr se puede cerrar', async () => {
  estado.subastas = [subasta({ estado: 'activa' })];
  estado.rpcs.mis_avisos_remata = avisos('subasta_restaurada');
  await abrir();
  expect(screen.getByText(/El motivo de Remata/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Entendido' })).toBeTruthy();
  expect(screen.getByText(`card-${ID}`)).toBeTruthy();
});

it('avisa el tag que Remata quitó de un live, con su motivo', async () => {
  estado.rpcs.mis_avisos_remata = { data: { ok: true, avisos: [{ ...aviso('tag_quitado'), objetivo_tipo: 'live', titulo: 'Muebles', detalle: 'Bebé' }] }, error: null };
  await abrir();
  expect(screen.getByText('Remata quitó el tag “Bebé” de tu live “Muebles”.')).toBeTruthy();
  expect(screen.getByText(/El motivo de Remata/)).toBeTruthy();
});

it('avisa la reactivación con su motivo', async () => {
  estado.rpcs.mi_situacion_remata = situacion('habilitada', 'reactivar');
  await abrir();
  expect(screen.getByText('Tu cuenta está habilitada otra vez.')).toBeTruthy();
  expect(screen.getByText(/Mostró las facturas/)).toBeTruthy();
});

it('si fue por su apelación lo dice, con la respuesta', async () => {
  estado.rpcs.mi_situacion_remata = situacion('habilitada', 'reactivar');
  estado.rpcs.mi_apelacion = { data: {
    ok: true, decision_id: null, accion: null, motivo: null, puede_apelar: false,
    apelacion: { estado: 'habilitada', texto: 'x', fotos: [], creado_en: '2026-12-31T18:00:00Z', respuesta: 'x', respondida_en: null },
  }, error: null };
  await abrir();
  expect(screen.getByText('Aceptamos tu apelación. Tu cuenta está habilitada otra vez.')).toBeTruthy();
  expect(screen.getByText(/Respuesta de Remata: “Mostró las facturas/)).toBeTruthy();
});

it('si no se pueden leer los avisos, la página sigue y lo dice', async () => {
  estado.rpcs.mis_avisos_remata = { data: null, error: { message: 'x' } };
  estado.rpcs.mi_situacion_remata = { data: null, error: { message: 'x' } };
  await abrir();
  expect(screen.getByText(`card-${ID}`)).toBeTruthy();
  expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar los avisos de Remata');
});

it.each(['subasta_ocultada', 'subasta_cancelada'])('traduce el rechazo de la base sobre lo retirado (%s)', async (accion) => {
  estado.rpcs.mis_avisos_remata = avisos(accion);
  estado.rpcs.resolver_pausa = { data: null, error: null };
  const form = new FormData();
  form.set('id', ID);
  form.set('horas', '24');
  await expect(resolverPausa('archivar', form)).rejects.toThrow('/mis-subastas?pausa=retirada');
  cleanup();
  render(await MisSubastasPage({ searchParams: Promise.resolve({ pausa: 'retirada' }) }));
  expect(screen.getByRole('alert').textContent).toContain('no se puede reiniciar ni archivar');
});

it('una corrección muestra antes, después, fotos quitadas, motivo y «Entendido»', async () => {
  estado.rpcs.mis_avisos_remata = { data: { ok: true, avisos: [{
    ...aviso('publicacion_corregida'), objetivo_tipo: 'correccion',
    antes: { titulo: 'Bicicleta 29' }, despues: { titulo: 'Bicicleta 26' }, fotos_quitadas: 2,
  }] }, error: null };
  await abrir();
  expect(screen.getByText('Remata corrigió esta publicación')).toBeTruthy();
  expect(screen.getByText('Bicicleta 29')).toBeTruthy();
  expect(screen.getByText('Bicicleta 26')).toBeTruthy();
  expect(screen.getByText('2 fotos quitadas')).toBeTruthy();
  expect(screen.getByText('El motivo de Remata.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Entendido' })).toBeTruthy();
});
