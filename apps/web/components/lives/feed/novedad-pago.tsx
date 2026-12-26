'use client';

import { useEffect, useMemo, useState } from 'react';
import { useCobro } from '@/components/pagos/use-cobro';
import { TITULOS, VistaPago } from '@/components/pagos/vista-pago';
import pagosStyles from '@/components/pagos/pagos.module.css';
import type { Reserva } from '@/lib/lives/feed/types';
import { esNovedad, marcarAvisado, yaAvisado } from '@/lib/pagos/novedades';
import type { Pago, ProveedorPagos } from '@/lib/pagos/types';
import { Hoja } from './hoja';

/** Pagos tardíos que se resolvieron con la hoja cerrada: quien compró tiene que enterarse. */
export function useNovedadPago(pagos: ProveedorPagos | undefined, abierta: string | null) {
  const [lista, setLista] = useState<Pago[]>([]);
  const [, setVistas] = useState(0);

  useEffect(() => {
    if (!pagos) {
      setLista([]);
      return;
    }
    let vigente = true;
    const releer = () =>
      pagos.listar()
        .then((nueva) => vigente && setLista(nueva))
        .catch((error: unknown) => console.error('pagos: no se pudieron revisar los pagos', error));
    void releer();
    const salir = pagos.suscribir(() => void releer());
    const alVolver = () => document.visibilityState === 'visible' && void releer();
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      vigente = false;
      salir();
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [pagos]);

  const novedad = lista.find((p) => esNovedad(p) && !yaAvisado(p) && (!p.reservaId || p.reservaId !== abierta)) ?? null;

  return {
    novedad,
    cerrar(pago: Pago) {
      marcarAvisado(pago);
      setVistas((v) => v + 1);
    },
  };
}

export function NovedadPago({ pago, pagos, reserva, ahora, onCerrar }: {
  pago: Pago;
  pagos: ProveedorPagos;
  reserva?: Reserva;
  ahora(): number;
  onCerrar(): void;
}) {
  const origen = useMemo(() => (pago.reservaId ? { reservaId: pago.reservaId } : { ordenId: pago.ordenId! }), [pago]);
  const cobro = useCobro({ pagos, origen, abierta: false, esperaCierre: false, ahora });
  if (cobro.momento !== 'pagado' && cobro.momento !== 'tarde') return null;

  return (
    <Hoja titulo={TITULOS[cobro.momento]} etiquetaCerrar="Cerrar aviso de pago" onCerrar={onCerrar}>
      <div className={pagosStyles.enLive}>
        <VistaPago
          cobro={cobro}
          pagos={pagos}
          subasta={!pago.reservaId}
          compra={{ titulo: reserva?.titulo, foto: reserva?.foto, vendedor: reserva?.vendedorNombre }}
          onVolver={onCerrar}
        />
      </div>
    </Hoja>
  );
}
