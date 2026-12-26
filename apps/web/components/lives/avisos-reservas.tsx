'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, X } from 'lucide-react';
import { crearFuenteAvisos, textoAviso, type AlcanceAvisos, type AvisoReserva, type AvisoVisible, type FuenteAvisos } from '@/lib/lives/avisos-reservas';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import styles from './avisos-reservas.module.css';

const RELECTURA_MS = 10_000;
export const DURACION_MS = 12_000;
const A_LA_VEZ = 3;
const seMuestra = (a: AvisoReserva): a is AvisoVisible => a.tipo !== 'venta';

export type AccionAviso = { texto: string; ir(): void };
type Props = AlcanceAvisos & {
  /** Qué tiene que hacer esta persona cuando alguien avisa que pagó. */
  comoConfirmar: string;
  /** Adónde lleva tocar el cartel. Sin destino, solo informa. */
  accion?(aviso: AvisoVisible): AccionAviso | null;
  fuente?: FuenteAvisos;
};

function crearCaja() {
  const caja = document.createElement('div');
  caja.className = styles.caja ?? '';
  return caja;
}

/** Carteles para quien vende o modera: compra, aviso de pago, pago con QR y cancelación. Al entrar no repite los viejos. */
export function AvisosReservas({ columna, id, comoConfirmar, accion, fuente: fuenteDada }: Props) {
  const [avisos, setAvisos] = useState<AvisoVisible[]>([]);
  const [voz, setVoz] = useState('');
  // Vive fuera del árbol de React para poder mudarla de lugar sin rehacer los carteles.
  const [caja] = useState(() => (typeof document === 'undefined' ? null : crearCaja()));
  const casa = useRef<HTMLDivElement>(null);
  const cerrar = useCallback((aviso: string) => setAvisos((lista) => lista.filter((a) => a.id !== aviso)), []);

  useEffect(() => {
    const cliente = fuenteDada ? null : createBrowserSupabaseClient();
    const fuente = fuenteDada ?? (cliente && crearFuenteAvisos(cliente, { columna, id }));
    if (!fuente) return;
    let vigente = true;
    let vistos: Set<string> | null = null;
    async function leer() {
      try {
        const ultimos = await fuente!.leer();
        if (!vigente) return;
        const nuevos = vistos ? ultimos.filter((a) => !vistos!.has(a.id)) : [];
        vistos ??= new Set();
        for (const a of ultimos) vistos.add(a.id);
        if (!nuevos.length) return;
        // De una misma compra queda solo lo último que pasó; si ya se vendió, nada.
        setAvisos((lista) => [...lista, ...nuevos].filter((a, i, todos) => !todos.slice(i + 1).some((b) => b.reserva_id === a.reserva_id)).filter(seMuestra));
        // Sin sonido: el micrófono del vendedor lo pasaría al live.
        if (nuevos.some(seMuestra)) navigator.vibrate?.(200);
      } catch { /* Es un aviso: se reintenta solo y las reservas siguen en su lista. */ }
    }
    void leer();
    const salir = fuente.suscribir(() => void leer());
    const reloj = setInterval(() => { if (document.visibilityState === 'visible') void leer(); }, RELECTURA_MS);
    const volver = () => { if (document.visibilityState === 'visible') void leer(); };
    document.addEventListener('visibilitychange', volver);
    return () => { vigente = false; salir(); clearInterval(reloj); document.removeEventListener('visibilitychange', volver); };
  }, [columna, fuenteDada, id]);

  const visibles = avisos.slice(0, A_LA_VEZ);
  const ultimo = visibles.at(-1);
  useEffect(() => {
    // Sin carteles no queda un texto viejo para el lector de pantalla.
    if (!ultimo) setVoz('');
    if (!ultimo) return;
    const { titulo, detalle } = textoAviso(ultimo, comoConfirmar, columna === 'vendedor_id');
    setVoz(`${titulo}. ${detalle}`);
  }, [columna, comoConfirmar, ultimo]);

  const hay = visibles.length > 0;
  useEffect(() => {
    if (!caja || !hay) return;
    // Una hoja modal bloquea los toques fuera de ella: los carteles van dentro de la que está adelante.
    // Sin hojas vuelven a su pantalla y no al body: el estudio deja inerte todo lo que está fuera de ella.
    function ubicar() {
      const lugar = [...document.querySelectorAll('dialog[open]:not([inert])')].at(-1) ?? casa.current;
      if (!lugar || caja!.parentNode === lugar) return;
      const foco = caja!.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
      lugar.append(caja!);
      // Como popover queda por encima de la hoja. Un navegador sin popover lo muestra igual, con su posición fija.
      caja!.popover = 'manual';
      caja!.showPopover?.();
      foco?.focus();
    }
    ubicar();
    const cambios = new MutationObserver(ubicar);
    cambios.observe(document.body, { subtree: true, childList: true, attributeFilter: ['open', 'inert'] });
    return () => { cambios.disconnect(); caja.remove(); };
  }, [caja, hay]);

  return (
    <>
      <p role="status" className="sr-only">{voz}</p>
      <div ref={casa} className={styles.casa} />
      {caja && hay && createPortal(
        <ul className={styles.lista} aria-label="Avisos de compras">
          {visibles.map((a) => <Cartel key={a.id} aviso={a} esVendedor={columna === 'vendedor_id'} comoConfirmar={comoConfirmar} accion={accion?.(a) ?? null} cerrar={cerrar} />)}
        </ul>, caja)}
    </>
  );
}

function Cartel({ aviso, comoConfirmar, esVendedor, accion, cerrar }: {
  aviso: AvisoVisible; comoConfirmar: string; esVendedor: boolean; accion: AccionAviso | null; cerrar(id: string): void;
}) {
  const { id } = aviso;
  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    // Con la pantalla apagada no se gasta el tiempo del cartel.
    const contar = () => {
      clearTimeout(espera);
      if (document.visibilityState === 'visible') espera = setTimeout(() => cerrar(id), DURACION_MS);
    };
    contar();
    document.addEventListener('visibilitychange', contar);
    return () => { clearTimeout(espera); document.removeEventListener('visibilitychange', contar); };
  }, [cerrar, id]);
  const { titulo, detalle } = textoAviso(aviso, comoConfirmar, esVendedor);
  const texto = <><b>{titulo}</b>{' '}<span className={styles.detalle}>{detalle}</span></>;
  return (
    <li className={`${styles.cartel} ${aviso.tipo === 'pago' ? styles.pago : ''}`}>
      {accion ? (
        <button type="button" className={styles.ir} onClick={() => { cerrar(id); accion.ir(); }}>
          {texto}
          <span className={styles.accion}>{accion.texto}<ChevronRight aria-hidden="true" size={18} /></span>
        </button>
      ) : <div className={styles.ir}>{texto}</div>}
      <button type="button" className={styles.cerrar} aria-label={`Cerrar aviso: ${titulo}`} onClick={() => cerrar(id)}><X aria-hidden="true" size={20} /></button>
    </li>
  );
}
