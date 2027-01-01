'use client';

import { formatPrecio } from '@/lib/subastas/format';
import { ConfirmarAccion } from './confirmar-accion';

export type AccionSubasta = 'ocultar' | 'restaurar' | 'cancelar';
export type SubastaModerable = {
  subasta_id: string; titulo: string; precio: number; moneda: string; total_pujas: number; estado: string;
};

function textos(accion: AccionSubasta, { total_pujas: n, estado }: SubastaModerable) {
  const pujas = `${n} ${n === 1 ? 'puja' : 'pujas'}`;
  if (accion === 'ocultar') {
    return n > 0 ? {
      titulo: '¿Ocultar esta subasta?', intro: `Esta subasta ya tiene ${pujas}.`, si: 'Sí, ocultar', hecho: 'Ocultamos la subasta.',
      consecuencias: ['Deja de verse y queda frenada: nadie más puede pujar.',
        'Si la restaurás, no sigue sola: el vendedor decide si la reinicia o la archiva.',
        'Si la reinicia, las pujas anteriores no cuentan.', 'Las pujas quedan guardadas.',
        'Quienes pujaron ven “Remata ocultó esta subasta” en Mis pujas, sin el motivo.'],
    } : {
      titulo: '¿Ocultar esta subasta?', intro: 'Todavía no tiene pujas.', si: 'Sí, ocultar', hecho: 'Ocultamos la subasta.',
      consecuencias: ['Deja de verse y nadie puede pujar.', 'Se puede restaurar y vuelve como estaba.',
        'Si para entonces venció el plazo, el vendedor decide si la reinicia o la archiva.'],
    };
  }
  if (accion === 'restaurar') {
    const frenada = estado === 'frenada';
    return {
      titulo: '¿Restaurar esta subasta?', si: 'Sí, restaurar', hecho: 'Restauramos la subasta.',
      intro: frenada ? `Estaba frenada con ${pujas}.` : 'No tiene pujas.',
      consecuencias: frenada
        ? ['No vuelve a correr sola.', 'El vendedor decide si la reinicia o la archiva.', 'Las pujas anteriores no pasan a la nueva.']
        : ['Vuelve a verse como estaba.', 'Si venció el plazo o la cuenta sigue en revisión, queda frenada: el vendedor la reinicia o la archiva.'],
    };
  }
  return {
    titulo: '¿Cancelar esta subasta?', intro: 'Se termina para siempre. Si solo querés revisarla, mejor ocultala.',
    si: 'Cancelar la subasta', hecho: 'Cancelamos la subasta.',
    consecuencias: ['Se cierra sin ganador.', 'No se puede restaurar.',
      ...(n > 0 ? ['Las pujas quedan guardadas.', 'Quienes pujaron ven “Remata canceló esta subasta” en Mis pujas, sin el motivo.'] : [])],
  };
}

export function DialogoSubasta({ accion, subasta, onCerrar, onHecho, onRefrescar }: {
  accion: AccionSubasta; subasta: SubastaModerable; onCerrar(): void; onHecho(texto: string): void; onRefrescar(): void;
}) {
  const t = textos(accion, subasta);
  return (
    <ConfirmarAccion titulo={t.titulo} intro={t.intro} consecuencias={t.consecuencias} quien="El vendedor" si={t.si}
      esGrave={accion === 'cancelar'} onCerrar={onCerrar} onRefrescar={onRefrescar}
      pedir={() => ({ tipo: accion, id: subasta.subasta_id })}
      onHecho={(data) => onHecho(data.frenada ? 'Restauramos la subasta. Quedó frenada: el vendedor la reinicia o la archiva.' : t.hecho)}>
      <div className="rounded-2xl border border-remata-line p-3">
        <b className="block">{subasta.titulo}</b>
        <span className="text-sm text-remata-secondary">
          {formatPrecio(subasta.precio, subasta.moneda)} · {subasta.total_pujas} {subasta.total_pujas === 1 ? 'puja' : 'pujas'}
        </span>
      </div>
    </ConfirmarAccion>
  );
}
