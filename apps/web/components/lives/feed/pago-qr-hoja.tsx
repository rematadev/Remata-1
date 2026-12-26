'use client';

import { useCobro } from '@/components/pagos/use-cobro';
import { TITULOS, VistaPago } from '@/components/pagos/vista-pago';
import pagosStyles from '@/components/pagos/pagos.module.css';
import type { Reserva, Respuesta } from '@/lib/lives/feed/types';
import { marcarAvisado } from '@/lib/pagos/novedades';
import type { ProveedorPagos } from '@/lib/pagos/types';
import { Hoja } from './hoja';

type Props = {
  reserva: Reserva;
  pagos: ProveedorPagos;
  ahora(): number;
  onCerrar(): void;
  onLiberar(): Promise<Respuesta>;
  accion(llamada: () => Promise<Respuesta>): Promise<string | null>;
  /** El primer QR reinicia el plazo de la reserva. */
  onCambio(): void;
  abridor?: HTMLElement | null;
  alternativa?(): HTMLElement | null;
};

export function PagoQrHoja({ reserva, pagos, ahora, onCerrar, onLiberar, accion, onCambio, abridor, alternativa }: Props) {
  const abierta = reserva.estado === 'abierta';
  const cobro = useCobro({ pagos, origen: { reservaId: reserva.id }, abierta, esperaCierre: true, ahora, alCambiar: onCambio });

  return (
    <Hoja titulo={TITULOS[cobro.momento]} etiquetaCerrar="Seguir viendo el live" onCerrar={onCerrar} abridor={abridor} alternativa={alternativa}>
      <div className={pagosStyles.enLive}>
        <VistaPago
          cobro={cobro}
          pagos={pagos}
          compra={{ titulo: reserva.titulo, foto: reserva.foto, vendedor: reserva.vendedorNombre, monto: reserva.precio, moneda: reserva.moneda }}
          reservado={abierta}
          onVolver={onCerrar}
          onVisto={marcarAvisado}
          onSoltar={async () => {
            const error = await accion(onLiberar);
            if (!error) onCerrar();
            return error;
          }}
        />
      </div>
    </Hoja>
  );
}
