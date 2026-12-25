import { conLimite, LIMITE_MS } from './con-limite';
import type { FuenteLives, Respuesta } from './types';

export type ResultadoCompra =
  | { tipo: 'ganado'; reservaId: string; venceEn: string }
  | { tipo: 'precio'; precio: number; mensaje: string }
  | { tipo: 'lista'; quitado: boolean; mensaje: string }
  | { tipo: 'no_disponible'; codigo: string; mensaje: string }
  | { tipo: 'error' | 'moderador'; mensaje: string }
  | { tipo: 'ignorado' };

const SIN_CONFIRMAR = 'No pudimos confirmar la compra. Revisá tu conexión e intentá de nuevo.';
const NO_DISPONIBLE = ['SUBASTA_TERMINADA', 'RESERVA_VENCIDA_PREVIA'];

export function crearCompra(
  fuente: Pick<FuenteLives, 'reservar' | 'reservas'>,
  { limiteMs = LIMITE_MS, alLlegarTarde }: { limiteMs?: number; alLlegarTarde?: () => void } = {},
) {
  const enCurso = new Set<string>();

  // Una respuesta perdida puede haber reservado igual: se confirma contra las reservas.
  async function reservaPropia(liveProductoId: string): Promise<ResultadoCompra | null> {
    try {
      const reservas = await conLimite(fuente.reservas(), limiteMs);
      const mia = reservas.find((r) => r.liveProductoId === liveProductoId && r.estado === 'abierta');
      return mia ? { tipo: 'ganado', reservaId: mia.id, venceEn: mia.venceEn } : null;
    } catch (error) {
      console.error('comprar: no se pudieron consultar las reservas', error);
      return null;
    }
  }

  return async function comprar(item: { id: string; precio: number }): Promise<ResultadoCompra> {
    if (enCurso.has(item.id)) return { tipo: 'ignorado' };
    enCurso.add(item.id);
    const pedido = Promise.resolve().then(() => fuente.reservar(item.id, item.precio));
    try {
      const respuesta: Respuesta = await conLimite(pedido, limiteMs);
      if (respuesta.ok) {
        return { tipo: 'ganado', reservaId: respuesta.reservaId ?? '', venceEn: respuesta.venceEn ?? '' };
      }
      const { codigo, error, precio } = respuesta;
      if (codigo === 'MODERADOR_NO_PUEDE_COMPRAR') return { tipo: 'moderador', mensaje: error };
      if (codigo === 'PRECIO_CAMBIO' && precio !== undefined) return { tipo: 'precio', precio, mensaje: error };
      if (codigo === 'PRODUCTO_PROXIMAMENTE' || codigo === 'PRODUCTO_QUITADO') {
        return { tipo: 'lista', quitado: codigo === 'PRODUCTO_QUITADO', mensaje: error };
      }
      if (codigo && NO_DISPONIBLE.includes(codigo)) return { tipo: 'no_disponible', codigo, mensaje: error };
      // Sin código no hubo respuesta de la base: la reserva puede haber quedado hecha.
      if (codigo === null || codigo === 'PRODUCTO_RESERVADO') {
        const mia = await reservaPropia(item.id);
        if (mia) return mia;
      }
      return { tipo: 'error', mensaje: error };
    } catch (error) {
      console.error('comprar: sin respuesta', error);
      pedido.then(() => alLlegarTarde?.(), () => {});
      return (await reservaPropia(item.id)) ?? { tipo: 'error', mensaje: SIN_CONFIRMAR };
    } finally {
      enCurso.delete(item.id);
    }
  };
}
