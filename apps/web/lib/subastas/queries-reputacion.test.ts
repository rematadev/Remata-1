import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: createClientMock }));

import { CalificacionesList } from '@/components/reputacion/calificaciones-list';
import { getReputacion } from './queries';

describe('getReputacion', () => {
  it('lee las calificaciones como las manda la base y se pueden mostrar', async () => {
    createClientMock.mockResolvedValue({
      rpc: vi.fn().mockResolvedValue({
        error: null,
        data: {
          usuarioId: 'v', promedioCalificacion: 5, totalCalificaciones: 1, totalVentas: 1, totalCompras: 0, insignia: 'nuevo', esVerificado: false,
          calificacionesRecientes: [{
            id: 'c', orden_id: 'o', autor_id: 'a', autor_nombre: 'Carlos Comprador', destinatario_id: 'v',
            puntaje: 5, comentario: 'Todo perfecto', producto_titulo: 'Lámpara', creada_en: '2026-01-05T12:00:00+00:00',
          }],
        },
      }),
    });

    const { calificacionesRecientes } = await getReputacion('v');

    expect(calificacionesRecientes[0]).toEqual({
      id: 'c', ordenId: 'o', autorId: 'a', autorNombre: 'Carlos Comprador', destinatarioId: 'v',
      puntaje: 5, comentario: 'Todo perfecto', productoTitulo: 'Lámpara', creadaEn: '2026-01-05T12:00:00+00:00',
    });
    const html = renderToStaticMarkup(createElement(CalificacionesList, { calificaciones: calificacionesRecientes }));
    expect(html).toContain('Carlos Comprador');
    expect(html).toContain('Todo perfecto');
  });
});
