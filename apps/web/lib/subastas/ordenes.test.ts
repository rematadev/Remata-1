import { describe, expect, it } from 'vitest';
import type { Database } from '@/lib/supabase/types';
import { calcularComision, crearOrdenResumenMock, mapearOrdenDetalle, mapearOrdenResumen } from './ordenes';
import { getMockOrdenDetalle, MOCK_COMPRADOR_ID } from '@/lib/mocks/data';

type Tables = Database['public']['Tables'];

const orden: Tables['ordenes']['Row'] = {
  id: 'ord-1',
  subasta_id: 'sub-1',
  live_reserva_id: null,
  producto_id: 'prod-1',
  vendedor_id: 'vend-1',
  comprador_id: 'comp-1',
  monto: 2100,
  comision: 147,
  moneda: 'BOB',
  estado: 'pago_pendiente',
  created_at: '2026-12-05T10:00:00Z',
  updated_at: '2026-12-05T10:05:00Z',
};

const subasta: Tables['subastas']['Row'] = {
  id: 'sub-1',
  producto_id: 'prod-1',
  vendedor_id: 'vend-1',
  estado: 'finalizada',
  precio_actual: 9999,
  precio_reserva: null,
  incremento_minimo: 10,
  moneda: 'USD',
  total_pujas: 3,
  ganador_id: 'comp-1',
  inicia_en: '2026-12-01T10:00:00Z',
  finaliza_en: '2026-12-05T09:00:00Z',
  finalizada_real_en: '2026-12-05T09:01:00Z',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-05T09:01:00Z',
};

const producto: Tables['productos']['Row'] = {
  id: 'prod-1',
  tienda_id: 'tienda-1',
  vendedor_id: 'vend-1',
  categoria_id: 'electronica',
  subcategoria_id: 'electronica-consolas',
  titulo: 'Switch OLED',
  descripcion: 'Con 3 juegos',
  condicion: 'como_nuevo',
  estado: 'reservado',
  precio_base: 1600,
  moneda: 'BOB',
  fotos: ['https://example.com/a.jpg', 42],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const usuario = (id: string, nombre: string): Tables['usuarios']['Row'] => ({
  id,
  telefono: null,
  nombre_completo: nombre,
  nombre_usuario: null,
  debe_cambiar_contrasena: false,
  nombre: null,
  apellido: null,
  email: null,
  ciudad: null,
  zona: null,
  mostrar_telefono: false,
  foto_perfil: null,
  es_vendedor: false,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

describe('calcularComision', () => {
  it('cobra 7% redondeado a centavos', () => {
    expect(calcularComision(2100)).toBe(147);
    expect(calcularComision(750)).toBe(52.5);
    expect(calcularComision(123.45)).toBe(8.64);
  });

  it('cobra como mínimo Bs 5', () => {
    expect(calcularComision(50)).toBe(5);
    expect(calcularComision(71.43)).toBe(5);
    expect(calcularComision(72)).toBe(5.04);
  });
});

describe('mapearOrdenDetalle', () => {
  it('usa estado, monto, comisión y moneda de la orden guardada', () => {
    const detalle = mapearOrdenDetalle({
      orden,
      subasta,
      producto,
      vendedor: usuario('vend-1', 'Carlos'),
      comprador: usuario('comp-1', 'María'),
      tienda: { id: 'tienda-1', usuario_id: 'vend-1', slug: 'carlos', created_at: '', updated_at: '' },
    });

    expect(detalle).toEqual({
      subastaId: 'sub-1',
      estado: 'pago_pendiente',
      precioFinal: 2100,
      comision: 147,
      moneda: 'BOB',
      finalizadaEn: '2026-12-05T09:01:00Z',
      producto: {
        id: 'prod-1',
        titulo: 'Switch OLED',
        descripcion: 'Con 3 juegos',
        condicion: 'como_nuevo',
        fotos: ['https://example.com/a.jpg'],
      },
      vendedor: { id: 'vend-1', nombreCompleto: 'Carlos', tiendaSlug: 'carlos' },
      comprador: { id: 'comp-1', nombreCompleto: 'María' },
    });
  });

  it('tolera tienda, fecha real y fotos faltantes', () => {
    const detalle = mapearOrdenDetalle({
      orden: { ...orden, monto: 120.5, comision: 8.44 },
      subasta: { ...subasta, finalizada_real_en: null },
      producto: { ...producto, fotos: null },
      vendedor: usuario('vend-1', 'Carlos'),
      comprador: usuario('comp-1', 'María'),
      tienda: null,
    });

    expect(detalle.precioFinal).toBe(120.5);
    expect(detalle.comision).toBe(8.44);
    expect(detalle.finalizadaEn).toBe('2026-12-05T09:00:00Z');
    expect(detalle.vendedor.tiendaSlug).toBeNull();
    expect(detalle.producto.fotos).toEqual([]);
  });
});

describe('mapearOrdenResumen', () => {
  it('expone los datos guardados de la orden', () => {
    expect(mapearOrdenResumen(orden, 'sub-1')).toEqual({
      id: 'ord-1',
      subastaId: 'sub-1',
      estado: 'pago_pendiente',
      monto: 2100,
      comision: 147,
      moneda: 'BOB',
    });
  });
});

describe('crearOrdenResumenMock', () => {
  it('deriva la orden de la subasta con comisión en centavos', () => {
    expect(crearOrdenResumenMock({ id: 'mock-sub-014', precioActual: 750, moneda: 'BOB' })).toEqual({
      id: null,
      subastaId: 'mock-sub-014',
      estado: 'pendiente_coordinacion',
      monto: 750,
      comision: 52.5,
      moneda: 'BOB',
    });
  });
});

describe('getMockOrdenDetalle', () => {
  it('incluye la comisión calculada (7%, mínimo Bs 5)', () => {
    const detalle = getMockOrdenDetalle('mock-sub-014', MOCK_COMPRADOR_ID);
    expect(detalle?.precioFinal).toBe(750);
    expect(detalle?.comision).toBe(52.5);
    expect(detalle?.estado).toBe('pendiente_coordinacion');
  });
});
