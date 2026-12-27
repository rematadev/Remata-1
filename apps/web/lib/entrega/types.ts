import type { ModalidadEntrega } from '@/lib/supabase/types';

export type { ModalidadEntrega };

/** Coordinación de una orden, como la recibe el despacho. */
export type CoordinacionEntrega = {
  ordenId: string;
  modalidad: ModalidadEntrega;
  direccion: string | null;
  horario: string;
  propuestoPor: string;
  confirmadoCompradorEn: string | null;
  confirmadoVendedorEn: string | null;
  revision: number;
};
