'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Cobro, Origen, Pago, ProveedorPagos } from '@/lib/pagos/types';

export type Momento = 'creando' | 'pagar' | 'buscando' | 'comprobando' | 'pagado' | 'vencido' | 'plazo' | 'tarde' | 'falla';

const PAUSA_RELEER_MS = 5000;
const PAUSA_TIC_MS = 500;

type Opciones = {
  pagos: ProveedorPagos;
  origen: Origen;
  /** La reserva sigue abierta, o la orden sigue por pagar. */
  abierta: boolean;
  /** En un live, el producto deja de estar reservado recién cuando la base cierra la reserva. */
  esperaCierre: boolean;
  ahora(): number;
  alCambiar?(): void;
};

export function useCobro({ pagos, origen, abierta, esperaCierre, ahora, alCambiar }: Opciones) {
  const reservaId = 'reservaId' in origen ? origen.reservaId : null;
  const ordenId = 'ordenId' in origen ? origen.ordenId : null;
  const [lista, setLista] = useState<Pago[] | null>(null);
  const [cobro, setCobro] = useState<Cobro | null>(null);
  const [fallo, setFallo] = useState(false);
  const [buscando, setBuscando] = useState(false);
  // Pasó el plazo para pagar la compra: la base ya no crea otro QR.
  const [sinPlazo, setSinPlazo] = useState(false);
  // Hora en que empezó la última lectura que terminó bien.
  const [leidoEn, setLeidoEn] = useState(0);
  const [, setTic] = useState(0);
  const leyendo = useRef(false);
  const otraVez = useRef(false);
  const creando = useRef(false);
  const fijos = useRef({ ahora, alCambiar, abierta });
  fijos.current = { ahora, alCambiar, abierta };
  const de = useCallback((): Origen => (reservaId ? { reservaId } : { ordenId: ordenId! }), [reservaId, ordenId]);

  const releer = useCallback(async (): Promise<Pago[] | null> => {
    if (leyendo.current) {
      otraVez.current = true;
      return null;
    }
    leyendo.current = true;
    let nuevos: Pago[] | null = null;
    try {
      do {
        otraVez.current = false;
        const inicio = fijos.current.ahora();
        nuevos = await pagos.listar(de());
        setLista(nuevos);
        setLeidoEn(inicio);
      } while (otraVez.current);
    } catch (error) {
      console.error('pagos: no se pudo consultar el pago', error);
    }
    leyendo.current = false;
    return nuevos;
  }, [pagos, de]);

  const crear = useCallback(async () => {
    if (creando.current) return;
    creando.current = true;
    setFallo(false);
    try {
      const respuesta = await pagos.crear(de());
      if (respuesta.ok) setCobro(respuesta.cobro);
      else if (respuesta.codigo === 'PLAZO_VENCIDO') setSinPlazo(true);
      else setFallo(true);
    } catch (error) {
      console.error('pagos: no se pudo crear el QR', error);
      setFallo(true);
    }
    await releer();
    creando.current = false;
    fijos.current.alCambiar?.();
  }, [pagos, de, releer]);

  useEffect(() => {
    let vigente = true;
    void releer().then((previos) => {
      const resuelto = previos?.some((p) => ['pagado', 'a_devolver', 'devuelto'].includes(p.estado));
      if (vigente && !resuelto && fijos.current.abierta) void crear();
    });
    const salir = pagos.suscribir(() => void releer());
    const alVolver = () => document.visibilityState === 'visible' && void releer();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      vigente = false;
      salir();
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [pagos, releer, crear]);

  const pagado = lista?.find((p) => p.estado === 'pagado');
  const devolucion = lista?.find((p) => p.estado === 'a_devolver' || p.estado === 'devuelto');
  const actual = pagado ?? devolucion ?? lista?.find((p) => p.id === cobro?.pagoId) ?? lista?.[0] ?? null;
  // Por pagar y todavía sin QR, el plazo de uno anterior no cuenta: se está por crear otro.
  const venceEn = cobro?.venceEn ?? (abierta ? null : actual?.venceEn ?? null);
  const resta = venceEn ? Date.parse(venceEn) - ahora() : null;
  const cumplido = resta !== null && resta <= 0;
  // Nunca se dice que venció sin haber releído después del plazo.
  const comprobado = venceEn !== null && leidoEn >= Date.parse(venceEn) && !(esperaCierre && abierta);

  const momento: Momento = pagado ? 'pagado'
    : devolucion ? 'tarde'
    : buscando ? 'buscando'
    : sinPlazo ? 'plazo'
    : cumplido ? (comprobado ? 'vencido' : 'comprobando')
    : fallo ? 'falla'
    : cobro ? 'pagar'
    : venceEn && !abierta ? 'vencido'
    : 'creando';

  useEffect(() => {
    const tic = setInterval(() => {
      setTic((t) => t + 1);
      if (venceEn && Date.parse(venceEn) <= fijos.current.ahora() && leidoEn < Date.parse(venceEn)) void releer();
    }, PAUSA_TIC_MS);
    return () => clearInterval(tic);
  }, [venceEn, leidoEn, releer]);

  // Respaldo si no llega el aviso en tiempo real.
  useEffect(() => {
    if (momento === 'pagado' || momento === 'tarde') return;
    const respaldo = setInterval(() => void releer(), PAUSA_RELEER_MS);
    return () => clearInterval(respaldo);
  }, [momento, releer]);

  return {
    momento, cobro, pago: actual, resta, cumplido,
    reintentar: () => void crear(),
    buscar: () => {
      setBuscando(true);
      void releer();
    },
    verQr: () => setBuscando(false),
  };
}

export type Cobrando = ReturnType<typeof useCobro>;
