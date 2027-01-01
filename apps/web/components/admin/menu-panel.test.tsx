import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Nivel } from '@/lib/admin/secciones';
import { MenuPanel } from './menu-panel';

const ruta = vi.hoisted(() => ({ actual: '/admin' }));
vi.mock('next/navigation', () => ({ usePathname: () => ruta.actual }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
afterEach(() => { cleanup(); ruta.actual = '/admin'; });

const enlaces = (dentro: HTMLElement) => within(dentro).getAllByRole('link').map((a) => a.textContent);

it.each<[Nivel[], string, string[]]>([
  [['dueno'], 'Dueño', ['Inicio', 'Denuncias', 'Cuentas', 'Apelaciones', 'Publicaciones', 'Tags de lives', 'Cierres con falla', 'Pagos', 'Identidades', 'Equipo', 'Historial']],
  [['moderador'], 'Moderador de Remata', ['Inicio', 'Denuncias', 'Cuentas', 'Apelaciones', 'Publicaciones', 'Tags de lives', 'Cierres con falla', 'Historial']],
  [['pagos'], 'Pagos y soporte', ['Inicio', 'Cuentas', 'Pagos', 'Identidades', 'Historial']],
  [['moderador', 'pagos'], 'Moderador de Remata y Pagos y soporte', ['Inicio', 'Denuncias', 'Cuentas', 'Apelaciones', 'Publicaciones', 'Tags de lives', 'Cierres con falla', 'Pagos', 'Identidades', 'Historial']],
])('el menú de %j', (niveles, nombres, esperados) => {
  render(<MenuPanel niveles={niveles} nombre="Ana Paz" />);
  const menu = screen.getByRole('navigation', { name: 'Menú del panel' });
  expect(enlaces(menu)).toEqual([...esperados, 'Volver a Remata']);
  expect(screen.getByText('Ana Paz')).toBeTruthy();
  expect(screen.getByText(nombres)).toBeTruthy();
});

it('marca la sección actual', () => {
  ruta.actual = '/admin/cuentas';
  render(<MenuPanel niveles={['dueno']} nombre="Ana" />);
  expect(screen.getByRole('link', { current: 'page' }).textContent).toBe('Cuentas');
});

it('en el celular se abre con «Menú», se cierra y devuelve el foco', () => {
  render(<MenuPanel niveles={['pagos']} nombre="Ana" />);
  const boton = screen.getByRole('button', { name: 'Menú' });
  expect(screen.queryByRole('dialog')).toBeNull();
  boton.focus();
  fireEvent.click(boton);
  const dialogo = screen.getByRole('dialog', { name: 'Menú' });
  expect(enlaces(dialogo)).toContain('Identidades');
  fireEvent.click(within(dialogo).getByRole('button', { name: 'Cerrar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(boton);
});
