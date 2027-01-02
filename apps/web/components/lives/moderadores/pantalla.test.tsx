import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PantallaModerador } from './pantalla';
import { GestionModeradores, useGestionModeradores } from './gestion';
import { crearModeracionMock, CASOS_INVITACION_MOCK } from '@/lib/lives/moderadores/mock';
import { falloModeracion, SIN_PERMISOS } from '@/lib/lives/moderadores/modelo';

vi.mock('@/lib/supabase/client', () => ({ createBrowserSupabaseClient: () => null }));
vi.mock('@/lib/lives/carga-rapida/actions', () => ({ crearProductoLive: vi.fn() }));
vi.mock('@/lib/lives/moderadores/mock', async (original) => {
  const modulo = await original<typeof import('@/lib/lives/moderadores/mock')>();
  return { ...modulo, crearModeracionMock: vi.fn(modulo.crearModeracionMock) };
});

const chat = { ...SIN_PERMISOS, puede_chat: true };
const ambos = { ...chat, puede_productos: true };
const conPagos = { ...ambos, puede_vendido: true };
const boton = (name: string | RegExp) => screen.getByRole('button', { name });

async function abrir(permisos = ambos, preparar?: (fuente: ReturnType<typeof crearModeracionMock>) => void) {
  const moderador = crearModeracionMock();
  const { live_id: id } = await moderador.aceptar({ token: CASOS_INVITACION_MOCK.pendiente }).then((r) => {
    if (!r.ok) throw Error(r.error);
    return r;
  });
  const miembro = (await moderador.ayuda(id)).miembro!;
  const vendedor = crearModeracionMock(true);
  const cambiar = (p: typeof chat) => vendedor.gestionar(id, { tipo: 'permisos', usuario: miembro.usuario_id, permisos: p });
  expect(await cambiar(permisos)).toEqual({ ok: true });
  preparar?.(moderador);
  vi.mocked(crearModeracionMock).mockReturnValueOnce(moderador);
  await act(async () => { render(<PantallaModerador liveId={id} acceso="listo" userId={null} mock />); });
  expect(screen.getByRole('heading', { name: /Estás ayudando/ })).toBeVisible();
  return { id, cambiar, moderador, vendedor, miembro };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('mantiene el chat y solo pide productos con permiso; al perderlo cierra la hoja y devuelve el foco', async () => {
  const { cambiar, id, moderador } = await abrir(chat);
  const lista = vi.spyOn(moderador, 'listaProductos');
  const catalogo = vi.spyOn(moderador, 'catalogoProductos');
  expect(screen.getByRole('heading', { name: 'Chat' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Productos del live' })).not.toBeInTheDocument();
  expect(lista).not.toHaveBeenCalled();
  expect(catalogo).not.toHaveBeenCalled();
  await act(async () => { await cambiar(ambos); });
  fireEvent.click(await screen.findByRole('button', { name: 'Ver lista' }));
  expect(lista).toHaveBeenCalledWith(id);
  expect(await screen.findByRole('dialog', { name: 'Lista del live' })).toBeVisible();
  await act(async () => { await cambiar(chat); });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('Ya no tenés permiso para: Productos.')).toBeVisible();
  expect(screen.getByRole('heading', { name: /Estás ayudando/ })).toHaveFocus();
  expect(screen.getByRole('heading', { name: 'Chat' })).toBeVisible();
  expect(catalogo).not.toHaveBeenCalled();
});

it('muestra por qué no se edita ni se quita un reservado o vendido y por qué no se quita el que está en pantalla', async () => {
  await abrir();
  fireEvent.click(await screen.findByRole('button', { name: 'Ver lista' }));
  const hoja = within(await screen.findByRole('dialog', { name: 'Lista del live' }));
  const ahora = within(hoja.getByRole('region', { name: 'Ahora en pantalla' }));
  expect(ahora.getByRole('button', { name: /^Editar/ })).toBeVisible();
  expect(ahora.queryByRole('button', { name: /^Quitar/ })).not.toBeInTheDocument();
  expect(ahora.getByText('Para quitarlo, primero mostrá otro producto.')).toBeVisible();
  const historial = within(hoja.getByRole('region', { name: 'Ya salieron' }));
  for (const texto of ['No podés cambiar ni quitar un producto reservado.', 'No podés cambiar ni quitar un producto vendido.']) {
    const fila = within(historial.getByText(texto).closest('li')!);
    expect(fila.queryByRole('button', { name: /Editar|Quitar/ })).not.toBeInTheDocument();
  }
  // Esperar o adelantar el pase automático sigue siendo del vendedor.
  expect(hoja.queryByRole('button', { name: /Esperar|Pasar ya/i })).not.toBeInTheDocument();
});

it('pasa al siguiente desde lo que se ve y muestra uno elegido de la lista', async () => {
  const { id, moderador } = await abrir();
  const accion = vi.spyOn(moderador, 'gestionarProducto');
  const antes = await moderador.listaProductos(id);
  if (!antes.ok) throw Error(antes.error);
  const boton = await screen.findByRole('button', { name: 'Pasar al siguiente' });
  await act(async () => { fireEvent.click(boton); fireEvent.click(boton); });
  expect(accion).toHaveBeenCalledTimes(1);
  expect(accion).toHaveBeenCalledWith(id, { tipo: 'pasar', desde: antes.productoMostradoId });
  const pasado = await moderador.listaProductos(id);
  if (!pasado.ok) throw Error(pasado.error);
  expect(pasado.productoMostradoId).not.toBe(antes.productoMostradoId);

  fireEvent.click(screen.getByRole('button', { name: 'Ver lista' }));
  const elegir = within(await screen.findByRole('dialog', { name: 'Lista del live' })).getAllByRole('button', { name: /^(Mostrar|Volver a mostrar) / })[0];
  await act(async () => { fireEvent.click(elegir); });
  expect(accion).toHaveBeenLastCalledWith(id, { tipo: 'mostrar', id: expect.any(String) });
});

it('sin productos nuevos, "Pasar al siguiente" sigue a la vista y recorre los que ya salieron sin venderse', async () => {
  let vendidos = false;
  const { id, moderador } = await abrir(ambos, (f) => {
    const leer = f.listaProductos.bind(f);
    vi.spyOn(f, 'listaProductos').mockImplementation(async (live) => {
      const r = await leer(live);
      if (!r.ok) return r;
      const base = r.productos.find((p) => p.id === r.productoMostradoId)!;
      const otro = (letra: string, orden: number, estado: 'disponible' | 'vendido') => ({
        ...base, id: letra, productoId: letra, titulo: `Producto ${letra}`, orden, estado, salioEn: '2026-01-01T00:00:00Z', noDisponible: false, pujaMasAlta: null, subastaCierraEn: null,
      });
      return { ...r, productoMostradoId: 'B', productos: [
        otro('A', 1, vendidos ? 'vendido' : 'disponible'), otro('B', 2, 'vendido'), otro('C', 3, 'vendido'), otro('D', 4, vendidos ? 'vendido' : 'disponible'),
      ] };
    });
  });
  const accion = vi.spyOn(moderador, 'gestionarProducto').mockResolvedValue({ ok: true });
  expect(await screen.findByText('Producto D')).toBeVisible();
  expect(screen.getByText(/ya salió y no se vendió/)).toBeVisible();
  vendidos = true;
  await act(async () => { fireEvent.click(boton('Pasar al siguiente')); });
  expect(accion).toHaveBeenCalledWith(id, { tipo: 'mostrar', id: 'D' });
  expect(screen.getByText('No queda otro producto para mostrar. Podés agregar más.')).toBeVisible();
  expect(boton('Pasar al siguiente')).toBeDisabled();
});

it('con Productos deja que vuelva a comprar quien canceló; sin ese permiso no lo ve', async () => {
  const persona = { id: 'r1', titulo: 'Guitarra', compradorNombre: 'Caro L.', estado: 'liberada' as const };
  let personas = [persona];
  const { cambiar, id, moderador } = await abrir(ambos, (f) => {
    vi.spyOn(f, 'sinRecompra').mockImplementation(async () => ({ ok: true, personas }));
    vi.spyOn(f, 'permitirRecompra').mockImplementation(async () => { personas = []; return { ok: true }; });
  });
  const nombre = 'Dejar que Caro L. vuelva a comprar Guitarra';
  fireEvent.click(await screen.findByRole('button', { name: nombre }));
  expect(await screen.findByText('Caro L. ya puede volver a comprar Guitarra.')).toBeVisible();
  expect(moderador.permitirRecompra).toHaveBeenCalledWith(id, 'r1');
  expect(screen.queryByRole('button', { name: nombre })).not.toBeInTheDocument();
  personas = [persona];
  await act(async () => { await cambiar(chat); });
  expect(screen.queryByRole('button', { name: nombre })).not.toBeInTheDocument();
});

it('recarga y avisa ante LISTA_CAMBIO; una actualización no pisa la descripción que se está escribiendo', async () => {
  const { moderador, id } = await abrir();
  // Con pujas la descripción está bloqueada: el borrador se prueba sin pujas.
  const original = moderador.listaProductos.bind(moderador);
  const leer = vi.spyOn(moderador, 'listaProductos').mockImplementation(async (live) => {
    const r = await original(live);
    return r.ok ? { ...r, productos: r.productos.map((p) => ({ ...p, pujaMasAlta: null })) } : r;
  });
  vi.spyOn(moderador, 'gestionarProducto').mockResolvedValueOnce(falloModeracion('LISTA_CAMBIO'));
  fireEvent.click(await screen.findByRole('button', { name: 'Ver lista' }));
  fireEvent.click((await screen.findAllByRole('button', { name: /^Subir/ })).find((b) => b.getAttribute('aria-disabled') === 'false')!);
  expect(await screen.findByText('La lista cambió. Actualizala y volvé a intentar.')).toBeVisible();
  expect(leer.mock.calls.length).toBeGreaterThan(0);
  const lecturasTrasConflicto = leer.mock.calls.length;
  fireEvent.click(screen.getAllByRole('button', { name: /^Editar/ })[0]);
  const descripcion = await screen.findByRole('textbox', { name: 'Descripción (opcional)' });
  fireEvent.change(descripcion, { target: { value: 'Este borrador no se pierde' } });
  const { gestionarProducto } = crearModeracionMock();
  const productos = await moderador.listaProductos(id);
  if (!productos.ok) throw Error(productos.error);
  await act(async () => {
    expect(await gestionarProducto(id, { tipo: 'editar', id: productos.productoMostradoId!, precio: 5000, descripcion: 'Cambio desde otra pantalla.' })).toEqual({ ok: true });
  });
  expect(leer.mock.calls.length).toBeGreaterThan(lecturasTrasConflicto);
  expect(descripcion).toHaveValue('Este borrador no se pierde');
  vi.spyOn(moderador, 'gestionarProducto').mockResolvedValueOnce(falloModeracion('LIVE_NO_ENCONTRADO'));
  fireEvent.click(boton('Guardar cambios'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('Ya no tenés permiso para: Productos.')).toBeVisible();
});

const espiarPagos = (fuente: ReturnType<typeof crearModeracionMock>) => vi.spyOn(fuente, 'listaPagos');
const listaPagos = () => screen.getByRole('dialog', { name: 'Pagos para confirmar' });
const confirmacion = () => screen.getByRole('dialog', { name: '¿Marcar como vendido?' });
function abrirConfirmacion() {
  fireEvent.click(screen.getByRole('button', { name: /Ver reservas/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Marcar vendido Guitarra/ }));
  return within(confirmacion()).getByRole('button', { name: 'Sí, marcar vendido' });
}

it('solo consulta y muestra pagos con el permiso independiente; cancela y confirma una sola vez aun con doble toque', async () => {
  let leer!: ReturnType<typeof espiarPagos>;
  const { cambiar, id, moderador } = await abrir(ambos, (f) => { leer = espiarPagos(f); });
  expect(screen.queryByRole('heading', { name: 'Pagos para confirmar' })).not.toBeInTheDocument();
  expect(leer).not.toHaveBeenCalled();
  await act(async () => { expect(await cambiar({ ...chat, puede_vendido: true })).toEqual({ ok: true }); });
  expect(leer).toHaveBeenCalledWith(id);
  expect(screen.queryByRole('heading', { name: 'Productos del live' })).not.toBeInTheDocument();
  const confirmar = vi.spyOn(moderador, 'confirmarPago');
  abrirConfirmacion();
  expect(within(confirmacion()).getByText('No se deshace. Confirmá solo si comprobaste que la plata llegó a la cuenta de Valeria Rojas.')).toBeVisible();
  fireEvent.click(within(confirmacion()).getByRole('button', { name: 'Todavía no' }));
  expect(confirmar).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog', { name: '¿Marcar como vendido?' })).not.toBeInTheDocument();
  expect(within(listaPagos()).getByText('Andrea S.')).toBeVisible();
  expect(within(listaPagos()).getByText('Bs 420')).toBeVisible();
  expect(within(listaPagos()).getByText('Avisó que pagó')).toBeVisible();
  expect(within(listaPagos()).queryByRole('button', { name: /Liberar/ })).not.toBeInTheDocument();
  fireEvent.click(within(listaPagos()).getByRole('button', { name: /^Marcar vendido Guitarra/ }));
  const botonConfirmar = within(confirmacion()).getByRole('button', { name: 'Sí, marcar vendido' });
  act(() => { botonConfirmar.click(); botonConfirmar.click(); });
  expect(confirmar).toHaveBeenCalledTimes(1);
  // La hoja se cierra sola; el aviso queda en la pantalla y la venta, en la lista.
  expect(await screen.findByText('Guitarra criolla con funda se marcó como vendido.')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Estás ayudando/ })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: /Ver reservas/ }));
  const fila = within(within(listaPagos()).getByText('Guitarra criolla con funda').closest('li')!);
  expect(fila.getByText('Vendido')).toBeVisible();
  expect(fila.queryByRole('button')).not.toBeInTheDocument();
});

it('si el vendedor marca vendido desde su pantalla, las hojas del moderador se cierran solas', async () => {
  const { moderador } = await abrir(conPagos);
  abrirConfirmacion();
  // El vendedor confirma por su lado: acá solo llega el aviso de que cambió.
  const guitarra = async () => {
    const r = await moderador.listaPagos((await moderador.misAyudas()).ayudando[0].live_id);
    if (!r.ok) throw Error(r.error);
    return r.pagos.find((p) => p.titulo.startsWith('Guitarra'))!;
  };
  const { reserva_id } = await guitarra();
  await act(async () => { expect(await crearModeracionMock(false).confirmarPago(reserva_id)).toEqual({ ok: true }); });
  expect(await screen.findByText('Guitarra criolla con funda se marcó como vendido.')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

it.each([
  ['RESERVA_VENCIDA', 'La reserva venció.'],
  ['RESERVA_CERRADA', 'La reserva ya está cerrada.'],
  ['RESERVA_NO_ENCONTRADA', 'No encontramos esta reserva o ya no tenés permiso para confirmarla.'],
  ['SIN_SESION', 'Necesitás iniciar sesión.'],
  ['CUENTA_RESTRINGIDA', 'Tu cuenta está suspendida.'],
])('avisa %s y actualiza las reservas tras rechazar la confirmación', async (codigo, mensaje) => {
  const { moderador, id } = await abrir(conPagos);
  const confirmar = vi.spyOn(moderador, 'confirmarPago').mockResolvedValueOnce({ ok: false, codigo, error: mensaje });
  const leer = vi.spyOn(moderador, 'listaPagos').mockResolvedValueOnce({ ok: true, pagos: [] });
  fireEvent.click(abrirConfirmacion());
  expect(await within(listaPagos()).findByText(mensaje)).toBeVisible();
  expect(confirmar).toHaveBeenCalledTimes(1);
  expect(leer).toHaveBeenCalledWith(id);
  expect(within(listaPagos()).getByText('No hay reservas para mostrar.')).toBeVisible();
  expect(screen.queryByRole('dialog', { name: '¿Marcar como vendido?' })).not.toBeInTheDocument();
});

it('si la red falla después del cobro, relee y muestra vendido sin repetir la confirmación', async () => {
  const { moderador, id } = await abrir(conPagos);
  const confirmar = moderador.confirmarPago;
  const intento = vi.spyOn(moderador, 'confirmarPago').mockImplementationOnce(async (reservaId) => {
    expect(await confirmar(reservaId)).toEqual({ ok: true });
    throw Error('Se perdió la respuesta');
  });
  const leer = vi.spyOn(moderador, 'listaPagos');
  fireEvent.click(abrirConfirmacion());
  expect(await screen.findByText('Guitarra criolla con funda se marcó como vendido.')).toBeVisible();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(leer).toHaveBeenCalledWith(id);
  expect(intento).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: /Ver reservas/ }));
  expect(within(listaPagos()).queryByRole('button', { name: /^Marcar vendido Guitarra/ })).not.toBeInTheDocument();
});

it('cierra las dos hojas y devuelve el foco al perder Vendido, incluso si el RPC lo detecta primero', async () => {
  const { cambiar, moderador } = await abrir(conPagos);
  const confirmar = abrirConfirmacion();
  vi.spyOn(moderador, 'confirmarPago').mockResolvedValueOnce(falloModeracion('RESERVA_NO_ENCONTRADA'));
  vi.spyOn(moderador, 'listaPagos').mockResolvedValueOnce(falloModeracion('LIVE_NO_ENCONTRADO'));
  fireEvent.click(confirmar);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByText('Ya no tenés permiso para: Marcar vendido.')).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Pagos para confirmar' })).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Estás ayudando/ })).toHaveFocus();
  await act(async () => { await cambiar(ambos); });
});

it('cierra sin confirmar al recibir la baja de Vendido mientras la confirmación está abierta', async () => {
  const { cambiar, moderador } = await abrir(conPagos);
  const confirmar = vi.spyOn(moderador, 'confirmarPago');
  abrirConfirmacion();
  await act(async () => { expect(await cambiar(ambos)).toEqual({ ok: true }); });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Pagos para confirmar' })).not.toBeInTheDocument();
  expect(screen.getByText('Ya no tenés permiso para: Marcar vendido.')).toBeVisible();
  expect(screen.getByRole('heading', { name: /Estás ayudando/ })).toHaveFocus();
  expect(confirmar).not.toHaveBeenCalled();
});

it('muestra carga, error y reintento sin salir de las reservas', async () => {
  let responder!: (r: ReturnType<typeof falloModeracion>) => void;
  const demorada = new Promise<ReturnType<typeof falloModeracion>>((resolve) => { responder = resolve; });
  await abrir(conPagos, (f) => { vi.spyOn(f, 'listaPagos').mockReturnValueOnce(demorada); });
  fireEvent.click(boton(/Ver reservas/));
  expect(within(listaPagos()).getByText('Cargando los pagos…')).toBeVisible();
  await act(async () => { responder(falloModeracion()); });
  expect(within(listaPagos()).getByRole('alert')).toHaveTextContent('No pudimos actualizar los pagos.');
  fireEvent.click(within(listaPagos()).getByRole('button', { name: 'Reintentar' }));
  expect(await within(listaPagos()).findByText('Avisó que pagó')).toBeVisible();
  expect(within(listaPagos()).queryByRole('alert')).not.toBeInTheDocument();
});

it('repasa pagos cada 10 s solo visible, sin cruzar lecturas ni cerrar la confirmación por una actualización normal', async () => {
  vi.useFakeTimers();
  const visibilidad = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  let fuente!: ReturnType<typeof crearModeracionMock>;
  const { id, cambiar } = await abrir(conPagos, (f) => { fuente = f; });
  await act(async () => {});
  abrirConfirmacion();
  const anterior = await fuente.listaPagos(id);
  if (!anterior.ok) throw Error(anterior.error);
  type Lista = Awaited<ReturnType<typeof fuente.listaPagos>>;
  let terminar!: (r: Lista) => void;
  const demorada = new Promise<Lista>((resolve) => { terminar = resolve; });
  const leer = vi.spyOn(fuente, 'listaPagos').mockReturnValueOnce(demorada);
  await act(async () => { await vi.advanceTimersByTimeAsync(9_999); });
  expect(leer).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(leer).toHaveBeenCalledTimes(1);
  visibilidad.mockReturnValue('hidden');
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(leer).toHaveBeenCalledTimes(1);
  visibilidad.mockReturnValue('visible');
  fireEvent(document, new Event('visibilitychange'));
  expect(leer).toHaveBeenCalledTimes(1);
  await act(async () => { terminar({ ok: true, pagos: [] }); });
  expect(leer).toHaveBeenCalledTimes(2);
  expect(confirmacion()).toBeVisible();
  leer.mockResolvedValueOnce({ ok: true, pagos: [] });
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(screen.queryByRole('dialog', { name: '¿Marcar como vendido?' })).not.toBeInTheDocument();
  expect(within(listaPagos()).getByText('Esta reserva ya no está disponible para confirmar.')).toBeVisible();
  await act(async () => { await cambiar(ambos); });
  leer.mockClear();
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(leer).not.toHaveBeenCalled();
});

it('la actividad distingue a Diego del vendedor y el permiso conserva su advertencia', async () => {
  const { vendedor, moderador, miembro, id } = await abrir(conPagos);
  cleanup();
  vi.spyOn(vendedor, 'gestion').mockResolvedValue({
    ...(await vendedor.gestion(id)),
    actividad: [miembro.usuario_id, 'muestra'].map((actor_id, i) => ({
      id: String(i), live_id: id, actor_id, accion: 'producto_vendido', created_at: '', moderador_id: null,
      invitacion_id: null, live_producto_id: String(i), producto_id: null, mensaje_id: null,
    })),
  });
  expect((await moderador.ayuda(id)).miembro?.puede_vendido).toBe(true);
  vi.mocked(crearModeracionMock).mockReturnValueOnce(vendedor);
  function Gestion() {
    const gestion = useGestionModeradores(id, null, true);
    return <GestionModeradores gestion={gestion} userId={null} cerrar={() => {}} abridor={null} />;
  }
  render(<Gestion />);
  expect(await screen.findByText('Diego M. marcó vendido un producto.')).toBeVisible();
  expect(screen.getByText('Marcaste vendido un producto.')).toBeVisible();
  fireEvent.click(screen.getByRole('checkbox', { name: /Marcar vendido/ }));
  expect(screen.getByText('No se deshace. La plata llega a tu cuenta. Dáselo solo a quien pueda comprobar el pago.')).toBeVisible();
  expect(screen.queryByText('Todavía no habilita la confirmación de pagos.')).not.toBeInTheDocument();
});
