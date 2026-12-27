import { afterEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock('@/lib/supabase/server', () => ({
  createServerSupabaseClient: createClientMock,
}));

import { getOrdenDetalle, getSubastaById, getSubastasActivas, getTiendaPorSlug } from './queries';
import { getPujasBySubasta } from './queries-pujas';
import { MOCK_SUBASTAS } from '@/lib/mocks/data';

type Fila = Record<string, unknown>;
type Filtro = { col: string; valores: unknown[] };
type Consulta = { tabla: string; columnas: string | null; filtros: Filtro[] };
type Respuesta = { data: unknown; error: null };

/**
 * Cliente falso: registra tabla, columnas pedidas y filtros (eq/in).
 * Await directo devuelve todas las filas que cumplen; single/maybeSingle la primera.
 */
function crearClienteFalso(tablas: Record<string, Fila[]>) {
  const consultas: Consulta[] = [];
  const from = vi.fn((tabla: string) => {
    const consulta: Consulta = { tabla, columnas: null, filtros: [] };
    consultas.push(consulta);
    const filas = () =>
      (tablas[tabla] ?? []).filter((f) => consulta.filtros.every(({ col, valores }) => valores.includes(f[col])));
    const uno = (): Promise<Respuesta> => Promise.resolve({ data: filas()[0] ?? null, error: null });
    const builder = {
      select: (columnas?: string) => {
        consulta.columnas = columnas ?? '*';
        return builder;
      },
      eq: (col: string, val: unknown) => {
        consulta.filtros.push({ col, valores: [val] });
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        consulta.filtros.push({ col, valores: vals });
        return builder;
      },
      order: () => builder,
      limit: () => builder,
      gt: () => builder,
      single: uno,
      maybeSingle: uno,
      then: (resolve: (r: Respuesta) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve({ data: filas(), error: null }).then(resolve, reject),
    };
    return builder;
  });
  return { cliente: { from }, consultas };
}

const perfiles: Fila[] = [
  { id: 'vend-1', nombre_completo: 'Carlos', es_vendedor: true, telefono: '+59171234567', ciudad: 'La Paz', zona: 'Sopocachi' },
  { id: 'comp-1', nombre_completo: 'María', es_vendedor: false, telefono: null, ciudad: null, zona: null },
];

const subasta: Fila = {
  id: 'sub-1', producto_id: 'prod-1', vendedor_id: 'vend-1', estado: 'activa', precio_actual: 100,
  incremento_minimo: 5, moneda: 'BOB', total_pujas: 1, inicia_en: '', finaliza_en: '2026-12-06T00:00:00Z',
  ganador_id: 'comp-1', precio_reserva: null, finalizada_real_en: null,
};

const tablas: Record<string, Fila[]> = {
  subastas: [subasta],
  productos: [{ id: 'prod-1', titulo: 'Sofá', descripcion: 'd', condicion: 'buen_estado', fotos: [], categoria_id: 'hogar', precio_base: 100 }],
  perfiles_publicos: perfiles,
  tiendas: [{ usuario_id: 'vend-1', slug: 'carlos', created_at: '2026-01-01T00:00:00Z' }],
  pujas: [{ id: 'puja-1', subasta_id: 'sub-1', comprador_id: 'comp-1', monto: 100, created_at: '' }],
  ordenes: [{
    id: 'ord-1', subasta_id: 'sub-1', producto_id: 'prod-1', vendedor_id: 'vend-1', comprador_id: 'comp-1',
    monto: 100, comision: 7, moneda: 'BOB', estado: 'coordinando', created_at: '', updated_at: '',
  }],
};

/**
 * Las lecturas de otros usuarios van a perfiles_publicos, con columnas explícitas.
 * Solo la tienda pública pide telefono (la vista lo deja en null si el vendedor no eligió mostrarlo).
 */
function esperarSoloPerfilesPublicos(consultas: Consulta[], { conTelefono = false } = {}) {
  expect(consultas.some((c) => c.tabla === 'perfiles_publicos')).toBe(true);
  expect(consultas.filter((c) => c.tabla === 'usuarios')).toEqual([]);
  for (const c of consultas.filter((x) => x.tabla === 'perfiles_publicos')) {
    expect(c.columnas).not.toBe('*');
    expect(c.columnas).not.toContain('email');
    if (!conTelefono) {
      expect(c.columnas).not.toContain('telefono');
    }
  }
}

afterEach(() => {
  createClientMock.mockReset();
});

describe('lecturas de perfiles de otros usuarios', () => {
  it('el feed hidrata vendedores desde perfiles_publicos', async () => {
    const { cliente, consultas } = crearClienteFalso(tablas);
    createClientMock.mockResolvedValue(cliente);

    const feed = await getSubastasActivas();

    esperarSoloPerfilesPublicos(consultas);
    expect(consultas.find((c) => c.tabla === 'perfiles_publicos')?.filtros).toEqual([{ col: 'id', valores: ['vend-1'] }]);
    expect(feed.map((s) => s.vendedor)).toEqual([{ id: 'vend-1', nombreCompleto: 'Carlos', tiendaSlug: 'carlos' }]);
  });

  it('el historial de pujas lee nombres de postores desde perfiles_publicos', async () => {
    const { cliente, consultas } = crearClienteFalso(tablas);
    createClientMock.mockResolvedValue(cliente);

    const pujas = await getPujasBySubasta('sub-1');

    esperarSoloPerfilesPublicos(consultas);
    expect(pujas.map((p) => p.compradorNombre)).toEqual(['María']);
  });

  it('el detalle de subasta lee el vendedor desde perfiles_publicos', async () => {
    const { cliente, consultas } = crearClienteFalso(tablas);
    createClientMock.mockResolvedValue(cliente);

    const detalle = await getSubastaById('sub-1');

    esperarSoloPerfilesPublicos(consultas);
    expect(detalle?.vendedor).toEqual({ id: 'vend-1', nombreCompleto: 'Carlos', tiendaSlug: 'carlos' });
  });

  it('la tienda pública lee el vendedor desde perfiles_publicos', async () => {
    const { cliente, consultas } = crearClienteFalso(tablas);
    createClientMock.mockResolvedValue(cliente);

    const tienda = await getTiendaPorSlug('carlos');

    esperarSoloPerfilesPublicos(consultas, { conTelefono: true });
    expect(consultas.find((c) => c.tabla === 'perfiles_publicos')?.columnas).toBe(
      'id, nombre_completo, telefono, ciudad, zona',
    );
    expect(tienda?.vendedor).toEqual({
      id: 'vend-1',
      nombreCompleto: 'Carlos',
      telefono: '+59171234567',
      ciudad: 'La Paz',
      zona: 'Sopocachi',
    });
  });

  it('la tienda pública deja telefono, ciudad y zona en null cuando la vista no los trae', async () => {
    const { cliente } = crearClienteFalso({
      ...tablas,
      tiendas: [{ usuario_id: 'comp-1', slug: 'maria', created_at: '2026-01-01T00:00:00Z' }],
    });
    createClientMock.mockResolvedValue(cliente);

    const tienda = await getTiendaPorSlug('maria');

    expect(tienda?.vendedor).toEqual({ id: 'comp-1', nombreCompleto: 'María', telefono: null, ciudad: null, zona: null });
  });

  it('en mock mode la tienda no muestra telefono', async () => {
    createClientMock.mockResolvedValue(null);

    const tienda = await getTiendaPorSlug('carlos-tech');

    expect(tienda?.vendedor.telefono).toBeNull();
  });

  it('el detalle de orden lee vendedor y comprador desde perfiles_publicos', async () => {
    const { cliente, consultas } = crearClienteFalso(tablas);
    createClientMock.mockResolvedValue(cliente);

    const detalle = await getOrdenDetalle('sub-1', 'comp-1');

    esperarSoloPerfilesPublicos(consultas);
    expect(detalle?.vendedor).toEqual({ id: 'vend-1', nombreCompleto: 'Carlos', tiendaSlug: 'carlos' });
    expect(detalle?.comprador).toEqual({ id: 'comp-1', nombreCompleto: 'María' });
  });

  it('un vendedor sin tienda queda con tiendaSlug null en feed, detalle y orden', async () => {
    const { cliente } = crearClienteFalso({ ...tablas, tiendas: [] });
    createClientMock.mockResolvedValue(cliente);

    const feed = await getSubastasActivas();
    const detalle = await getSubastaById('sub-1');
    const orden = await getOrdenDetalle('sub-1', 'comp-1');

    const sinTienda = { id: 'vend-1', nombreCompleto: 'Carlos', tiendaSlug: null };
    expect(feed.map((s) => s.vendedor)).toEqual([sinTienda]);
    expect(detalle?.vendedor).toEqual(sinTienda);
    expect(orden?.vendedor).toEqual(sinTienda);
  });

  it('en mock mode el feed no consulta la base', async () => {
    createClientMock.mockResolvedValue(null);

    const feed = await getSubastasActivas();

    expect(feed.length).toBe(MOCK_SUBASTAS.filter((s) => s.estado === 'activa' || s.estado === 'pausada').length);
  });
});

describe('envío gratis en las lecturas', () => {
  const conRpc = (rpc: () => Promise<unknown>, filas = tablas) => {
    const { cliente } = crearClienteFalso(filas);
    createClientMock.mockResolvedValue({ ...cliente, rpc: vi.fn(rpc) });
  };

  it('marca el feed y el detalle del vendedor que lo ofrece', async () => {
    conRpc(async () => ({ data: ['vend-1'], error: null }));

    expect((await getSubastasActivas())[0]?.envioGratis).toBe(true);
    expect((await getSubastaById('sub-1'))?.envioGratis).toBe(true);
  });

  it('no consulta por una subasta finalizada', async () => {
    const rpc = vi.fn(async () => ({ data: ['vend-1'], error: null }));
    conRpc(rpc, { ...tablas, subastas: [{ ...subasta, estado: 'finalizada' }] });

    expect((await getSubastaById('sub-1'))?.envioGratis).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('si la lectura falla, el feed y el detalle abren igual', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    conRpc(async () => { throw new Error('red'); });

    expect((await getSubastasActivas()).map((s) => [s.id, s.envioGratis])).toEqual([['sub-1', false]]);
    expect((await getSubastaById('sub-1'))?.envioGratis).toBe(false);
    vi.restoreAllMocks();
  });
});
