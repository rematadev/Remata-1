'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { conLimite } from '@/lib/lives/feed/con-limite';
import { quitarAviso, recordarNombres, sinQuitar } from '@/lib/lives/estudio/avisos-vencidas';
import type { Reloj } from '@/lib/lives/feed/reloj';
import type { FuenteEstudio, Live, Mensaje, ProductoCatalogo, ReservaVencida, ReservaVendedor, SinRecompra } from '@/lib/lives/estudio/types';

const PAUSA_RELEER_MS = 8000;
const PAUSA_VENCER_MS = 5000;

export type Datos = {
  cargando: boolean;
  /** No se pudo leer: los datos que se ven pueden estar viejos. */
  fallo: boolean;
  habilitada: boolean;
  /** El cobro con QR está activo: las ventas se marcan solas. */
  conQr: boolean;
  /** El live abierto, o el que se venía mirando aunque ya haya terminado. */
  live: Live | null;
  catalogo: ProductoCatalogo[];
  reservas: ReservaVendedor[];
  vencidas: ReservaVencida[];
  sinRecompra: SinRecompra[];
  mensajes: Mensaje[];
};

const INICIAL: Datos = { cargando: true, fallo: false, habilitada: true, conQr: false, live: null, catalogo: [], reservas: [], vencidas: [], sinRecompra: [], mensajes: [] };

export function useEstudio(fuente: FuenteEstudio, reloj: Reloj) {
  const [datos, setDatos] = useState<Datos>(INICIAL);
  const seguido = useRef<string | null>(null);
  const turno = useRef(0);
  const reservas = useRef<ReservaVendedor[]>([]);
  reservas.current = datos.reservas;

  const releer = useCallback(async () => {
    const mio = ++turno.current;
    try {
      const habilitada = await conLimite(fuente.habilitada());
      if (!habilitada) {
        if (mio === turno.current) setDatos((d) => ({ ...d, cargando: false, habilitada }));
        return;
      }
      const id = seguido.current;
      const [conQr, live, catalogo, abiertas, vencidas, mensajes] = await conLimite(
        Promise.all([
          fuente.pagosActivos(),
          id ? fuente.obtener(id) : fuente.liveAbierto(),
          fuente.catalogo(),
          fuente.reservas(),
          fuente.vencidas(),
          id ? fuente.mensajes(id) : Promise.resolve([]),
        ]),
      );
      const sinRecompra = live?.estado === 'en_vivo' ? await conLimite(fuente.sinRecompra(live.id)) : [];
      if (mio !== turno.current) return;
      if (live) seguido.current = live.id;
      recordarNombres(abiertas);
      const avisos = sinQuitar(vencidas);
      // Un live que se venía mirando y ya no se ve está cerrado.
      setDatos((d) => ({
        cargando: false,
        fallo: false,
        habilitada,
        conQr: conQr ?? d.conQr,
        live: live ?? (d.live ? { ...d.live, estado: 'finalizado' } : null),
        catalogo,
        reservas: abiertas,
        vencidas: avisos,
        sinRecompra,
        mensajes,
      }));
    } catch (error) {
      console.error('estudio: no se pudo actualizar', error);
      if (mio === turno.current) setDatos((d) => ({ ...d, cargando: false, fallo: true }));
    }
  }, [fuente]);

  useEffect(() => {
    void releer();
    const salir = fuente.suscribirReservas(() => void releer());
    const intervalo = setInterval(() => void releer(), PAUSA_RELEER_MS);
    const alVolver = () => document.visibilityState === 'visible' && void releer();
    const alConectar = () => void releer();
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('online', alConectar);
    return () => {
      turno.current += 1;
      salir();
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('online', alConectar);
    };
  }, [fuente, releer]);

  const liveId = datos.live?.id;
  useEffect(() => {
    if (!liveId) return;
    seguido.current = liveId;
    const cambiar = (fn: (live: Live) => Live) => setDatos((d) => (d.live?.id === liveId ? { ...d, live: fn(d.live) } : d));
    void releer();
    return fuente.suscribirLive(liveId, {
      onLive: (cambio) => {
        cambiar((live) => ({ ...live, ...cambio }));
        void releer();
      },
      onProducto: (cambio) => {
        cambiar((live) => ({ ...live, productos: live.productos.map((p) => (p.id === cambio.id ? { ...p, ...cambio } : p)) }));
        void releer();
      },
      onMensaje: (mensaje) =>
        setDatos((d) => (d.mensajes.some((m) => m.id === mensaje.id) ? d : { ...d, mensajes: [...d.mensajes, mensaje] })),
      onSincronizar: () => void releer(),
    });
  }, [fuente, liveId, releer]);

  // Vuelve a pintar las cuentas y libera las reservas vencidas sin esperar al cron.
  const [, setLatido] = useState(0);
  const ultimoVencer = useRef(0);
  const hayReservas = datos.reservas.length > 0;
  useEffect(() => {
    if (!hayReservas) return;
    const intervalo = setInterval(() => {
      setLatido((n) => n + 1);
      const ahora = reloj.ahora();
      if (ahora - ultimoVencer.current < PAUSA_VENCER_MS) return;
      if (!reservas.current.some((r) => Date.parse(r.venceEn) <= ahora)) return;
      ultimoVencer.current = ahora;
      fuente
        .vencer()
        .then(releer)
        .catch((error: unknown) => console.error('estudio: no se pudieron vencer las reservas', error));
    }, 500);
    return () => clearInterval(intervalo);
  }, [fuente, reloj, releer, hayReservas]);

  const olvidar = useCallback(() => {
    seguido.current = null;
    setDatos((d) => ({ ...d, live: null, mensajes: [] }));
    void releer();
  }, [releer]);

  const quitarVencida = useCallback((id: string) => {
    quitarAviso(id);
    setDatos((d) => ({ ...d, vencidas: d.vencidas.filter((r) => r.id !== id) }));
  }, []);

  function confirmarPantalla(liveId: string, desde: string | null, id: string | null) {
    setDatos((d) => d.live?.id === liveId && d.live.estado === 'en_vivo' && d.live.productoMostradoId === desde
      ? { ...d, live: { ...d.live, productoMostradoId: id } } : d);
  }

  const marcarConQr = useCallback(() => setDatos((d) => ({ ...d, conQr: true })), []);

  return { ...datos, marcarConQr, releer, olvidar, quitarVencida, confirmarPantalla };
}
