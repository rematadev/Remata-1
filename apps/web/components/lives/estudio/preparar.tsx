'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ImagePlus, Plus, RefreshCw } from 'lucide-react';
import type { Live, ProductoLive } from '@/lib/lives/feed/types';
import { ListaOrdenable, secundario } from './lista-productos';
import type { Camara } from './use-camara';
import styles from './estudio.module.css';

type Props = {
  live: Live | null;
  productos: ProductoLive[];
  listaControles: Omit<React.ComponentProps<typeof ListaOrdenable>, 'productos' | 'primera'>;
  feedback: ReactNode;
  camara: Camara;
  vista: ReactNode;
  tags: ReactNode;
  ocupado: boolean;
  error: string;
  onSalir(titulo: string): void;
  onAgregar(tituloLive: string): void;
  onDescartar(): void;
  onModeradores?: (titulo: string, abridor: HTMLButtonElement) => void;
  cantidadModeradores?: number;
  onCargar(tituloLive: string): void;
};

function Selector({ etiqueta, lista, valor, onElegir }: {
  etiqueta: string;
  lista: MediaDeviceInfo[];
  valor?: string;
  onElegir(id: string): void;
}) {
  if (!lista.length) return null;
  return (
    <label className={styles.campo}>
      {etiqueta}
      <select value={valor ?? lista[0].deviceId} onChange={(e) => onElegir(e.target.value)}>
        {lista.map((d, i) => (
          <option key={d.deviceId} value={d.deviceId}>
            {d.label || `${etiqueta} ${i + 1}`}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Preparar({ live, productos, listaControles, feedback, camara, vista, tags, ocupado, error, onSalir, onAgregar, onDescartar, onCargar, onModeradores, cantidadModeradores }: Props) {
  const [escrito, setTitulo] = useState('');
  const titulo = live?.titulo ?? escrito;
  const [faltaTitulo, setFaltaTitulo] = useState<'producto' | 'moderadores' | null>(null);
  const campoTitulo = useRef<HTMLInputElement>(null);
  const cantidad = productos.length;
  const lista = camara.stream !== null && !camara.falta.video && !camara.falta.audio;

  // El botón fijo queda arriba del menú inferior, cuyo alto cambia según el teléfono.
  useEffect(() => {
    const menu = document.querySelector<HTMLElement>('[data-bottomnav]');
    if (!menu || typeof ResizeObserver === 'undefined') return;
    const medir = () => document.documentElement.style.setProperty('--nav-inferior', `${menu.offsetHeight}px`);
    const observador = new ResizeObserver(medir);
    observador.observe(menu);
    medir();
    return () => {
      observador.disconnect();
      document.documentElement.style.removeProperty('--nav-inferior');
    };
  }, []);

  // Agregar puede crear el live, y el título después no se cambia.
  function agregar(abrir: (titulo: string) => void, para: 'producto' | 'moderadores' = 'producto') {
    if (live || titulo.trim()) return abrir(titulo);
    setFaltaTitulo(para);
    campoTitulo.current?.focus();
  }

  return (
    <form
      className={styles.pagina}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!ocupado && lista) onSalir(titulo);
      }}
    >
      <header><p className="eyebrow">Antes de salir al aire</p><h1>Preparar live</h1></header>
      <section className={styles.configuracion} aria-label="Configuración del live">
        <div className={styles.previa}>
          {vista}
          <span className={`${styles.pill} ${styles.etiquetaPrevia}`}>Vista previa</span>
          {camara.camaras.length > 1 && (
            <button type="button" className={`${styles.ico} ${styles.girar}`} aria-label="Cambiar de cámara" onClick={camara.girar}>
              <RefreshCw aria-hidden="true" size={20} />
            </button>
          )}
        </div>
        <div className={styles.bloque}>
          <label className={styles.campo}>
            Título del live
            <input
              ref={campoTitulo}
              value={titulo}
              maxLength={80}
              readOnly={live !== null}
              aria-invalid={Boolean(faltaTitulo) || undefined}
              aria-describedby={faltaTitulo ? 'falta-titulo' : undefined}
              onChange={(e) => {
                setTitulo(e.target.value);
                setFaltaTitulo(null);
              }}
            />
          </label>
          {faltaTitulo && (
            <p id="falta-titulo" role="alert" className={styles.error}>
              {faltaTitulo === 'moderadores' ? 'Para invitar moderadores, primero poné el título del live.' : 'Antes de cargar un producto, poné el título del live: después no se puede cambiar.'}
            </p>
          )}
          {tags}
          <Selector etiqueta="Cámara" lista={camara.camaras} valor={camara.eleccion.camaraId} onElegir={(camaraId) => void camara.abrir({ camaraId })} />
          <Selector etiqueta="Micrófono" lista={camara.microfonos} valor={camara.eleccion.microfonoId} onElegir={(microfonoId) => void camara.abrir({ microfonoId })} />
          {live && (
            <>
              <p className={styles.meta}>Tu live ya está preparado con este título.</p>
              <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={ocupado} onClick={onDescartar}>
                Descartar este live
              </button>
            </>
          )}
        </div>
      </section>
      {onModeradores && <section className={styles.bloque} aria-label="Equipo del live">
        <button type="button" className={`${styles.btn} ${styles.pri}`} onClick={(e) => {
          const abridor = e.currentTarget;
          agregar((titulo) => onModeradores(titulo, abridor), 'moderadores');
        }}>Moderadores{cantidadModeradores ? ` · ${cantidadModeradores}` : ''}</button>
      </section>}
      <section className={styles.bloque} aria-labelledby="productos">
        <div className={styles.encabezado}>
          <h2 id="productos">Productos del live</h2>
          <span className={styles.meta}>{cantidad} {cantidad === 1 ? 'producto' : 'productos'}</span>
        </div>
        <p className={styles.meta}>Ordenalos como los vas a mostrar. Podés sumar más en el live.</p>
        <div className={styles.accionesLista}>
          <button type="button" className={secundario} disabled={ocupado} aria-label="Agregar del catálogo" onClick={() => agregar(onAgregar)}>
            <Plus aria-hidden="true" size={18} /> Del catálogo
          </button>
          <button type="button" className={secundario} disabled={ocupado} onClick={() => agregar(onCargar)}>
            <ImagePlus aria-hidden="true" size={18} /> Cargar nuevo
          </button>
        </div>
        {feedback}
        {cantidad ? <ListaOrdenable productos={productos} primera="Sale primero" {...listaControles} /> :
          <div className={styles.aviso}><b>Todavía no hay productos.</b><p>Agregá uno de tu catálogo o cargá uno nuevo para armar la lista.</p></div>}
      </section>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.pie}>
        <button type="submit" className={`${styles.btn} ${styles.pri}`} disabled={!lista || ocupado}>
          {ocupado
            ? 'Conectando el video…'
            : cantidad
              ? `Salir en vivo con ${cantidad} ${cantidad === 1 ? 'producto' : 'productos'}`
              : 'Salir en vivo sin productos'}
        </button>
      </div>
    </form>
  );
}
