'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { crearFuenteAvisos, textoAviso, type AlcanceAvisos, type AvisoReserva, type AvisoVisible, type FuenteAvisos } from '@/lib/lives/avisos-reservas';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import styles from './avisos-reservas.module.css';

const RELECTURA_MS = 10_000;
export const DURACION_MS = 12_000;
const A_LA_VEZ = 3;
const seMuestra = (a: AvisoReserva): a is AvisoVisible => a.tipo !== 'venta';

type Props = AlcanceAvisos & {
  /** Qué tiene que hacer esta persona cuando alguien avisa que pagó. */
  comoConfirmar: string;
  fuente?: FuenteAvisos;
};

/** Carteles para quien vende o modera: compra, aviso de pago y cancelación. Al entrar no repite los viejos. */
export function AvisosReservas({ columna, id, comoConfirmar, fuente: fuenteDada }: Props) {
  const [avisos, setAvisos] = useState<AvisoVisible[]>([]);
  const [voz, setVoz] = useState('');
  const caja = useRef<HTMLDivElement>(null);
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
    const nodo = caja.current;
    // Sin carteles no queda un texto viejo para el lector de pantalla.
    if (!ultimo) setVoz('');
    if (!nodo || !ultimo) return;
    const { titulo, detalle } = textoAviso(ultimo, comoConfirmar);
    setVoz(`${titulo}. ${detalle}`);
    // Como popover queda por encima de las hojas abiertas; se vuelve a abrir para pasar adelante de la más nueva.
    // Un navegador sin popover lo muestra igual, con su posición fija.
    if (!nodo.showPopover) return;
    nodo.setAttribute('popover', 'manual');
    if (nodo.contains(document.activeElement)) return;
    if (nodo.matches(':popover-open')) nodo.hidePopover();
    nodo.showPopover();
  }, [comoConfirmar, ultimo]);

  return (
    <>
      <p role="status" className="sr-only">{voz}</p>
      <div ref={caja} className={styles.caja}>
        {visibles.length > 0 && (
          <ul className={styles.lista} aria-label="Avisos de compras">
            {visibles.map((a) => <Cartel key={a.id} aviso={a} comoConfirmar={comoConfirmar} cerrar={cerrar} />)}
          </ul>
        )}
      </div>
    </>
  );
}

function Cartel({ aviso, comoConfirmar, cerrar }: { aviso: AvisoVisible; comoConfirmar: string; cerrar(id: string): void }) {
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
  const { titulo, detalle } = textoAviso(aviso, comoConfirmar);
  return (
    <li className={`${styles.cartel} ${aviso.tipo === 'pago' ? styles.pago : ''}`}>
      <div>
        <b>{titulo}</b>
        <p>{detalle}</p>
      </div>
      <button type="button" aria-label={`Cerrar aviso: ${titulo}`} onClick={() => cerrar(id)}><X aria-hidden="true" size={20} /></button>
    </li>
  );
}
