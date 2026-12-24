'use client';

import { useState, type FormEvent } from 'react';
import { Hoja } from '@/components/lives/feed/hoja';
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

export function CambiarPrecio({ producto, guardar, onCerrar }: {
  producto: ProductoLive;
  guardar(precio: number): Promise<Resultado>;
  onCerrar(): void;
}) {
  const [precio, setPrecio] = useState(String(producto.precio));
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const invalido = errorDePrecio(precio, producto.pujaMasAlta);
    if (invalido) return setError(`No se guardó: ${invalido}`);
    setEnviando(true);
    const salida = await guardar(Number(precio));
    if (salida.ok) return onCerrar();
    setError(salida.error);
    setEnviando(false);
  }

  return (
    <Hoja titulo="Cambiar precio" bajada={producto.titulo} etiquetaCerrar="Cerrar" onCerrar={onCerrar}>
      <form className={styles.form} onSubmit={enviar} noValidate>
        <label className={styles.campo}>
          Precio en bolivianos
          <input type="number" inputMode="decimal" min={1} value={precio} onChange={(e) => setPrecio(e.target.value)} />
        </label>
        <p className={styles.meta}>
          {producto.pujaMasAlta === null
            ? 'Se actualiza para todos al guardar.'
            : `Tiene que superar la puja más alta: ${formatPrecioCentavos(producto.pujaMasAlta)}.`}
        </p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button type="submit" className={`${styles.btn} ${styles.pri}`} disabled={enviando}>
          Guardar precio
        </button>
      </form>
    </Hoja>
  );
}

export function AgregarProducto({ disponibles, agregar, onCerrar, onCargar }: {
  disponibles: ProductoCatalogo[];
  agregar(productoId: string, precio: number): Promise<Resultado>;
  onCerrar(): void;
  onCargar(): void;
}) {
  const [precios, setPrecios] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);

  async function enviar(producto: ProductoCatalogo) {
    const precio = precios[producto.id] ?? String(producto.precioBase);
    const invalido = errorDePrecio(precio, producto.pujaMasAlta);
    if (invalido) return setError(`${producto.titulo}: ${invalido}`);
    setEnviando(true);
    const salida = await agregar(producto.id, Number(precio));
    if (salida.ok) return onCerrar();
    setError(`${producto.titulo}: ${salida.error}`);
    setEnviando(false);
  }

  return (
    <Hoja titulo="Agregar de tu catálogo" etiquetaCerrar="Cerrar" onCerrar={onCerrar}>
      <button type="button" className={`${styles.btn} ${styles.sec}`} disabled={enviando} onClick={onCargar}>
        Cargar un producto nuevo
      </button>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {!disponibles.length && <p className={styles.meta}>No quedan productos de tu catálogo para agregar.</p>}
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
                  aria-label={`Precio de ${p.titulo}`}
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
