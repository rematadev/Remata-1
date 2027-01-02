import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { FichaCuenta, type Ficha } from './cuentas';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), refresh: vi.fn(), storage: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({ rpc: mocks.rpc, storage: { from: mocks.storage } }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

const FICHA: Ficha = {
  cuenta: {
    id: 'u1', nombre: 'Rodrigo Soliz', usuario: 'rodri', celular: '+591 7•• ••• 42', verificada: true, ventas: 18,
    publicaciones_activas: 5, publicaciones_total: 31, estado: 'habilitada', motivo: null, motivo_por: null, motivo_en: null,
    es_propia: false, es_del_equipo: false, niveles: [], puede_revisar: true, puede_banear: false, puede_reactivar: false,
  },
  historial: [],
};
const ver = (c: Partial<Ficha['cuenta']> = {}) => render(<FichaCuenta ficha={{ ...FICHA, cuenta: { ...FICHA.cuenta, ...c } }} verPublicaciones />);

it('muestra solo los botones que permite la base', () => {
  ver();
  expect(screen.getByRole('button', { name: 'Poner en revisión' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Banear|Reactivar/ })).toBeNull();
});

it('cuenta baneada sin permiso: sin botones y lo explica', () => {
  ver({ estado: 'baneada', puede_revisar: false });
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByText(/Solo el Dueño puede reactivar/)).toBeTruthy();
});

it.each([[{ es_propia: true }, /Es tu cuenta/], [{ es_del_equipo: true }, /del equipo de Remata/]])(
  'propia o del equipo: sin botones, con explicación', (cambio, texto) => {
    ver({ ...cambio, puede_revisar: false });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(texto)).toBeTruthy();
  });

it('pone en revisión una sola vez aunque se toque dos', async () => {
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  ver();
  fireEvent.click(screen.getByRole('button', { name: 'Poner en revisión' }));
  const dialogo = screen.getByRole('dialog');
  fireEvent.change(within(dialogo).getByLabelText(/Motivo/), { target: { value: 'Avisos repetidos' } });
  const si = within(dialogo).getByRole('button', { name: 'Sí, poner en revisión' });
  await act(async () => { fireEvent.click(si); fireEvent.click(si); });
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.refresh).toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('sin las claves de silencio no muestra nada de eso', () => {
  ver();
  expect(screen.queryByText(/Silenciada|Silencios anteriores/)).toBeNull();
});

it('muestra el silencio y deja levantarlo sin motivo', async () => {
  mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  ver({
    silencios_30d: 3,
    silencio: { id: 's1', alcance: 'live', live_titulo: 'Ropa', desde: '2026-12-31T15:00:00Z', hasta: null, motivo: 'Insultos', por: 'Lucía Arnez' },
  });
  expect(screen.getByText('Solo en el live “Ropa”')).toBeTruthy();
  expect(screen.getByText('“Insultos” · Lucía Arnez')).toBeTruthy();
  expect(screen.getByText('2 en los últimos 30 días')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Dejar que escriba' }));
  await act(async () => { fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sí, dejar que escriba' })); });
  expect(mocks.rpc).toHaveBeenCalledWith('levantar_silencio_admin', { p_silencio_id: 's1', p_motivo: '' });
  expect(mocks.refresh).toHaveBeenCalled();
});

const CONTENIDO: Partial<Ficha['cuenta']> = {
  foto: '11111111-1111-4111-8111-111111111111.jpg', nombre_bloqueado_hasta: null, foto_bloqueada_hasta: null,
  tienda: { slug: 'rodri', oculta_en: null, motivo: null, por: null, por_revisar: false, slug_anterior: null }, fotos_retiradas: [],
};
const CALIF = {
  promedio: 4.6, total: 1,
  calificaciones: [{ id: 'k1', puntaje: 1, comentario: 'Mal', autor: { id: 'a1', nombre: 'Carlos Soto' }, titulo: 'Reloj', creado_en: '2026-12-31T15:00:00Z', oculta: null }],
};
const completa = (c: Partial<Ficha['cuenta']> = {}, extra: { esDueno?: boolean } = {}) => render(
  <FichaCuenta ficha={{ ...FICHA, cuenta: { ...FICHA.cuenta, ...CONTENIDO, ...c } }} verPublicaciones calificaciones={CALIF} {...extra} />,
);
const tocar = (nombre: string) => fireEvent.click(screen.getByRole('button', { name: nombre }));
const mandar = async (si: string, motivo?: string) => {
  const dialogo = screen.getByRole('dialog');
  if (motivo) fireEvent.change(within(dialogo).getByLabelText(/Motivo/), { target: { value: motivo } });
  await act(async () => { fireEvent.click(within(dialogo).getByRole('button', { name: si })); });
};

it('sin las claves de contenido no muestra foto, tienda ni calificaciones', () => {
  ver();
  expect(screen.queryByText('Lo que ven los demás')).toBeNull();
  expect(screen.queryByText('Calificaciones recibidas')).toBeNull();
});

it('quita la foto; si la red falla conserva el motivo', async () => {
  mocks.rpc.mockRejectedValueOnce(new Error('red')).mockResolvedValue({ data: { ok: true }, error: null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  completa();
  tocar('Quitar la foto');
  await mandar('Quitar la foto', 'Desnudo');
  expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain('No sabemos si llegó');
  expect(within(screen.getByRole('dialog')).getByLabelText(/Motivo/)).toHaveProperty('value', 'Desnudo');
  await mandar('Quitar la foto');
  expect(mocks.rpc).toHaveBeenLastCalledWith('quitar_foto_perfil_admin', { p_usuario_id: 'u1', p_motivo: 'Desnudo' });
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('corrige el nombre y avisa de «Verificado» solo si lo está', async () => {
  mocks.rpc.mockResolvedValue({ data: { ok: true, perdio_verificacion: true }, error: null });
  completa();
  tocar('Corregir el nombre');
  expect(screen.getByText(/pierde «Verificado»/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Apellido'), { target: { value: 'Paz' } });
  await mandar('Guardar el nombre', 'Insulto');
  expect(mocks.rpc).toHaveBeenCalledWith('corregir_nombre_admin', { p_usuario_id: 'u1', p_nombre: 'Rodrigo', p_apellido: 'Paz', p_motivo: 'Insulto' });
  expect(screen.getByText(/Perdió «Verificado»/)).toBeTruthy();
  cleanup();
  completa({ verificada: false });
  tocar('Corregir el nombre');
  expect(screen.queryByText(/pierde «Verificado»/)).toBeNull();
});

it('tienda que cambió de dirección: se puede mostrar sin motivo u ocultar otra vez', async () => {
  mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  completa({ tienda: { slug: 'nueva', oculta_en: '2026-12-31T15:00:00Z', motivo: 'Marca ajena', por: 'Mario', por_revisar: true, slug_anterior: 'vieja' } });
  expect(screen.getByText('Cambió la dirección: por revisar')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ocultar la tienda' })).toBeTruthy();
  tocar('Volver a mostrar la tienda');
  await mandar('Volver a mostrar');
  expect(mocks.rpc).toHaveBeenCalledWith('mostrar_tienda_admin', { p_usuario_id: 'u1', p_motivo: '' });
});

it('oculta solo el comentario, con motivo obligatorio', async () => {
  mocks.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  completa();
  tocar('Ocultar la calificación de Carlos Soto');
  await mandar('Ocultar el comentario');
  expect(mocks.rpc).not.toHaveBeenCalled();
  await mandar('Ocultar el comentario', 'Dirección ajena');
  expect(mocks.rpc).toHaveBeenCalledWith('ocultar_calificacion_admin', { p_calificacion_id: 'k1', p_alcance: 'comentario', p_motivo: 'Dirección ajena' });
});

it('del equipo: sin botones de perfil salvo para el Dueño', () => {
  completa({ es_del_equipo: true });
  expect(screen.queryByRole('button', { name: /Quitar la foto|Corregir|Ocultar la tienda/ })).toBeNull();
  cleanup();
  completa({ es_del_equipo: true }, { esDueno: true });
  expect(screen.getByRole('button', { name: 'Ocultar la tienda' })).toBeTruthy();
});

it('la foto quitada pide un enlace corto recién al tocar, solo si hay copia', async () => {
  const firmar = vi.fn().mockResolvedValue({ data: { signedUrl: 'https://x/firmada' }, error: null });
  mocks.storage.mockReturnValue({ createSignedUrl: firmar });
  const foto = { ruta: 'a.jpg', ruta_copia: 'f1/a.jpg', en: '2026-12-31T15:00:00Z', motivo: 'm', por: null, copiada: true };
  completa({ fotos_retiradas: [foto, { ...foto, ruta_copia: 'f2/b.jpg', copiada: false }] });
  expect(screen.getAllByRole('button', { name: 'Ver foto quitada' })).toHaveLength(1);
  expect(firmar).not.toHaveBeenCalled();
  await act(async () => { tocar('Ver foto quitada'); });
  expect(firmar).toHaveBeenCalledWith('f1/a.jpg', 60);
  expect(screen.getByRole('img', { name: 'Foto quitada' }).getAttribute('src')).toBe('https://x/firmada');
});
