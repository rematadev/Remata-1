import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ReputacionBadge } from './reputacion-badge';

afterEach(cleanup);

it.each(['compacta', 'completa'] as const)('la insignia automática no dice que Remata verificó a la persona (%s)', (variante) => {
  render(<ReputacionBadge insignia="activo" esVerificado promedioCalificacion={4.5} totalCalificaciones={6} variante={variante} />);
  expect(screen.getByText('Buen vendedor')).toBeInTheDocument();
  expect(document.body.innerHTML).not.toMatch(/verificad/i);
});
