'use client';

import { useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from 'react';
import { Hoja } from '@/components/lives/feed/hoja';
import { descripcionOpcionalLive } from '@/lib/lives/carga-rapida/schema';
import { errorDePrecio } from '@/lib/lives/estudio/salir';
import type { ProductoCatalogo, Resultado } from '@/lib/lives/estudio/types';
import type { ProductoLive } from '@/lib/lives/feed/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';
import { Foto } from './foto';
import styles from './estudio.module.css';

export const ayudaSubasta = (puja: number | null) =>
  puja === null
    ? 'En subasta: la subasta se pausa mientras alguien lo tenga reservado.'
    : `En subasta, puja más alta ${formatPrecioCentavos(puja)}. Tu precio tiene que superarla y la subasta se pausa mientras alguien lo tenga reservado.`;

function useGuardar(onCerrar: () => void) {
  const pendiente = useRef(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  async function enviar(accion: () => Promise<Resultado>) {
    if (pendiente.current) return;
    pendiente.current = true;
    setEnviando(true);
    setError('');
    const resultado = await accion();
    pendiente.current = false;
    setEnviando(false);
    if (resultado.ok) onCerrar();
    else setError(resultado.error);
  }
  return { enviando, error, setError, enviar, cerrar: () => { if (!pendiente.current) onCerrar(); } };
}

type MarcoHoja = Pick<ComponentProps<typeof Hoja>, 'abridor' | 'alternativa'> & { hoja?: typeof Hoja };

export function EditarProducto({ producto, guardar, onCerrar, bloqueo, hoja: Shell = Hoja, ...marco }: MarcoHoja & {
  producto: ProductoLive;
  bloqueo?: string;
  guardar(precio: number, descripcion: string): Promise<Resultado>;
  onCerrar(): void;
}) {
  const [precio, setPrecio] = useState(String(producto.precio));
  const [descripcion, setDescripcion] = useState(producto.descripcion);
  const [invalido, setInvalido] = useState<'precio' | 'descripcion' | null>(null);
  const errorId = useId();
  const precioRef = useRef<HTMLInputElement>(null);
  const descripcionRef = useRef<HTMLTextAreaElement>(null);
  const accion = useGuardar(onCerrar);
  const conPujas = producto.pujaMasAlta !== null;

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (accion.enviando || bloqueo) return;
    // Con pujas no se toca: viaja la publicada y solo cambia el precio.
    const desc = conPujas ? { success: true as const, data: producto.descripcion } : descripcionOpcionalLive.safeParse(descripcion);
    if (!desc.success) {
      setInvalido('descripcion');
      accion.setError(desc.error.issues[0].message);
      descripcionRef.current?.focus();
      return;
    }
    const error = errorDePrecio(precio, producto.pujaMasAlta);
    if (error) {
      setInvalido('precio');
      accion.setError(`No se guardó: ${error}`);
      precioRef.current?.focus();
      return;
    }
    setInvalido(null);
    void accion.enviar(() => guardar(Number(precio), desc.data ?? ''));
  }

  return (
    <Shell titulo="Editar producto" bajada={producto.titulo} etiquetaCerrar="Cerrar sin guardar" onCerrar={accion.cerrar} {...marco}>
      <form className={styles.form} onSubmit={enviar} noValidate>
        <label className={styles.campo}>
          Descripción (opcional)
          <textarea ref={descripcionRef} rows={3} value={conPujas ? producto.descripcion : descripcion}
            onChange={(e) => setDescripcion(e.target.value)} readOnly={conPujas || accion.enviando} aria-invalid={invalido === 'descripcion' || undefined}
            aria-describedby={invalido === 'descripcion' ? errorId : conPujas ? `${errorId}-pujas` : undefined} />
        </label>
        {conPujas && <p id={`${errorId}-pujas`} className={styles.meta}>Con pujas ya no se puede cambiar la descripción.</p>}
        <label className={styles.campo}>
          Precio en bolivianos
          <input ref={precioRef} type="number" inputMode="decimal" min={1} step="0.01" value={precio}
            onChange={(e) => setPrecio(e.target.value)} readOnly={accion.enviando}
            aria-invalid={invalido === 'precio' || undefined} aria-describedby={invalido === 'precio' ? errorId : undefined} />
        </label>
        {producto.pujaMasAlta !== null && <p className={styles.meta}>{ayudaSubasta(producto.pujaMasAlta)}</p>}
        {accion.error && <p id={errorId} role="alert" className={styles.error}>{accion.error}</p>}
        {bloqueo ? <p role="status">{bloqueo}</p> :
          <button type="submit" className={`${styles.btn} ${styles.pri}`} disabled={accion.enviando}>Guardar cambios</button>}
      </form>
    </Shell>
  );
}

export function QuitarProducto({ producto, quitar, onCerrar, vendedorModerado, bloqueo, hoja: Shell = Hoja, ...marco }: MarcoHoja & {
  producto: ProductoLive; quitar(): Promise<Resultado>; onCerrar(): void; vendedorModerado?: string; bloqueo?: string;
}) {
  const accion = useGuardar(onCerrar);
  return (
    <Shell titulo="¿Quitar de la lista?" etiquetaCerrar="Cerrar sin quitar" onCerrar={accion.cerrar} {...marco}>
      <p>Vas a quitar <b>{producto.titulo}</b> del live. Va a seguir en {vendedorModerado ? `las publicaciones de ${vendedorModerado}` : 'Mis publicaciones'}.</p>
      {accion.error && <p role="alert" className={styles.error}>{accion.error}</p>}
      {bloqueo ? <p role="status">{bloqueo}</p> :
        <button type="button" className={`${styles.btn} ${styles.pri}`} disabled={accion.enviando} onClick={() => void accion.enviar(quitar)}>
          Quitar de la lista
        </button>}
      <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={accion.enviando} onClick={accion.cerrar}>Conservar</button>
    </Shell>
  );
}

export function AgregarProducto({ disponibles, agregar, onCerrar, onCargar, vendedorModerado, hoja: Shell = Hoja, ...marco }: MarcoHoja & {
  disponibles: ProductoCatalogo[];
  vendedorModerado?: string;
  agregar(productoId: string, precio: number): Promise<Resultado>;
  onCerrar(): void;
  onCargar(): void;
}) {
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const accion = useGuardar(onCerrar);
  const { enviando, error } = accion;

  function enviar(producto: ProductoCatalogo) {
    if (enviando) return;
    const precio = precios[producto.id] ?? String(producto.precioBase);
    const invalido = errorDePrecio(precio, producto.pujaMasAlta);
    if (invalido) return accion.setError(`${producto.titulo}: ${invalido}`);
    void accion.enviar(() => agregar(producto.id, Number(precio)));
  }

  return (
    <Shell titulo={vendedorModerado ? `Agregar del catálogo de ${vendedorModerado}` : 'Agregar de tu catálogo'} etiquetaCerrar="Cerrar catálogo" onCerrar={accion.cerrar} {...marco}>
      <p className={styles.meta}>Elegí un producto y poné su precio para el live.</p>
      <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={enviando} onClick={onCargar}>
        Cargar nuevo
      </button>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {!disponibles.length && <p className={styles.meta}>No quedan productos {vendedorModerado ? `del catálogo de ${vendedorModerado}` : 'de tu catálogo'} para agregar.</p>}
      <ul className={styles.lista}>
        {disponibles.map((p) => (
          <li key={p.id} className={styles.fila}>
            <Foto src={p.foto} />
            <div>
              <b>{p.titulo}</b>
              <label className={styles.campo}>
                <span>Precio en Bs</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min={1}
                  step="0.01"
                  readOnly={enviando}
                  aria-label={`Precio en el live de ${p.titulo}`}
                  value={precios[p.id] ?? String(p.precioBase)}
                  onChange={(e) => setPrecios((v) => ({ ...v, [p.id]: e.target.value }))}
                />
              </label>
              {p.enSubasta && <p className={styles.meta}>{ayudaSubasta(p.pujaMasAlta)}</p>}
            </div>
            <button type="button" className={`${styles.btn} ${styles.sec}`} aria-label={`Agregar ${p.titulo}`} disabled={enviando} onClick={() => enviar(p)}>
              Agregar
            </button>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

export function TagsLive({ children, onCerrar }: { children: ReactNode; onCerrar(): void }) {
  return (
    <Hoja titulo="Tags del live" etiquetaCerrar="Cerrar tags" onCerrar={onCerrar}>
      {children}
    </Hoja>
  );
}

export function DescartarLive({ descartar, onCerrar }: { descartar(): Promise<Resultado>; onCerrar(): void }) {
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  return (
    <Hoja titulo="¿Descartar este live?" etiquetaCerrar="Cerrar sin descartar" onCerrar={onCerrar}>
      <p>No llegó a salir al aire. Tus productos siguen en tu catálogo y empezás uno nuevo.</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <button type="button" className={`${styles.btn} ${styles.pri}`} onClick={onCerrar}>
        Conservarlo
      </button>
      <button
        type="button"
        className={`${styles.btn} ${styles.sec}`}
        disabled={enviando}
        onClick={async () => {
          setEnviando(true);
          const salida = await descartar();
          if (salida.ok) return;
          setError(salida.error);
          setEnviando(false);
        }}
      >
        {enviando ? 'Descartando…' : 'Descartar'}
      </button>
    </Hoja>
  );
}

export function TerminarLive({ terminar, onCerrar }: { terminar(): Promise<Resultado>; onCerrar(): void }) {
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  return (
    <Hoja titulo="¿Terminar el live?" etiquetaCerrar="Seguir en vivo sin terminar" onCerrar={onCerrar}>
      <p>Lo que no se vendió queda en tu catálogo y las reservas abiertas siguen hasta que venza su plazo.</p>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <button type="button" className={`${styles.btn} ${styles.pri}`} onClick={onCerrar}>
        Seguir en vivo
      </button>
      <button
        type="button"
        className={`${styles.btn} ${styles.sec}`}
        disabled={enviando}
        onClick={async () => {
          setEnviando(true);
          const salida = await terminar();
          if (salida.ok) return;
          setError(salida.error);
          setEnviando(false);
        }}
      >
        {enviando ? 'Terminando…' : 'Terminar live'}
      </button>
    </Hoja>
  );
}
