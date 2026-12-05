import type { Database, ModalidadEntrega } from '@/lib/supabase/types';

export type { ModalidadEntrega };

export type CoordinacionEntregaRow = Database['public']['Tables']['coordinacion_entrega']['Row'];

/** Propuesta de entrega vigente de una orden (a lo sumo una por orden). */
export type CoordinacionEntrega = {
  ordenId: string;
  modalidad: ModalidadEntrega;
  direccion: string | null;
  horario: string;
  propuestoPor: string;
  confirmadoCompradorEn: string | null;
  confirmadoVendedorEn: string | null;
  /** Se envía al confirmar para no aceptar una propuesta que cambió. */
  revision: number;
};

export const MODALIDAD_ENTREGA_LABELS: Record<ModalidadEntrega, string> = {
  delivery: 'Delivery a domicilio',
  pickup: 'Pickup (retiro en persona)',
};

const FORMATO_HORARIO = new Intl.DateTimeFormat('es-BO', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'America/La_Paz',
});

/** Horario en hora de Bolivia; zona fija para que servidor y cliente rendericen igual. */
export function formatHorarioEntrega(horario: string): string {
  return FORMATO_HORARIO.format(new Date(horario));
}

export function mapearCoordinacionEntrega(row: CoordinacionEntregaRow): CoordinacionEntrega {
  return {
    ordenId: row.orden_id,
    modalidad: row.modalidad,
    direccion: row.direccion,
    horario: row.horario,
    propuestoPor: row.propuesto_por,
    confirmadoCompradorEn: row.confirmado_comprador_en,
    confirmadoVendedorEn: row.confirmado_vendedor_en,
    revision: row.revision,
  };
}
