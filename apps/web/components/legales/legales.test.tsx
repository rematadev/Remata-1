import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { responsable, pagos } = vi.hoisted(() => ({
  responsable: { nombre: '', nit: '', direccion: '', contacto: '', revisado: false },
  pagos: vi.fn(async () => false),
}));

vi.mock('@/lib/legales/responsable', async (original) => {
  const real = await original<typeof import('@/lib/legales/responsable')>();
  return { RESPONSABLE: responsable, legalesCompletos: () => real.legalesCompletos(responsable) };
});
vi.mock('@/lib/pagos/queries', () => ({ pagosActivos: pagos }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404'); } }));

import PrivacidadPage from '@/app/privacidad/page';
import TerminosPage from '@/app/terminos/page';
import { AceptacionLegal } from './aceptacion';

const completo = { nombre: 'Persona', nit: '123', direccion: 'Calle 1', contacto: 'hola@ejemplo.bo', revisado: true };

afterEach(() => {
  cleanup();
  Object.assign(responsable, { nombre: '', nit: '', direccion: '', contacto: '', revisado: false });
  pagos.mockResolvedValue(false);
});

describe('páginas legales', () => {
  it.each([
    ['nada cargado', {}],
    ['sin revisar', { ...completo, revisado: false }],
    ['falta un dato', { ...completo, nit: ' ' }],
  ])('no existen ni se enlazan con %s', async (_caso, datos) => {
    Object.assign(responsable, datos);
    await expect(TerminosPage()).rejects.toThrow('404');
    await expect(PrivacidadPage()).rejects.toThrow('404');
    expect(render(<AceptacionLegal />).container.innerHTML).toBe('');
  });

  it('completas, se enlazan', () => {
    Object.assign(responsable, completo);
    render(<AceptacionLegal />);
    expect(screen.getByRole('link', { name: 'Términos de Servicio' }).getAttribute('href')).toBe('/terminos');
    expect(screen.getByRole('link', { name: 'Política de Privacidad' }).getAttribute('href')).toBe('/privacidad');
  });

  it.each([
    [false, 'Pagos', 'Pagos y retención'],
    [true, 'Pagos y retención', 'Pagos'],
  ])('con pagos %s muestra solo su sección', async (activos, esta, noEsta) => {
    Object.assign(responsable, completo);
    pagos.mockResolvedValue(activos);
    render(await TerminosPage());
    expect(screen.getByRole('heading', { name: esta })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: noEsta })).toBeNull();
  });
});
