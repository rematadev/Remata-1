import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CierresFallidos } from './cierres-fallidos';

afterEach(cleanup);

const CIERRE = {
  subasta_id: 's1', titulo: 'Bicicleta', codigo: '23514', restriccion: 'ordenes_partes_chk', intentos: 3,
  ultimo_intento_en: '2027-01-02T03:30:00Z', proximo_intento_en: '2027-01-02T03:45:00Z',
};

describe('cierres con falla en administración', () => {
  it('muestra la subasta, los intentos y las horas de Bolivia', () => {
    render(<CierresFallidos cierres={[CIERRE]} />);
    expect(screen.getByRole('heading', { name: 'Subastas que no se pudieron cerrar' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Bicicleta' }).getAttribute('href')).toBe('/subastas/s1');
    const texto = screen.getByRole('article').textContent;
    expect(texto).toContain('Intentos: 3');
    expect(texto).toContain('Último: 1/1, 23:30');
    expect(texto).toContain('Próximo: 1/1, 23:45');
    expect(texto).toContain('23514 · ordenes_partes_chk');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('sin fallas lo dice', () => {
    render(<CierresFallidos cierres={[]} />);
    expect(screen.getByText('No hay subastas con problemas para cerrar.')).toBeTruthy();
  });

  it('avisa si no se pudieron cargar', () => {
    render(<CierresFallidos cierres={null} />);
    expect(screen.getByRole('alert').textContent).toBe('No pudimos cargar los cierres con falla.');
  });
});
