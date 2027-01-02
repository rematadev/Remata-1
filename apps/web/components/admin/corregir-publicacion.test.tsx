import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CorregirPublicacion } from './corregir-publicacion';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => ({ rpc }) }));

const publicacion = (extra: object = {}) => ({
  titulo: 'Bicicleta rodado 29', descripcion: 'Bicicleta usada, en buen estado.', categoria: 'deportes', subcategoria: 'ciclismo',
  fotos: ['a.jpg', 'b.jpg'], pujas: 3, postores: 2, estado: 'activa', vendedor: { id: 'u1', nombre: 'Rodri Paz' },
  leido: 'v1', puede_corregir: true, correcciones: [], ...extra,
});
let actual: object;
let respuesta: () => Promise<unknown>;
const onGuardado = vi.fn();
const guardados = () => rpc.mock.calls.filter(([f]) => f === 'corregir_publicacion_admin');

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
  vi.clearAllMocks();
  actual = publicacion();
  respuesta = async () => ({ data: { ok: true, avisados: 2 }, error: null });
  rpc.mockImplementation((f: string) => (f === 'publicacion_admin'
    ? Promise.resolve({ data: { ok: true, publicacion: actual }, error: null })
    : respuesta()));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function abrir() {
  await act(async () => {
    render(<CorregirPublicacion subastaId="s1" onBorrador={() => {}} onCerrar={() => {}} onGuardado={onGuardado} onRefrescar={() => {}} />);
  });
}
const escribir = (etiqueta: string, value: string) => fireEvent.change(screen.getByRole('textbox', { name: etiqueta }), { target: { value } });
const tocar = async (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
async function corregirTitulo() {
  escribir('Título', 'Bicicleta rodado 26');
  escribir('Motivo (obligatorio)', 'El rodado era otro.');
  await tocar('Revisar los cambios');
}

it('confirma solo lo cambiado y manda null en lo demás', async () => {
  await abrir();
  await corregirTitulo();
  const dialogo = screen.getByRole('dialog');
  expect(within(dialogo).getByText('Título, antes')).toBeTruthy();
  expect(within(dialogo).queryByText('Descripción, antes')).toBeNull();
  await tocar('Guardar los cambios');
  expect(guardados()[0][1]).toEqual({
    p_subasta_id: 's1', p_titulo: 'Bicicleta rodado 26', p_descripcion: null, p_categoria: null, p_subcategoria: null,
    p_fotos_quitar: null, p_motivo: 'El rodado era otro.', p_leido: 'v1',
  });
  expect(onGuardado).toHaveBeenCalledWith('Guardamos los cambios. Avisamos a 2 personas que pujaron.');
});

it('no deja quitar la última foto y permite deshacer', async () => {
  await abrir();
  await tocar('Quitar: foto 1');
  expect(screen.getByRole('button', { name: 'Quitar: foto 2' })).toHaveProperty('disabled', true);
  await tocar('Dejarla: foto 1');
  expect(screen.getByRole('button', { name: 'Quitar: foto 2' })).toHaveProperty('disabled', false);
});

it('«Seguir corrigiendo» conserva lo escrito', async () => {
  await abrir();
  await corregirTitulo();
  await tocar('Seguir corrigiendo');
  expect(screen.getByRole('textbox', { name: 'Título' })).toHaveProperty('value', 'Bicicleta rodado 26');
  expect(guardados()).toHaveLength(0);
});

it('ante CAMBIO trae la versión nueva y conserva lo escrito', async () => {
  await abrir();
  await corregirTitulo();
  respuesta = async () => {
    actual = publicacion({ descripcion: 'La cambió quien vende mientras tanto.', leido: 'v2' });
    return { data: { ok: false, codigo: 'CAMBIO' }, error: null };
  };
  await tocar('Guardar los cambios');
  expect(screen.getByRole('alert').textContent).toContain('cambió mientras la corregías');
  expect(screen.getByRole('textbox', { name: 'Título' })).toHaveProperty('value', 'Bicicleta rodado 26');
  expect(screen.getByRole('textbox', { name: 'Descripción' })).toHaveProperty('value', 'La cambió quien vende mientras tanto.');
});

it.each(['CAMBIO', 'SIN_CAMBIOS'])('sin red conserva lo escrito y un reintento con %s avisa que ya se había guardado', async (codigo) => {
  await abrir();
  await corregirTitulo();
  respuesta = async () => { throw Error('sin red'); };
  await tocar('Guardar los cambios');
  expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toContain('No pudimos confirmar si se guardó');
  actual = publicacion({ titulo: 'Bicicleta rodado 26', leido: 'v2' });
  respuesta = async () => ({ data: { ok: false, codigo }, error: null });
  await tocar('Guardar los cambios');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('Se había guardado');
});
