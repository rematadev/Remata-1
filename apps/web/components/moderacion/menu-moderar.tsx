'use client';

import { ShieldCheck, X } from 'lucide-react';
import { Dialogo } from '@/components/admin/comun';

export type Opcion<T extends string> = { clave: T; titulo: string; detalle: string; grave?: boolean };

export function BotonEquipo({ onClick, className }: { onClick(): void; className: string }) {
  return (
    <button type="button" aria-haspopup="dialog" onClick={onClick} className={className}>
      <ShieldCheck size={20} aria-hidden="true" />Moderar como Remata
    </button>
  );
}

export function MenuModerar<T extends string>({ opciones, onElegir, onCerrar }: {
  opciones: Opcion<T>[]; onElegir(clave: T): void; onCerrar(): void;
}) {
  return (
    <Dialogo titulo="Moderar" onCerrar={onCerrar}>
      <p className="text-sm text-remata-secondary">Equipo de Remata</p>
      {opciones.map((o) => (
        <button key={o.clave} type="button" onClick={() => onElegir(o.clave)}
          className={`min-h-11 rounded-2xl border px-4 py-2 text-left ${o.grave ? 'border-remata-red-live text-remata-red-live' : 'border-remata-control-outline'}`}>
          <b className="block">{o.titulo}</b><span className="text-sm text-remata-secondary">{o.detalle}</span>
        </button>
      ))}
      <button type="button" onClick={onCerrar}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-remata-control-outline px-5 font-bold">
        <X size={20} aria-hidden="true" />Cerrar
      </button>
    </Dialogo>
  );
}
