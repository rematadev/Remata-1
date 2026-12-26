import type { SupabasePublicClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';
import { formatPrecioCentavos } from '@/lib/subastas/format';

export type AvisoReserva = Pick<Database['public']['Tables']['live_avisos']['Row'],
  'id' | 'reserva_id' | 'tipo' | 'titulo' | 'comprador_nombre' | 'precio' | 'moneda'>;
/** `venta` no se muestra: solo cierra el cartel de esa compra. */
export type AvisoVisible = AvisoReserva & { tipo: Exclude<AvisoReserva['tipo'], 'venta'> };
/** El vendedor recibe los de todos sus lives; quien modera, los del live donde ayuda. */
export type AlcanceAvisos = { columna: 'vendedor_id' | 'live_id'; id: string };
export type FuenteAvisos = {
  /** Los últimos, del más viejo al más nuevo. */
  leer(): Promise<AvisoReserva[]>;
  suscribir(alCambiar: () => void): () => void;
};

export function textoAviso(aviso: AvisoVisible, comoConfirmar: string, esVendedor = false) {
  const quien = aviso.comprador_nombre ?? 'Alguien';
  const precio = formatPrecioCentavos(Number(aviso.precio), aviso.moneda);
  switch (aviso.tipo) {
    case 'compra': return { titulo: `${quien} compró ${aviso.titulo}`, detalle: `${precio} · Falta que pague.` };
    case 'pago': return { titulo: `${quien} avisó que pagó ${aviso.titulo}`, detalle: `${precio} · ${comoConfirmar}` };
    case 'pago_qr': return { titulo: `${quien} pagó ${aviso.titulo}`, detalle: `${precio} · Quedó vendido.${esVendedor ? ' Tu plata está asegurada.' : ''}` };
    case 'cancelacion': return { titulo: `${quien} ya no quiere ${aviso.titulo}`, detalle: `${precio} · Se canceló la reserva.` };
  }
}

export function crearFuenteAvisos(cliente: SupabasePublicClient, { columna, id }: AlcanceAvisos): FuenteAvisos {
  return {
    async leer() {
      const { data, error } = await cliente.schema('public').from('live_avisos')
        .select('id, reserva_id, tipo, titulo, comprador_nombre, precio, moneda')
        .eq(columna, id).order('created_at', { ascending: false }).limit(20);
      if (error) throw Error('No pudimos leer los avisos.');
      return data.reverse();
    },
    suscribir(alCambiar) {
      let cerrado = false;
      let canal: ReturnType<typeof cliente.channel> | undefined;
      const abrir = () => {
        if (cerrado) return;
        canal = cliente.channel(`avisos-${crypto.randomUUID()}`)
          .on('postgres_changes', { schema: 'public', table: 'live_avisos', event: 'INSERT', filter: `${columna}=eq.${id}` }, alCambiar);
        canal.subscribe((estado) => { if (estado === 'SUBSCRIBED') alCambiar(); });
      };
      // Autenticar antes de unirse: un canal anónimo no recibe filas protegidas.
      void cliente.realtime.setAuth().then(abrir, abrir);
      return () => { cerrado = true; if (canal) void cliente.removeChannel(canal); };
    },
  };
}
