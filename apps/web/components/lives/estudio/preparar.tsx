'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Plus, RefreshCw } from 'lucide-react';
import type { Eleccion } from '@/lib/lives/estudio/salir';
import type { Live, ProductoCatalogo } from '@/lib/lives/estudio/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { ayudaSubasta } from './dialogos';
import { Foto } from './foto';
import type { Camara } from './use-camara';
import styles from './estudio.module.css';

type Props = {
  live: Live | null;
  catalogo: ProductoCatalogo[];
  camara: Camara;
  vista: ReactNode;
  ocupado: boolean;
  error: string;
  onSalir(titulo: string, elegidos: Eleccion[]): void;
  onDescartar(): void;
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

export function Preparar({ live, catalogo, camara, vista, ocupado, error, onSalir, onDescartar, onCargar }: Props) {
  const [escrito, setTitulo] = useState('');
  const titulo = live?.titulo ?? escrito;
  const [faltaTitulo, setFaltaTitulo] = useState(false);
  const campoTitulo = useRef<HTMLInputElement>(null);
  // Solo lo tocado: el resto sale del live que se retoma o del catálogo.
  const [marcas, setMarcas] = useState<Record<string, boolean>>({});
  const [precios, setPrecios] = useState<Record<string, string>>({});

  const yaPuestos = live?.productos ?? [];
  const filas = [
    ...yaPuestos.map((p) => ({ id: p.productoId, titulo: p.titulo, foto: p.foto, precio: String(p.precio), puja: p.pujaMasAlta, subasta: p.pujaMasAlta !== null, fijo: true })),
    ...catalogo
      .filter((p) => !yaPuestos.some((i) => i.productoId === p.id))
      .map((p) => ({ id: p.id, titulo: p.titulo, foto: p.foto, precio: String(p.precioBase), puja: p.pujaMasAlta, subasta: p.enSubasta, fijo: false })),
  ];
  const elegidos = filas
    .filter((f) => f.fijo || marcas[f.id])
    .map((f): Eleccion => ({ productoId: f.id, precio: precios[f.id] ?? f.precio }));
  const cantidad = elegidos.length;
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

  // La carga rápida puede crear el live, y el título después no se cambia.
  function cargar() {
    if (live || titulo.trim()) return onCargar(titulo);
    setFaltaTitulo(true);
    campoTitulo.current?.focus();
  }

  return (
    <form
      className={styles.pagina}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!ocupado && lista) onSalir(titulo, elegidos);
      }}
    >
      <h1>Preparar live</h1>
      <div className={styles.columnas}>
        <div className={styles.bloque}>
          <div className={styles.previa}>
            {vista}
            {camara.camaras.length > 1 && (
              <button type="button" className={`${styles.ico} ${styles.girar}`} aria-label="Cambiar de cámara" onClick={camara.girar}>
                <RefreshCw aria-hidden="true" size={20} />
              </button>
            )}
          </div>
          <Selector etiqueta="Cámara" lista={camara.camaras} valor={camara.eleccion.camaraId} onElegir={(camaraId) => void camara.abrir({ camaraId })} />
          <Selector etiqueta="Micrófono" lista={camara.microfonos} valor={camara.eleccion.microfonoId} onElegir={(microfonoId) => void camara.abrir({ microfonoId })} />
        </div>
        <div className={styles.bloque}>
          <label className={styles.campo}>
            Título del live
            <input
              ref={campoTitulo}
              value={titulo}
              maxLength={80}
              readOnly={live !== null}
              aria-invalid={faltaTitulo || undefined}
              aria-describedby={faltaTitulo ? 'falta-titulo' : undefined}
              onChange={(e) => {
                setTitulo(e.target.value);
                setFaltaTitulo(false);
              }}
            />
          </label>
          {faltaTitulo && (
            <p id="falta-titulo" role="alert" className={styles.error}>
              Antes de cargar un producto, poné el título del live: después no se puede cambiar.
            </p>
          )}
          {live && (
            <>
              <p className={styles.meta}>Tu live ya está preparado con este título.</p>
              <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={ocupado} onClick={onDescartar}>
                Descartar este live
              </button>
            </>
          )}
          <section className={styles.bloque} aria-labelledby="productos">
            <div className={styles.encabezado}>
              <h2 id="productos">Productos</h2>
              <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={ocupado} onClick={cargar}>
                <Plus aria-hidden="true" size={18} /> Cargar un producto nuevo
              </button>
            </div>
            <p className={styles.meta}>Elegí los que vas a mostrar y su precio en el live. Podés agregar más durante el live.</p>
            {!filas.length && <p>Todavía no tenés productos para vender.</p>}
            <ul className={styles.lista}>
              {filas.map((f) => {
                const marcado = f.fijo || Boolean(marcas[f.id]);
                return (
                  <li key={f.id} className={styles.producto}>
                    <label className={styles.casilla}>
                      <input type="checkbox" checked={marcado} disabled={f.fijo} onChange={(e) => setMarcas((v) => ({ ...v, [f.id]: e.target.checked }))} />
                      <Foto src={f.foto} />
                      <span>
                        <b>{f.titulo}</b>
                        <span className={styles.meta}>Publicado a {formatPrecioCentavos(Number(f.precio))}</span>
                      </span>
                    </label>
                    {marcado && (
                      <label className={styles.campo}>
                        <span>Precio en el live (Bs)</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={1}
                          aria-label={`Precio en el live de ${f.titulo}`}
                          value={precios[f.id] ?? f.precio}
                          onChange={(e) => setPrecios((v) => ({ ...v, [f.id]: e.target.value }))}
                        />
                      </label>
                    )}
                    {f.subasta && <p className={styles.meta}>{ayudaSubasta(f.puja)}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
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
