/** Una opción de una lista para elegir, con su explicación. */
export function Opcion({ grupo, titulo, detalle, elegida, disabled, onElegir }: {
  grupo: string; titulo: string; detalle?: string; elegida: boolean; disabled?: boolean; onElegir(): void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border border-remata-line px-3 py-2 has-checked:border-remata-accent has-checked:bg-remata-surface-muted">
      <input type="radio" name={grupo} checked={elegida} disabled={disabled} onChange={onElegir}
        className="mt-0.5 size-5 shrink-0 accent-remata-accent" />
      <span className="min-w-0"><b className="block">{titulo}</b>{detalle && <span className="text-sm text-remata-secondary">{detalle}</span>}</span>
    </label>
  );
}
