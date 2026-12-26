import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MensajeChat } from './mensaje-chat';

const RUTA = '0a1b2c3d-0000-4000-8000-00000000000a.jpg';
const mensaje = { id: 'm', esVendedor: false, autorNombre: 'Carla Méndez', texto: 'Hola', creadoEn: '2026-12-25T00:00:00Z' };

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

it('muestra la foto de quien escribe y vuelve a las iniciales si no carga', () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  const { container } = render(<MensajeChat mensaje={{ ...mensaje, autorFoto: RUTA }} />);
  const foto = container.querySelector('img')!;
  expect(foto).toHaveAttribute('src', `https://x.supabase.co/storage/v1/object/public/fotos-perfil/${RUTA}`);
  expect(screen.queryByText('CM')).toBeNull();
  fireEvent.error(foto);
  expect(screen.getByText('CM')).toBeVisible();
});

it('identifica a quien modera y a quien vende', () => {
  const { rerender } = render(<MensajeChat mensaje={{ ...mensaje, esModerador: true }} />);
  expect(screen.getByText('Moderador').querySelector('svg')).not.toBeNull();
  rerender(<MensajeChat mensaje={{ ...mensaje, esVendedor: true }} />);
  expect(screen.getByText('Vendedor')).toBeVisible();
  rerender(<MensajeChat mensaje={mensaje} />);
  expect(screen.queryByText(/Moderador|Vendedor/)).toBeNull();
});

it.each([null, 'https://otro.sitio/a.jpg', '../a.jpg'])('sin una foto válida muestra las iniciales (%s)', (autorFoto) => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
  const { container } = render(<MensajeChat mensaje={{ ...mensaje, autorFoto }} />);
  expect(container.querySelector('img')).toBeNull();
  expect(screen.getByText('CM')).toBeVisible();
});
