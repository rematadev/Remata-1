import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LivesEncontrados } from '@/components/subastas/lives-encontrados';
import { SubastaCard } from '@/components/subastas/subasta-card';
import { MOCK_SUBASTAS } from '@/lib/mocks/data';
import { VerificadoBadge } from './verificado-badge';

const live = { id: 'l1', titulo: 'Uno', vendedorNombre: 'Valeria Rojas', tags: [], motivo: 'tag' as const };

describe('insignia Verificado', () => {
  afterEach(cleanup);

  it.each(['compacta', 'completa', 'tocable'] as const)('en la variante %s dice qué comprobó Remata y nada más', (variante) => {
    const { container } = render(<VerificadoBadge variante={variante} />);
    expect(screen.getByText('Verificado')).toBeInTheDocument();
    expect(container).toHaveTextContent('Remata comprobó su identidad');
    expect(container).not.toHaveTextContent(/garant|segur|confia/i);
  });

  it('los datos de muestra no afirman identidad comprobada', () => {
    for (const subasta of MOCK_SUBASTAS) {
      const { unmount } = render(<SubastaCard subasta={subasta} />);
      expect(screen.queryByText('Verificado')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('aparece en la tarjeta solo si la cuenta está verificada, aparte de "Buen vendedor"', () => {
    const base = MOCK_SUBASTAS[0]!;
    const reputacion = { insignia: 'activo' as const, esVerificado: true, promedioCalificacion: 5, totalCalificaciones: 9 };
    const { rerender } = render(<SubastaCard subasta={{ ...base, vendedor: { ...base.vendedor, reputacion } }} />);
    expect(screen.getByText('Buen vendedor')).toBeInTheDocument();
    expect(screen.queryByText('Verificado')).not.toBeInTheDocument();
    rerender(<SubastaCard subasta={{ ...base, vendedor: { ...base.vendedor, reputacion, verificado: true } }} />);
    expect(screen.getByText('Buen vendedor')).toBeInTheDocument();
    expect(screen.getByText('Verificado')).toBeInTheDocument();
  });

  it('aparece en "En vivo ahora" solo para quien está verificado', () => {
    render(<LivesEncontrados lives={[live, { ...live, id: 'l2', vendedorNombre: 'Rodrigo', vendedorVerificado: true }]} />);
    expect(screen.getAllByText('Verificado')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /Rodrigo/ })).toHaveTextContent('Verificado');
  });
});
