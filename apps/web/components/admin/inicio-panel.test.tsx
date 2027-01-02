import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { InicioPanel } from './inicio-panel';
import { numerosDe, type Pendientes } from '@/lib/admin/pendientes';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
afterEach(cleanup);
const AHORA = Date.parse('2026-12-31T16:00:00Z');
const TODO: Pendientes = {
  casos: { total: 3, reclamos: 2, devoluciones: 1, otros: 0 }, qr: { total: 0, desde: null },
  identidades: { total: 4, desde: '2026-12-30T16:00:00Z' }, cuentas_en_revision: 2, apelaciones: { total: 1, desde: '2026-12-31T14:00:00Z' }, cierres_fallidos: 1,
};

it('muestra cada número con su enlace y no muestra ceros', () => {
  render(<InicioPanel pendientes={TODO} ahora={AHORA} />);
  expect(screen.getAllByRole('link').map((a) => a.getAttribute('href')))
    .toEqual(['/admin/pagos', '/admin/verificaciones', '/admin/apelaciones', '/admin/cuentas', '/admin/cierres']);
  expect(screen.getByText('2 reclamos · 1 devolución')).toBeTruthy();
  expect(screen.queryByText('QR por comprobar')).toBeNull();
  expect(screen.getByText('Apelación por responder')).toBeTruthy();
  expect(screen.getByText('Subasta que no se pudo cerrar')).toBeTruthy();
});

it('las tiendas por revisar tienen tarjeta y suman en Cuentas', () => {
  const tiendas = { total: 2, desde: '2026-12-30T16:00:00Z' };
  render(<InicioPanel pendientes={{ tiendas }} ahora={AHORA} />);
  expect(screen.getByText('Tiendas por revisar')).toBeTruthy();
  expect(screen.getByRole('link').getAttribute('href')).toBe('/admin/cuentas');
  expect(numerosDe({ ...TODO, tiendas })).toMatchObject({ cuentas: 4 });
});

it('sin pendientes lo dice', () => {
  render(<InicioPanel pendientes={{ cuentas_en_revision: 0, cierres_fallidos: 0 }} ahora={AHORA} />);
  expect(screen.getByText('No hay nada pendiente')).toBeTruthy();
});

it('si no se pudo leer no dice que no hay nada', () => {
  render(<InicioPanel pendientes={null} ahora={AHORA} />);
  expect(screen.getByRole('alert').textContent).toContain('No pudimos cargar');
  expect(screen.queryByText('No hay nada pendiente')).toBeNull();
});

it('los números del menú suman pagos y QR', () => {
  expect(numerosDe({ ...TODO, qr: { total: 2, desde: null } })).toEqual({ pagos: 5, identidades: 4, cuentas: 2, apelaciones: 1, cierres: 1 });
  expect(numerosDe(null)).toEqual({});
});
