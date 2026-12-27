'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { crearReloj, sincronizarConServidor } from '@/lib/lives/feed/reloj';
import { crearPagosBase, type ClientePagos } from '@/lib/pagos/base';
import type { ProveedorPagos } from '@/lib/pagos/types';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import type { EstadoOrden } from '@/lib/supabase/types';
import { useCobro } from './use-cobro';
import { TITULOS, VistaPago, type Compra } from './vista-pago';
import styles from './pagos.module.css';

type Props = {
  ordenId: string;
  estado: EstadoOrden;
  usuarioId?: string;
  compra?: Compra;
  pagos?: ProveedorPagos;
  /** La página ya muestra la recepción de esta compra. */
  conRecepcion?: boolean;
};

/** Pago de la orden de una subasta. Con los pagos apagados no dibuja nada. */
export function PagoOrden({ ordenId, estado, usuarioId, compra, pagos: dados, conRecepcion }: Props) {
  const [pagos, setPagos] = useState<ProveedorPagos | null>(null);
  useEffect(() => {
    let vigente = true;
    let fuente = dados;
    if (!fuente && usuarioId) {
      const cliente = createBrowserSupabaseClient();
      if (cliente) fuente = crearPagosBase(cliente as unknown as ClientePagos, usuarioId);
    }
    fuente?.activos()
      .then((activos) => vigente && activos && setPagos(fuente!))
      .catch((error: unknown) => console.error('pagos: no se pudo saber si están activos', error));
    return () => {
      vigente = false;
    };
  }, [dados, usuarioId]);

  return pagos ? <Tarjeta key={ordenId} ordenId={ordenId} estado={estado} compra={compra ?? {}} pagos={pagos} sincronizar={!dados} conRecepcion={conRecepcion} /> : null;
}

function Tarjeta({ ordenId, estado, compra, pagos, sincronizar, conRecepcion }: {
  ordenId: string; estado: EstadoOrden; compra: Compra; pagos: ProveedorPagos; sincronizar: boolean; conRecepcion?: boolean;
}) {
  const router = useRouter();
  // En una subasta se paga antes de coordinar la entrega.
  const porPagar = estado === 'pendiente_coordinacion' || estado === 'coordinando' || estado === 'pago_pendiente';
  // La hora es la del servidor: un celular mal puesto no puede dar por vencido un QR.
  const [reloj] = useState(() => crearReloj());
  useEffect(() => {
    if (sincronizar) void sincronizarConServidor(reloj);
  }, [reloj, sincronizar]);
  const cobro = useCobro({ pagos, origen: { ordenId }, abierta: porPagar, esperaCierre: false, ahora: reloj.ahora });
  const { momento } = cobro;
  const titulo = useRef<HTMLHeadingElement>(null);
  const previo = useRef(momento);
  const refrescada = useRef(false);

  useEffect(() => {
    if (momento === 'pagado' && porPagar && !refrescada.current) {
      refrescada.current = true;
      router.refresh();
    }
    // Si el botón tocado desapareció, el foco va al título del momento nuevo.
    if (previo.current !== momento && previo.current !== 'creando' && document.activeElement === document.body) {
      titulo.current?.focus({ preventScroll: true });
    }
    previo.current = momento;
  }, [momento, porPagar, router]);

  // Si la compra ya se veía en la recepción al entrar, "¡Es tuyo!" solo la repetiría o la contradiría.
  const [yaEnRecepcion] = useState(conRecepcion);
  // Fuera de "pago pendiente" solo se muestra lo que ya pasó con un pago.
  const oculta = (!porPagar && momento !== 'pagado' && momento !== 'tarde')
    || yaEnRecepcion || estado === 'entregado' || estado === 'completada' || (conRecepcion && momento !== 'pagado');
  if (oculta) return null;

  return (
    <section className={styles.tarjeta}>
      <h2 ref={titulo} tabIndex={-1}>{TITULOS[momento]}</h2>
      <VistaPago cobro={cobro} pagos={pagos} compra={compra} subasta />
    </section>
  );
}
