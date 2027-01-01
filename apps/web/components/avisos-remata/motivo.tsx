export function Motivo({ texto, titulo = 'Motivo que escribió Remata' }: { texto: string; titulo?: string }) {
  return (
    <div className="rounded-xl bg-remata-surface-muted p-3 text-left [overflow-wrap:anywhere]">
      <b className="block text-xs">{titulo}</b>
      <span className="text-sm">{texto}</span>
    </div>
  );
}
