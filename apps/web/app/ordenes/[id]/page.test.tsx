import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const subasta = vi.hoisted(() => ({ estado: 'pausada', usuario: 'vend-1', calificada: false }));
vi.mock('next/navigation', () => ({ notFound: () => { throw Error('404'); }, redirect: () => { throw Error('302'); } }));
vi.mock('@/lib/auth/queries/get-current-user', () => ({ getCurrentUser: async () => ({ status: 'authenticated', user: { id: subasta.usuario } }) }));
vi.mock('@/lib/subastas/finalizar', () => ({ finalizarSubastaSiVencio: async () => {} }));
vi.mock('@/lib/subastas/queries', () => ({
  getSubastaById: async () => ({ estado: subasta.estado, ganadorId: 'comp-1', vendedor: { id: 'vend-1', nombreCompleto: 'Valeria Rojas' }, producto: { titulo: 'Lámpara', fotos: [] } }),
  getOrdenPorSubasta: async () => ({ id: 'ord-1', estado: 'coordinando' }),
  yaCalificoOrden: async () => subasta.calificada,
}));
const oculta = vi.hoisted(() => vi.fn(async (): Promise<unknown> => null));
vi.mock('@/lib/perfil-moderado', () => ({ leerCalificacionOculta: oculta }));
vi.mock('@/components/reputacion/calificar-form', () => ({ CalificarForm: () => <p>formulario de calificación</p> }));

vi.mock('@/components/envios/entrega-comprador', () => ({
  EntregaComprador: (p: { ordenId: string; subastaId: string; vendedor: string; calificar: React.ReactNode }) =>
    <div><p>compra {p.ordenId} de {p.subastaId}, vende {p.vendedor}</p>{p.calificar}</div>,
}));
vi.mock('@/components/envios/entrega-vendedor', () => ({
  EntregaVendedor: ({ ordenId, titulo }: { ordenId: string; titulo: string }) => <p>entrega de {ordenId}: {titulo}</p>,
}));

import OrdenPage from './page';

afterEach(() => { cleanup(); Object.assign(subasta, { usuario: 'vend-1', calificada: false }); });
const abrir = async () => render(await OrdenPage({ params: Promise.resolve({ id: 'sub-1' }) }));

describe('/ordenes/[id] sin orden de subasta', () => {
  it.each([['pausada', 'Subasta en pausa'], ['cancelada', 'Subasta cancelada']])('%s no se presenta como activa', async (valor, titulo) => {
    subasta.estado = valor;
    render(await OrdenPage({ params: Promise.resolve({ id: 'sub-1' }) }));
    expect(screen.getByRole('heading', { name: titulo })).toBeTruthy();
    expect(screen.queryByText('Subasta todavía activa')).toBeNull();
  });
});

describe('/ordenes/[id] de quien vende', () => {
  it('muestra la pantalla de entrega', async () => {
    subasta.estado = 'finalizada';
    render(await OrdenPage({ params: Promise.resolve({ id: 'sub-1' }) }));
    expect(screen.getByText('entrega de ord-1: Lámpara')).toBeTruthy();
  });
});

describe('/ordenes/[id] de quien compra', () => {
  it.each([
    ['comentario', 'Remata ocultó tu comentario', 'Tus estrellas siguen contando.'],
    ['toda', 'Remata ocultó tu calificación', 'Tus estrellas ya no cuentan en su promedio.'],
  ])('avisa la reseña oculta (%s)', async (alcance, titulo, estrellas) => {
    Object.assign(subasta, { estado: 'finalizada', usuario: 'comp-1', calificada: true });
    oculta.mockResolvedValueOnce({ orden_id: 'sub-1', alcance, puntaje: 1, motivo: 'Dirección ajena' });
    await abrir();
    expect(screen.getByText(titulo)).toBeTruthy();
    expect(screen.getByText('“Dirección ajena”')).toBeTruthy();
    expect(screen.getByText(estrellas)).toBeTruthy();
    expect(screen.queryByText('Ya calificaste esta compra.')).toBeNull();
  });

  it.each([[false, 'formulario de calificación'], [true, 'Ya calificaste esta compra.']])('muestra su entrega (calificada: %s)', async (calificada, texto) => {
    Object.assign(subasta, { estado: 'finalizada', usuario: 'comp-1', calificada });
    await abrir();
    expect(screen.getByText('compra ord-1 de sub-1, vende Valeria Rojas')).toBeTruthy();
    expect(screen.getByText(texto)).toBeTruthy();
    expect(screen.queryByText(/entrega de ord-1/)).toBeNull();
  });

  it('un tercero no accede', async () => {
    Object.assign(subasta, { estado: 'finalizada', usuario: 'otro' });
    await abrir();
    expect(screen.getByRole('heading', { name: 'Sin acceso' })).toBeTruthy();
  });
});
