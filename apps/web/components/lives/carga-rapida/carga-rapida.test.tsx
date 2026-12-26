import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServiciosCarga } from '@/lib/lives/carga-rapida/servicios';
import { CargaRapida, type CargaRapidaProps } from './carga-rapida';

vi.mock('@/lib/lives/carga-rapida/actions', () => ({ crearProductoLive: vi.fn() }));
const imagen = vi.hoisted(() => ({ prepararArchivo: vi.fn(), capturarCuadro: vi.fn() }));
vi.mock('@/lib/lives/carga-rapida/imagen', () => imagen);

const USUARIO = '22222222-2222-4222-8222-222222222222';
const PROCESADA = new Blob(['procesada'], { type: 'image/jpeg' });
const original = new File(['original con gps'], 'IMG_1.jpg', { type: 'image/jpeg' });

const servicios = {
  subir: vi.fn<ServiciosCarga['subir']>(),
  crear: vi.fn<ServiciosCarga['crear']>(),
};
const obtenerLiveId = vi.fn<CargaRapidaProps['obtenerLiveId']>();
const mostrar = vi.fn<NonNullable<CargaRapidaProps['mostrar']>>();
const onCreado = vi.fn();
const onCerrar = vi.fn();

function montar(cambios: Partial<CargaRapidaProps> = {}) {
  return render(
    <CargaRapida
      userId={USUARIO}
      alAire={false}
      stream={null}
      servicios={servicios}
      obtenerLiveId={obtenerLiveId}
      mostrar={mostrar}
      onCreado={onCreado}
      onCerrar={onCerrar}
      {...cambios}
    />,
  );
}

const titulo = () => screen.getByLabelText('Título');
const precio = () => screen.getByLabelText('Precio en bolivianos');
const condicion = () => screen.getByLabelText('Condición') as HTMLSelectElement;
const galeria = () => screen.getByLabelText('Foto de la galería');
const boton = (name: string) => screen.getByRole('button', { name });
const tocar = async (name: string) => act(async () => void fireEvent.click(boton(name)));
const elegir = async (archivo = original) => act(async () => void fireEvent.change(galeria(), { target: { files: [archivo] } }));

async function llenar() {
  await elegir();
  fireEvent.change(titulo(), { target: { value: 'Florero de cerámica' } });
  fireEvent.change(precio(), { target: { value: '80' } });
  fireEvent.change(condicion(), { target: { value: 'buen_estado' } });
}

beforeEach(() => {
  let n = 0;
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => `blob:${++n}`), revokeObjectURL: vi.fn() }));
  imagen.prepararArchivo.mockReset().mockResolvedValue({ ok: true, foto: PROCESADA });
  imagen.capturarCuadro.mockReset().mockResolvedValue({ ok: true, foto: PROCESADA });
  servicios.subir.mockReset().mockResolvedValue({ ok: true });
  servicios.crear.mockReset().mockResolvedValue({ ok: true, productoId: 'p1', liveProductoId: 'lp1' });
  obtenerLiveId.mockReset().mockResolvedValue({ ok: true, id: 'live-1' });
  mostrar.mockReset().mockResolvedValue({ ok: true });
  onCreado.mockReset();
  onCerrar.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('formulario', () => {
  it('es un diálogo sin condición elegida de antemano', () => {
    montar();
    expect(screen.getByRole('dialog', { name: 'Carga rápida' })).toBeInTheDocument();
    expect(condicion().value).toBe('');
    expect(screen.queryByRole('button', { name: 'Guardar y mostrar' })).not.toBeInTheDocument();
  });

  it('muestra cada error junto a su campo y enfoca el primero, sin enviar', async () => {
    montar();
    await tocar('Guardar en la lista');
    expect(screen.getByText('Falta la foto del producto.')).toBeInTheDocument();
    expect(titulo()).toHaveAccessibleDescription('El título tiene que tener entre 5 y 120 caracteres.');
    expect(precio()).toHaveAccessibleDescription('Ingresá un precio válido, de al menos 1.');
    expect(condicion()).toHaveAccessibleDescription('Elegí la condición del producto.');
    expect(condicion()).toHaveAttribute('aria-invalid', 'true');
    expect(boton('Tomar una foto')).toHaveFocus();
    expect(obtenerLiveId).not.toHaveBeenCalled();
    expect(servicios.subir).not.toHaveBeenCalled();
  });

  it('con la foto puesta enfoca el título', async () => {
    montar();
    await elegir();
    await tocar('Guardar en la lista');
    expect(titulo()).toHaveFocus();
  });
});

describe('foto', () => {
  it('el moderador sube a su carpeta, puede no describirlo y no puede mostrar al guardar', async () => {
    montar({ alAire: true, vendedorModerado: 'Valeria' });
    expect(screen.getByText('El producto queda a nombre de Valeria.')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Guardar y mostrar/ })).not.toBeInTheDocument();
    await llenar();
    const descripcion = screen.getByLabelText('Descripción (opcional)');
    fireEvent.change(descripcion, { target: { value: 'Corta' } });
    await tocar('Guardar en la lista');
    expect(descripcion).toHaveFocus();
    expect(servicios.subir).not.toHaveBeenCalled();
    fireEvent.change(descripcion, { target: { value: '' } });
    await tocar('Guardar en la lista');
    expect(servicios.subir).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${USUARIO}/[0-9a-f-]{36}\\.jpg$`)), PROCESADA);
    expect(servicios.crear).toHaveBeenCalledWith(expect.objectContaining({ liveId: 'live-1', descripcion: undefined, fotoRuta: servicios.subir.mock.calls[0][0] }));
    expect(mostrar).not.toHaveBeenCalled();
    expect(onCerrar).toHaveBeenCalledOnce();
  });
  it('sube la versión procesada, nunca el original, y muestra la vista previa', async () => {
    montar();
    await llenar();
    expect(imagen.prepararArchivo).toHaveBeenCalledWith(original);
    expect(screen.getByRole('img', { name: 'Foto del producto' })).toHaveAttribute('src', 'blob:1');
    await tocar('Guardar en la lista');
    expect(servicios.subir).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^${USUARIO}/[0-9a-f-]{36}\\.jpg$`)), PROCESADA);
  });

  it('si no se puede leer lo dice y no sube nada', async () => {
    imagen.prepararArchivo.mockResolvedValue({ ok: false, error: 'Tu navegador no puede leer esta foto.' });
    montar();
    await llenar();
    expect(screen.getByRole('alert')).toHaveTextContent('Tu navegador no puede leer esta foto.');
    expect(screen.queryByRole('img', { name: 'Foto del producto' })).not.toBeInTheDocument();
    await tocar('Guardar en la lista');
    expect(servicios.subir).not.toHaveBeenCalled();
  });

  it('antes del live ofrece cámara del teléfono y galería', () => {
    montar();
    expect(screen.getByLabelText('Foto con la cámara del teléfono')).toHaveAttribute('capture', 'environment');
    expect(galeria()).not.toHaveAttribute('capture');
    expect(galeria()).toHaveAttribute('accept', 'image/*');
  });

  it('al aire no abre la cámara del teléfono, avisa sobre la galería y captura del video', async () => {
    const girarCamara = vi.fn();
    montar({ alAire: true, stream: {} as MediaStream, girarCamara });
    expect(screen.queryByLabelText('Foto con la cámara del teléfono')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tomar una foto' })).not.toBeInTheDocument();
    expect(screen.getByText(/tu video puede cortarse/)).toBeInTheDocument();
    await tocar('Sacar foto con la cámara del live');
    const video = screen.getByLabelText('Cámara del live') as HTMLVideoElement;
    expect(video.muted).toBe(true);
    await tocar('Cambiar de cámara');
    expect(girarCamara).toHaveBeenCalled();
    await tocar('Capturar');
    expect(imagen.capturarCuadro).toHaveBeenCalledWith(video);
    expect(screen.getByRole('img', { name: 'Foto del producto' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Cámara del live')).not.toBeInTheDocument();
  });
  it('el foco entra al visor y vuelve al botón de la foto al capturar o cancelar', async () => {
    montar({ alAire: true, stream: {} as MediaStream });
    for (const salida of ['Capturar', 'Cancelar']) {
      await tocar('Sacar foto con la cámara del live');
      expect(boton('Capturar')).toHaveFocus();
      await tocar(salida);
      expect(boton('Sacar foto con la cámara del live')).toHaveFocus();
    }
  });
});

describe('guardar', () => {
  it('sube, crea, avisa y cierra', async () => {
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    const ruta = servicios.subir.mock.calls[0][0];
    expect(servicios.crear).toHaveBeenCalledWith({
      liveId: 'live-1',
      solicitudId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      titulo: 'Florero de cerámica',
      precio: 80,
      condicion: 'buen_estado',
      fotoRuta: ruta,
    });
    expect(onCreado).toHaveBeenCalledWith({
      liveId: 'live-1', productoId: 'p1', liveProductoId: 'lp1', titulo: 'Florero de cerámica', precio: 80, condicion: 'buen_estado',
    });
    expect(onCerrar).toHaveBeenCalledTimes(1);
    expect(mostrar).not.toHaveBeenCalled();
  });

  it('dos toques mandan un solo pedido y no deja cerrar mientras tanto', async () => {
    let soltar = () => {};
    servicios.subir.mockReturnValue(new Promise((r) => (soltar = () => r({ ok: true }))));
    montar({ alAire: true });
    await llenar();
    await act(async () => {
      fireEvent.click(boton('Guardar en la lista'));
      fireEvent.click(boton('Guardar en la lista'));
      fireEvent.click(boton('Guardar y mostrar'));
    });
    await tocar('Cerrar');
    expect(onCerrar).not.toHaveBeenCalled();
    expect(fireEvent.keyDown(titulo(), { key: 'Escape' })).toBe(false);
    await act(async () => soltar());
    expect(obtenerLiveId).toHaveBeenCalledTimes(1);
    expect(servicios.subir).toHaveBeenCalledTimes(1);
    expect(servicios.crear).toHaveBeenCalledTimes(1);
    expect(mostrar).not.toHaveBeenCalled();
  });

  it('mientras guarda no cambia la foto que se está subiendo', async () => {
    let terminar: (r: { ok: true }) => void = () => {};
    servicios.subir.mockReturnValue(new Promise((listo) => { terminar = listo; }));
    montar({ alAire: true, stream: {} as MediaStream });
    await llenar();
    await tocar('Guardar en la lista');
    await tocar('Sacar foto con la cámara del live');
    await tocar('Capturar');
    expect(imagen.capturarCuadro).not.toHaveBeenCalled();
    await act(async () => terminar({ ok: true }));
    expect(servicios.crear).toHaveBeenCalledOnce();
    expect(onCerrar).toHaveBeenCalledOnce();
  });

  it('si no hay live lo dice y no sube', async () => {
    obtenerLiveId.mockResolvedValue({ ok: false, codigo: null, error: 'Primero poné un título al live.' });
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    expect(screen.getByRole('alert')).toHaveTextContent('Primero poné un título al live.');
    expect(servicios.subir).not.toHaveBeenCalled();
  });

  it('si se pierde la respuesta reintenta con la misma solicitud, ruta y live, y conserva lo escrito', async () => {
    servicios.crear.mockRejectedValueOnce(new Error('red'));
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    expect(screen.getByRole('alert')).toHaveTextContent('no se duplica');
    expect(titulo()).toHaveValue('Florero de cerámica');
    expect(precio()).toHaveValue('80');
    expect(condicion().value).toBe('buen_estado');
    expect(screen.getByRole('img', { name: 'Foto del producto' })).toBeInTheDocument();
    await tocar('Guardar en la lista');
    expect(servicios.crear.mock.calls[1][0]).toEqual(servicios.crear.mock.calls[0][0]);
    expect(servicios.subir).toHaveBeenCalledTimes(1);
    expect(obtenerLiveId).toHaveBeenCalledTimes(1);
    expect(onCreado).toHaveBeenCalledTimes(1);
  });

  it('si la subida falla reintenta a la misma ruta', async () => {
    servicios.subir.mockResolvedValueOnce({ ok: false, error: 'No pudimos subir la foto. Intentá de nuevo.' });
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos subir la foto.');
    expect(servicios.crear).not.toHaveBeenCalled();
    await tocar('Guardar en la lista');
    expect(servicios.subir.mock.calls[1][0]).toBe(servicios.subir.mock.calls[0][0]);
  });

  it('una respuesta que no llega se abandona y se puede reintentar', async () => {
    vi.useFakeTimers();
    servicios.crear.mockReturnValueOnce(new Promise(() => {}));
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(screen.getByRole('alert')).toHaveTextContent('no se duplica');
  });

  it('si la subida no llega a terminar no dice que quizás se guardó', async () => {
    servicios.subir.mockRejectedValueOnce(new Error('sin red'));
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    expect(screen.getByRole('alert')).toHaveTextContent('No se guardó');
    expect(servicios.crear).not.toHaveBeenCalled();
  });

  it('mientras guarda no cambia la condición', async () => {
    servicios.crear.mockReturnValueOnce(new Promise(() => {}));
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    fireEvent.change(condicion(), { target: { value: 'nuevo' } });
    expect(condicion()).toHaveValue('buen_estado');
  });

  it.each([
    ['falla', () => Promise.reject(new Error('x'))],
    ['no termina', () => new Promise(() => {})],
  ])('si preparar la foto %s lo dice y deja elegir otra', async (_caso, preparar) => {
    vi.useFakeTimers();
    imagen.prepararArchivo.mockImplementationOnce(preparar);
    montar();
    await llenar();
    await act(async () => void vi.advanceTimersByTime(30_000));
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos preparar la foto');
    await elegir();
    await tocar('Guardar en la lista');
    expect(servicios.crear).toHaveBeenCalledTimes(1);
  });

  it('el pedido de esperar la foto se va cuando está lista', async () => {
    let listo!: (v: unknown) => void;
    imagen.prepararArchivo.mockReturnValueOnce(new Promise((r) => { listo = r; }));
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    expect(screen.getByRole('alert')).toHaveTextContent('Esperá un momento');
    await act(async () => listo({ ok: true, foto: PROCESADA }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('cambiar la foto sube a una ruta nueva', async () => {
    servicios.crear.mockResolvedValueOnce({ ok: false, codigo: 'ERROR', error: 'x' });
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    await elegir();
    await tocar('Guardar en la lista');
    expect(servicios.subir.mock.calls[1][0]).not.toBe(servicios.subir.mock.calls[0][0]);
  });

  it('foto rechazada: la vuelve a subir a otra ruta con la misma solicitud', async () => {
    servicios.crear.mockResolvedValueOnce({ ok: false, codigo: 'FOTO_INVALIDA', error: 'Volvé a subir la foto.' });
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    expect(screen.getByRole('alert')).toHaveTextContent('Volvé a subir la foto.');
    expect(boton('Tomar una foto')).toHaveFocus();
    await tocar('Guardar en la lista');
    const [[primera], [segunda]] = servicios.crear.mock.calls;
    expect(segunda.fotoRuta).not.toBe(primera.fotoRuta);
    expect(segunda.solicitudId).toBe(primera.solicitudId);
    expect(servicios.subir).toHaveBeenCalledTimes(2);
  });

  it('solicitud reusada: no deja volver a guardar, solo cerrar', async () => {
    servicios.crear.mockResolvedValue({ ok: false, codigo: 'SOLICITUD_REUSADA', error: 'x' });
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    expect(screen.getByRole('alert')).toHaveTextContent('ya quedó guardado');
    expect(screen.queryByRole('button', { name: 'Guardar en la lista' })).not.toBeInTheDocument();
    expect(boton('Volver al live')).toHaveFocus();
    await tocar('Volver al live');
    expect(onCerrar).toHaveBeenCalled();
    expect(onCreado).not.toHaveBeenCalled();
  });

  it('un error de campo del servidor va al campo', async () => {
    servicios.crear.mockResolvedValue({ ok: false, codigo: 'TITULO_INVALIDO', error: 'El título no sirve.' });
    montar();
    await llenar();
    await tocar('Guardar en la lista');
    expect(titulo()).toHaveAccessibleDescription('El título no sirve.');
    expect(titulo()).toHaveFocus();
  });
});

describe('guardar y mostrar', () => {
  it('muestra el producto creado y cierra', async () => {
    montar({ alAire: true });
    await llenar();
    await tocar('Guardar y mostrar');
    expect(mostrar).toHaveBeenCalledWith('live-1', 'lp1');
    expect(onCerrar).toHaveBeenCalled();
  });

  it('si falla mostrar dice que se guardó y no lo vuelve a crear', async () => {
    mostrar.mockResolvedValueOnce({ ok: false, codigo: 'ESTADO_LIVE', error: 'Este live ya finalizó.' });
    montar({ alAire: true });
    await llenar();
    await tocar('Guardar y mostrar');
    expect(screen.getByRole('alert')).toHaveTextContent('El producto se guardó, pero no pudimos mostrarlo. Este live ya finalizó.');
    expect(onCreado).toHaveBeenCalledTimes(1);
    expect(onCerrar).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Guardar y mostrar' })).not.toBeInTheDocument();
    await tocar('Mostrar de nuevo');
    expect(mostrar).toHaveBeenCalledTimes(2);
    expect(servicios.crear).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(onCerrar).toHaveBeenCalled());
  });

  it('si mostrar lanza un error, igual', async () => {
    mostrar.mockRejectedValue(new Error('red'));
    montar({ alAire: true });
    await llenar();
    await tocar('Guardar y mostrar');
    expect(screen.getByRole('alert')).toHaveTextContent('El producto se guardó');
  });
});

describe('sin Supabase', () => {
  it('en producción avisa y no ofrece el formulario', () => {
    montar({ servicios: null });
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos abrir la carga rápida.');
    expect(screen.queryByRole('button', { name: 'Guardar en la lista' })).not.toBeInTheDocument();
  });
});
