import { VerificadoBadge } from './verificado-badge';

type Props = { nombre: string; verificado?: boolean; className?: string };

/** El nombre se corta; la insignia baja de renglón antes que taparse. */
export function NombreVendedor({ nombre, verificado, className = '' }: Props) {
  return (
    <span className={`flex min-w-0 max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 ${className}`}>
      <span className="min-w-0 max-w-full truncate">{nombre}</span>
      {verificado && <VerificadoBadge />}
    </span>
  );
}
