'use client';

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type FormEvent, type RefObject } from 'react';
import { Camera, ImagePlus, Video } from 'lucide-react';
import { Hoja } from '@/components/lives/feed/hoja';
import { rutaDeFoto, uuid } from '@/lib/lives/carga-rapida/foto';
import { validarFormulario, type Campo, type DatosProducto, type Errores } from '@/lib/lives/carga-rapida/formulario';
import { capturarCuadro, prepararArchivo, type FotoPreparada } from '@/lib/lives/carga-rapida/imagen';
import { crearServicios, type ServiciosCarga } from '@/lib/lives/carga-rapida/servicios';
import type { Resultado } from '@/lib/lives/estudio/types';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import styles from './carga-rapida.module.css';

export type ProductoCreado = DatosProducto & { liveId: string; productoId: string; liveProductoId: string };

export type CargaRapidaProps = {
  /** null solo en modo de muestra. */
  userId: string | null;
  /** Con el live al aire no se abre la cámara del teléfono: le sacaría la cámara a la transmisión. */
  alAire: boolean;
  /** La cámara del estudio, para sacar la foto sin salir de la página. */
  stream: MediaStream | null;
  girarCamara?(): void;
  /** El live abierto, creándolo si hace falta. Tiene que poder repetirse sin crear otro. */
  obtenerLiveId(): Promise<Resultado>;
  mostrar?(liveId: string, liveProductoId: string): Promise<Resultado>;
  /** Carga para el vendedor, sin controles de su transmisión. */
  vendedorModerado?: string;
  hoja?: typeof Hoja;
  abridor?: HTMLElement | null;
  alternativa?: ComponentProps<typeof Hoja>['alternativa'];
  /** El producto ya está en el live. No cierres el diálogo acá: de eso avisa onCerrar. */
  onCreado(producto: ProductoCreado): void;
  onCerrar(): void;
  servicios?: ServiciosCarga | null;
};

type Fase =
  | { tipo: 'formulario' }
  | { tipo: 'repetida' }
  | { tipo: 'sin_mostrar'; liveId: string; liveProductoId: string; error: string };

const LIMITE_SUBIDA_MS = 60_000;
const LIMITE_CREAR_MS = 25_000;
const LIMITE_FOTO_MS = 20_000;
const ESPERAR_FOTO = 'Esperá un momento: estamos preparando la foto.';
const SIN_GUARDAR = 'No se guardó: se cortó la conexión antes de terminar. Tocá Guardar en la lista para intentar de nuevo.';
const INCIERTO =
  'No sabemos si se guardó. Tocá Guardar en la lista otra vez: no se duplica. Si preferís cerrar, revisá los productos del live antes de cargarlo de nuevo.';
const CAMPO_DE_CODIGO: Record<string, Campo> = {
  TITULO_INVALIDO: 'titulo',
  DESCRIPCION_INVALIDA: 'descripcion',
  PRECIO_INVALIDO: 'precio',
  CONDICION_INVALIDA: 'condicion',
  FOTO_INVALIDA: 'foto',
};

export function CargaRapida({ servicios: dados, ...props }: CargaRapidaProps) {
  const [servicios] = useState(() => (dados === undefined ? crearServicios() : dados));
  if (!servicios) {
    const Shell = props.hoja ?? Hoja;
    return (
      <Shell titulo="Carga rápida" etiquetaCerrar="Cerrar" onCerrar={props.onCerrar} abridor={props.abridor} alternativa={props.alternativa}>
        <p role="alert">No pudimos abrir la carga rápida. Probá de nuevo en un rato.</p>
      </Shell>
    );
  }
  return <Formulario servicios={servicios} {...props} />;
}

function Formulario({
  userId, alAire, stream, girarCamara, obtenerLiveId, mostrar, vendedorModerado, hoja: Shell = Hoja,
  abridor, alternativa, onCreado, onCerrar, servicios,
}: Omit<CargaRapidaProps, 'servicios'> & { servicios: ServiciosCarga }) {
  const delModerador = vendedorModerado !== undefined;
  const permiteMostrar = alAire && !delModerador && Boolean(mostrar);
  const camaraPropia = !alAire || delModerador;
  const id = useId();
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [precio, setPrecio] = useState('');
  const [condicion, setCondicion] = useState('');
  const [foto, setFoto] = useState<Blob | null>(null);
  const [vista, setVista] = useState('');
  const [errores, setErrores] = useState<Errores>({});
  const [mensaje, setMensaje] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [capturando, setCapturando] = useState(false);
  const [fase, setFase] = useState<Fase>({ tipo: 'formulario' });

  // Lo que se repite al reintentar, para que una respuesta perdida no cree dos productos.
  const [solicitudId] = useState(uuid);
  const liveRef = useRef<string | null>(null);
  const subida = useRef<{ ruta: string; hecha: boolean } | null>(null);
  const ocupado = useRef(false);
  const turnoFoto = useRef(0);
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; ++turnoFoto.current; };
  }, []);
  /** Ya se pidió crear el producto alguna vez: sin respuesta, puede haber quedado guardado. */
  const pedido = useRef(false);

  const contenido = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const camaraInput = useRef<HTMLInputElement>(null);
  const galeriaInput = useRef<HTMLInputElement>(null);
  const botonFoto = useRef<HTMLButtonElement>(null);
  const botonVideo = useRef<HTMLButtonElement | null>(null);
  const botonCapturar = useRef<HTMLButtonElement>(null);
  const tituloRef = useRef<HTMLInputElement>(null);
  const descripcionRef = useRef<HTMLTextAreaElement>(null);
  const precioRef = useRef<HTMLInputElement>(null);
  const condicionRef = useRef<HTMLSelectElement>(null);
  const campos: Record<Campo, RefObject<HTMLElement | null>> = {
    foto: botonFoto,
    titulo: tituloRef,
    descripcion: descripcionRef,
    precio: precioRef,
    condicion: condicionRef,
  };

  useEffect(() => {
    if (!foto) return;
    const url = URL.createObjectURL(foto);
    setVista(url);
    return () => URL.revokeObjectURL(url);
  }, [foto]);

  const verCamara = capturando && stream !== null;
  useEffect(() => {
    if (verCamara && video.current) video.current.srcObject = stream;
  }, [verCamara, stream]);

  // Antes que la Hoja, que si ve el foco perdido lo manda al botón de cerrar.
  const estabaViendo = useRef(false);
  useLayoutEffect(() => {
    if (verCamara) botonCapturar.current?.focus();
    else if (estabaViendo.current) botonVideo.current?.focus();
    estabaViendo.current = verCamara;
  }, [verCamara]);

  // Un segundo Escape cierra el <dialog> aunque se haya cancelado el primero.
  useEffect(() => {
    if (!enviando) return;
    const frenar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') e.preventDefault();
    };
    document.addEventListener('keydown', frenar, true);
    return () => document.removeEventListener('keydown', frenar, true);
  }, [enviando]);

  // El teclado del teléfono tapa la parte de abajo sin achicar la página: la hoja sube.
  useEffect(() => {
    const visible = window.visualViewport;
    const dialogo = contenido.current?.closest('dialog');
    if (!visible || !dialogo) return;
    const ajustar = () => {
      const tapado = Math.max(0, window.innerHeight - visible.height - visible.offsetTop);
      const hayTeclado = tapado > 1;
      dialogo.style.marginBottom = hayTeclado ? `${tapado}px` : '';
      dialogo.style.maxHeight = hayTeclado ? `${visible.height - 8}px` : '';
      if (hayTeclado && dialogo.contains(document.activeElement)) document.activeElement?.scrollIntoView?.({ block: 'nearest' });
    };
    ajustar();
    visible.addEventListener('resize', ajustar);
    visible.addEventListener('scroll', ajustar);
    return () => {
      visible.removeEventListener('resize', ajustar);
      visible.removeEventListener('scroll', ajustar);
    };
  }, []);

  function marcar(nuevos: Errores) {
    setErrores(nuevos);
    const primero = (['foto', 'titulo', 'descripcion', 'precio', 'condicion'] as const).find((c) => nuevos[c]);
    if (primero) (primero === 'foto' && verCamara ? botonCapturar : campos[primero]).current?.focus();
  }

  const corregir = (campo: Campo) => setErrores((e) => ({ ...e, [campo]: undefined }));

  async function ponerFoto(preparar: () => Promise<FotoPreparada>) {
    if (ocupado.current) return;
    const turno = ++turnoFoto.current;
    setProcesando(true);
    corregir('foto');
    let salida: FotoPreparada;
    try {
      salida = await conLimite(preparar(), LIMITE_FOTO_MS);
    } catch (e) {
      console.error('carga rápida: no se pudo preparar la foto', e);
      salida = { ok: false, error: 'No pudimos preparar la foto. Probá de nuevo o elegí otra.' };
    }
    if (turno !== turnoFoto.current) return;
    setProcesando(false);
    setMensaje((m) => (m === ESPERAR_FOTO ? '' : m));
    if (!salida.ok) return setErrores((e) => ({ ...e, foto: salida.error }));
    subida.current = null;
    setFoto(salida.foto);
    setCapturando(false);
  }

  function elegirArchivo(input: HTMLInputElement) {
    const archivo = input.files?.[0];
    // Vacía el campo para que se pueda volver a elegir el mismo archivo.
    input.value = '';
    if (archivo) void ponerFoto(() => prepararArchivo(archivo));
  }

  async function mostrarProducto(liveId: string, liveProductoId: string): Promise<boolean> {
    if (!permiteMostrar || !mostrar) return false;
    let error = 'Revisá tu conexión.';
    try {
      const salida = await conLimite(mostrar(liveId, liveProductoId));
      if (salida.ok) return true;
      error = salida.error;
    } catch (e) {
      console.error('carga rápida: no se pudo mostrar el producto', e);
    }
    setFase({ tipo: 'sin_mostrar', liveId, liveProductoId, error });
    return false;
  }

  /** Un solo pedido a la vez; si termina bien queda trabado porque el diálogo se cierra. */
  async function unaVez(hacer: () => Promise<boolean>) {
    if (ocupado.current) return;
    ocupado.current = true;
    setEnviando(true);
    setMensaje('');
    let listo = false;
    try {
      listo = await hacer();
    } catch (e) {
      console.error('carga rápida: no se pudo guardar', e);
      setMensaje(pedido.current ? INCIERTO : SIN_GUARDAR);
    }
    setEnviando(false);
    if (listo) return onCerrar();
    ocupado.current = false;
  }

  function guardar(mostrarlo: boolean) {
    if (ocupado.current) return;
    if (procesando) return setMensaje(ESPERAR_FOTO);
    const revisado = validarFormulario({ titulo, descripcion, precio, condicion, hayFoto: foto !== null, requiereDescripcion: delModerador });
    if (!revisado.ok) return marcar(revisado.errores);
    if (!foto) return;
    setErrores({});
    setCapturando(false);
    void unaVez(async () => {
      if (!liveRef.current) {
        const live = await conLimite(obtenerLiveId());
        if (!live.ok || !live.id) {
          setMensaje(live.ok ? 'No pudimos abrir tu live. Intentá de nuevo.' : live.error);
          return false;
        }
        liveRef.current = live.id;
      }
      if (!montado.current) return false;
      const liveId = liveRef.current;
      const ruta = subida.current?.ruta ?? rutaDeFoto(userId ?? 'muestra', foto);
      if (!ruta) {
        marcar({ foto: 'No pudimos usar esta foto. Elegí otra.' });
        return false;
      }
      subida.current ??= { ruta, hecha: false };
      if (!subida.current.hecha) {
        const salida = await conLimite(servicios.subir(ruta, foto), LIMITE_SUBIDA_MS);
        if (!salida.ok) {
          setMensaje(salida.error);
          return false;
        }
        subida.current.hecha = true;
      }
      if (!montado.current) return false;
      pedido.current = true;
      const salida = await conLimite(
        servicios.crear({ liveId, solicitudId, ...revisado.datos, fotoRuta: ruta }),
        LIMITE_CREAR_MS,
      );
      if (!montado.current) return false;
      if (!salida.ok) {
        const campo = CAMPO_DE_CODIGO[salida.codigo];
        if (salida.codigo === 'FOTO_INVALIDA') {
          subida.current = null;
          marcar({ foto: `${salida.error} Tocá Guardar en la lista para subirla otra vez, o elegí otra.` });
        } else if (campo) marcar({ [campo]: salida.error });
        else if (salida.codigo === 'SOLICITUD_REUSADA') setFase({ tipo: 'repetida' });
        else setMensaje(salida.codigo === 'ERROR' ? INCIERTO : salida.error);
        return false;
      }
      const { productoId, liveProductoId } = salida;
      onCreado({ liveId, productoId, liveProductoId, ...revisado.datos });
      return mostrarlo ? mostrarProducto(liveId, liveProductoId) : true;
    });
  }

  const cerrar = () => {
    if (!ocupado.current) onCerrar();
  };

  const error = (campo: Campo) =>
    errores[campo] && (
      <p id={`${id}-${campo}`} className={styles.error} role={campo === 'foto' ? 'alert' : undefined}>
        {errores[campo]}
      </p>
    );
  const aria = (campo: Campo) => ({
    'aria-invalid': errores[campo] ? true : undefined,
    'aria-describedby': errores[campo] ? `${id}-${campo}` : undefined,
  });
  const secundario = `${styles.btn} ${styles.sec}`;
  // El error de la foto y el foco van al primer botón de foto que haya.
  const primeroDeFoto = camaraPropia ? 'camara' : stream ? 'video' : 'galeria';
  const fotoPrimero = (cual: typeof primeroDeFoto) => (cual === primeroDeFoto ? { ref: botonFoto, ...aria('foto') } : {});
  const delVideo = (boton: HTMLButtonElement | null) => {
    botonVideo.current = boton;
    if (primeroDeFoto === 'video') botonFoto.current = boton;
  };

  return (
    <Shell titulo={delModerador ? 'Cargar nuevo' : 'Carga rápida'} etiquetaCerrar="Cerrar" onCerrar={cerrar} abridor={abridor} alternativa={alternativa}>
      <div ref={contenido} className={styles.carga}>
        {fase.tipo === 'repetida' && (
          <>
            <p role="alert" className={styles.aviso}>
              Este producto ya quedó guardado en un intento anterior, con los datos de ese momento. Revisalo en los productos del live.
            </p>
            <button type="button" autoFocus className={`${styles.btn} ${styles.pri}`} onClick={onCerrar}>
              Volver al live
            </button>
          </>
        )}
        {fase.tipo === 'sin_mostrar' && (
          <>
            <p role="alert" className={styles.aviso}>
              El producto se guardó, pero no pudimos mostrarlo. {fase.error}
            </p>
            <button
              type="button"
              autoFocus
              className={`${styles.btn} ${styles.pri}`}
              aria-disabled={enviando}
              onClick={() => void unaVez(() => mostrarProducto(fase.liveId, fase.liveProductoId))}
            >
              Mostrar de nuevo
            </button>
            <button type="button" className={secundario} onClick={cerrar}>
              Volver sin mostrar
            </button>
          </>
        )}
        {fase.tipo === 'formulario' && (
          <form
            className={styles.form}
            noValidate
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              guardar(false);
            }}
          >
            <div className={styles.bloque} role="group" aria-label="Foto">
              {verCamara ? (
                <Fragment key="visor">
                  <video ref={video} className={styles.visor} autoPlay muted playsInline aria-label="Cámara del live" />
                  <div className={styles.dos}>
                    <button
                      ref={botonCapturar}
                      type="button"
                      className={`${styles.btn} ${styles.pri}`}
                      onClick={() => {
                        const actual = video.current;
                        if (actual) void ponerFoto(() => capturarCuadro(actual));
                      }}
                    >
                      Capturar
                    </button>
                    {girarCamara && (
                      <button type="button" className={secundario} onClick={girarCamara}>
                        Cambiar de cámara
                      </button>
                    )}
                    <button type="button" className={secundario} onClick={() => setCapturando(false)}>
                      Cancelar
                    </button>
                  </div>
                </Fragment>
              ) : (
                <Fragment key="foto">
                  {foto && vista && <img className={styles.previa} src={vista} alt="Foto del producto" />}
                  <div className={styles.dos}>
                    {camaraPropia && (
                      <button {...fotoPrimero('camara')} type="button" className={secundario} onClick={() => camaraInput.current?.click()}>
                        <Camera aria-hidden="true" size={20} /> Tomar una foto
                      </button>
                    )}
                    {!delModerador && stream && (
                      <button {...(primeroDeFoto === 'video' ? aria('foto') : {})} ref={delVideo} type="button" className={secundario} onClick={() => setCapturando(true)}>
                        <Video aria-hidden="true" size={20} /> {alAire ? 'Sacar foto con la cámara del live' : 'Sacar foto de la vista previa'}
                      </button>
                    )}
                    <button {...fotoPrimero('galeria')} type="button" className={secundario} onClick={() => galeriaInput.current?.click()}>
                      <ImagePlus aria-hidden="true" size={20} /> Elegir de la galería
                    </button>
                  </div>
                </Fragment>
              )}
              {delModerador && <p className={styles.meta}>El producto queda a nombre de {vendedorModerado}.</p>}
              {alAire && !delModerador && (
                <p className={styles.meta}>
                  Si abrís la galería, tu video puede cortarse unos segundos. No elijas “Cámara” desde ahí: le quitaría la cámara al live.
                </p>
              )}
              {camaraPropia && (
                <input ref={camaraInput} type="file" accept="image/*" capture="environment" hidden aria-label="Foto con la cámara del teléfono" onChange={(e) => elegirArchivo(e.target)} />
              )}
              <input ref={galeriaInput} type="file" accept="image/*" hidden aria-label="Foto de la galería" onChange={(e) => elegirArchivo(e.target)} />
              <p role="status" className={styles.meta}>{procesando ? 'Preparando la foto…' : ''}</p>
              {error('foto')}
            </div>
            <div className={styles.bloque}>
              <label className={styles.campo}>
                Título
                <input ref={tituloRef} value={titulo} readOnly={enviando} autoComplete="off" enterKeyHint="next" {...aria('titulo')} onChange={(e) => { setTitulo(e.target.value); corregir('titulo'); }} />
              </label>
              {error('titulo')}
            </div>
            <div className={styles.bloque}>
              <label className={styles.campo}>
                {delModerador ? 'Descripción' : 'Descripción (opcional)'}
                <textarea ref={descripcionRef} rows={3} value={descripcion} readOnly={enviando} {...aria('descripcion')} onChange={(e) => { setDescripcion(e.target.value); corregir('descripcion'); }} />
              </label>
              {error('descripcion')}
            </div>
            <div className={styles.bloque}>
              <label className={styles.campo}>
                Precio en bolivianos
                <input ref={precioRef} value={precio} readOnly={enviando} inputMode="decimal" autoComplete="off" {...aria('precio')} onChange={(e) => { setPrecio(e.target.value); corregir('precio'); }} />
              </label>
              {error('precio')}
            </div>
            <div className={styles.bloque}>
              <label className={styles.campo}>
                Condición
                <select ref={condicionRef} value={condicion} aria-disabled={enviando} {...aria('condicion')} onChange={(e) => { if (enviando) return; setCondicion(e.target.value); corregir('condicion'); }}>
                  <option value="" disabled>Elegí una</option>
                  {Object.entries(CONDICION_LABELS).map(([valor, etiqueta]) => (
                    <option key={valor} value={valor}>{etiqueta}</option>
                  ))}
                </select>
              </label>
              {error('condicion')}
            </div>
            <div className={styles.pie}>
              {mensaje && <p role="alert" className={styles.error}>{mensaje}</p>}
              <p role="status" className={enviando ? styles.meta : styles.sr}>{enviando ? 'Guardando… no cierres esta ventana.' : ''}</p>
              <div className={styles.dos}>
                <button type="submit" className={`${styles.btn} ${styles.pri}`} aria-disabled={enviando}>
                  Guardar en la lista
                </button>
                {permiteMostrar && (
                  <button type="button" className={secundario} aria-disabled={enviando} onClick={() => guardar(true)}>
                    Guardar y mostrar
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </Shell>
  );
}
