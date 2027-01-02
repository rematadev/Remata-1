import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ consultar: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock('@/lib/moderacion/acciones', () => ({ consultar: m.consultar }));

import { DetalleDenuncia, ListaDenuncias, type Denuncia, type FilaDenuncia } from './denuncias';

const AHORA = Date.parse('2026-12-31T16:00:00Z');
const D: Denuncia = {
  tipo: 'subasta', objetivo_id: 's1', titulo: 'Reloj de acero', estado: 'activa', personas: 4, sin_detalle: 2, hasta: 9,
  motivos: [{ motivo: 'falso', total: 3 }, { motivo: 'pago_fuera', total: 1 }],
  dichos: [{ texto: 'Es una copia.', nombre: 'Paola Ríos', creado_en: '2026-12-31T15:20:00Z' }],
  subasta: { foto: null, precio: 950, moneda: 'BOB', pujas: 7 }, live: null, mensaje_en: null, productos: [],
  cuenta: { id: 'u1', nombre: 'Diego Rivas', usuario: 'diego', estado: 'habilitada', ventas: 6, reclamos: 1, verificada: false, anteriores: { revisiones: 0, cierres: 0 } },
  medidas: ['ocultar', 'cancelar', 'revisar_cuenta'], puede_resolver: true, resolucion: null,
};
const RESUELTA: Denuncia = {
  ...D, estado: 'oculta', medidas: [], puede_resolver: false,
  resolucion: { accion: 'subasta_ocultada', texto: 'Fotos ajenas.', en: '2026-12-31T15:40:00Z', por: 'Lucía Arnez', es_mia: false },
};
const boton = (name: string) => screen.queryByRole('button', { name });
const tocar = (name: string) => fireEvent.click(boton(name)!);
const motivo = (value: string) => fireEvent.change(screen.getByLabelText('Motivo (obligatorio)'), { target: { value } });

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => { vi.resetAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(cleanup);

it('junta las denuncias y exige medida y motivo', async () => {
  m.consultar.mockResolvedValue({ ok: true });
  render(<DetalleDenuncia denuncia={D} ahora={AHORA} />);
  expect(screen.getByText('4 personas la denunciaron')).toBeTruthy();
  expect(screen.getByText('Es falso o engaña')).toBeTruthy();
  expect(screen.getByText('Otras 2 personas eligieron un motivo sin escribir nada.')).toBeTruthy();
  tocar('Tomar una medida');
  tocar('Tomar la medida');
  expect(screen.getByRole('alert').textContent).toBe('Elegí una medida.');
  fireEvent.click(screen.getByRole('radio', { name: /Ocultar la publicación/ }));
  tocar('Ocultar la publicación');
  expect(screen.getByRole('alert').textContent).toBe('Escribí el motivo antes de seguir.');
  expect(m.consultar).not.toHaveBeenCalled();
  motivo(' Fotos ajenas. ');
  tocar('Ocultar la publicación');
  await waitFor(() => expect(m.refresh).toHaveBeenCalled());
  expect(m.consultar).toHaveBeenCalledWith('resolver_denuncias', {
    p_tipo: 'subasta', p_objetivo_id: 's1', p_medida: 'ocultar', p_texto: 'Fotos ajenas.', p_hasta: 9, p_live_producto_id: null,
  });
});

it('descarta sin nota y avisa si mientras tanto llegaron otras', async () => {
  m.consultar.mockResolvedValue({ ok: true });
  render(<DetalleDenuncia denuncia={D} ahora={AHORA} />);
  tocar('Descartar');
  tocar('Sí, descartar');
  await screen.findByText('Descartamos las que leíste. Mientras tanto llegaron otras.');
  expect(m.consultar).toHaveBeenCalledWith('resolver_denuncias', expect.objectContaining({ p_medida: 'descartar', p_texto: null, p_hasta: 9 }));
});

it('si otra persona decidió antes, dice que no se guardó', async () => {
  m.consultar.mockResolvedValue({ ok: false, codigo: 'YA_RESUELTA', error: 'Estas denuncias ya se resolvieron.' });
  const { rerender } = render(<DetalleDenuncia denuncia={D} ahora={AHORA} />);
  tocar('Descartar');
  tocar('Sí, descartar');
  await waitFor(() => expect(m.refresh).toHaveBeenCalled());
  rerender(<DetalleDenuncia denuncia={RESUELTA} ahora={AHORA} />);
  expect(screen.getByRole('alert').textContent).toBe('Lucía Arnez ya resolvió estas denuncias. Tu decisión no se guardó.');
  expect(screen.getByText('Fotos ajenas.')).toBeTruthy();
  expect(boton('Tomar una medida')).toBeNull();
});

it('sin internet no pierde lo escrito ni recarga', async () => {
  m.consultar.mockRejectedValue(new Error('red'));
  render(<DetalleDenuncia denuncia={{ ...D, medidas: ['ocultar'] }} ahora={AHORA} />);
  tocar('Tomar una medida');
  motivo('Fotos ajenas.');
  tocar('Ocultar la publicación');
  expect((await screen.findByRole('alert')).textContent).toMatch(/Lo que escribiste sigue acá/);
  expect((screen.getByLabelText('Motivo (obligatorio)') as HTMLTextAreaElement).value).toBe('Fotos ajenas.');
  expect(m.refresh).not.toHaveBeenCalled();
});

it('en un live pide qué producto sacar', async () => {
  m.consultar.mockResolvedValue({ ok: true });
  render(<DetalleDenuncia ahora={AHORA} denuncia={{
    ...D, tipo: 'live', objetivo_id: 'l1', estado: 'en_vivo', subasta: null, live: { id: 'l1', titulo: 'Ropa', estado: 'en_vivo', vendedor: 'Diego Rivas' },
    motivos: [{ motivo: 'prohibido', total: 4 }], productos: [{ id: 'p1', titulo: 'Campera', precio: 80 }], medidas: ['cortar', 'sacar_producto'],
  }} />);
  expect(screen.getByText('En vivo ahora')).toBeTruthy();
  tocar('Tomar una medida');
  fireEvent.click(screen.getByRole('radio', { name: /Sacar un producto/ }));
  motivo('No se vende.');
  tocar('Sacar un producto');
  expect(screen.getByRole('alert').textContent).toBe('Elegí qué producto sacar.');
  fireEvent.click(screen.getByRole('radio', { name: /Campera/ }));
  tocar('Sacar un producto');
  await waitFor(() => expect(m.consultar).toHaveBeenCalledWith('resolver_denuncias', expect.objectContaining({ p_medida: 'sacar_producto', p_live_producto_id: 'p1' })));
});

it('sobre alguien del equipo no ofrece decidir', () => {
  render(<DetalleDenuncia denuncia={{ ...D, medidas: [], puede_resolver: false }} ahora={AHORA} />);
  expect(boton('Descartar')).toBeNull();
  expect(screen.getByText(/alguien del equipo/)).toBeTruthy();
});

it('la lista dice qué es cada cosa y marca la abierta', () => {
  const fila: FilaDenuncia = {
    tipo: 'mensaje', objetivo_id: 'm1', resolucion_id: null, titulo: 'Escríbanme a mí', personas: 1, desde: '2026-12-31T14:00:00Z',
    denunciado: 'Beto X.', accion: null, resuelta_en: null, estado: 'visible', foto: null,
  };
  render(<ListaDenuncias filas={[fila]} resueltas={false} abierta={{ tipo: 'mensaje', id: 'm1', resolucion: null }} ahora={AHORA} />);
  const enlace = screen.getByRole('link');
  expect(enlace.getAttribute('aria-current')).toBe('true');
  expect(enlace.getAttribute('href')).toBe('/admin/denuncias?tipo=mensaje&id=m1');
  expect(screen.getByText('Mensaje de Beto X. · 1 persona · desde hace 2 h')).toBeTruthy();
});

it('ofrece ocultar y silenciar un mensaje', async () => {
  m.consultar.mockResolvedValue({ ok: true });
  render(<DetalleDenuncia ahora={AHORA} denuncia={{ ...D, tipo: 'mensaje', objetivo_id: 'm1', subasta: null, medidas: ['silenciar'] }} />);
  tocar('Tomar una medida');
  expect(screen.getByText('24 horas, en todos los lives')).toBeTruthy();
  motivo('Insultos.');
  tocar('Ocultarlo y silenciar a Diego');
  await waitFor(() => expect(m.consultar).toHaveBeenCalledWith('resolver_denuncias', expect.objectContaining({ p_medida: 'silenciar', p_texto: 'Insultos.' })));
});
