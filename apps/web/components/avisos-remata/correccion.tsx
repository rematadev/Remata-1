import { Pencil } from 'lucide-react';
import { Bloque, Cambios, fotosQuitadas, quedanFotos } from '@/components/moderacion/cambios';
import type { AvisoRemata } from '@/lib/avisos-remata/leer';
import { AvisoCerrable } from './aviso-cerrable';
import { Motivo } from './motivo';

/** «Remata corrigió esta publicación», para quien vende. `quedan` solo si se sabe. */
export function AvisoCorreccion({ aviso: a, titulo, foto, quedan }: {
  aviso: AvisoRemata; titulo: string; foto?: string | null; quedan?: number;
}) {
  return (
    <AvisoCerrable id={`correccion:${a.id}`}>
      <div className="flex min-w-0 items-center gap-3">
        {foto && <img src={foto} alt="" className="size-14 shrink-0 rounded-xl object-cover" />}
        <b className="min-w-0 [overflow-wrap:anywhere]">{titulo}</b>
      </div>
      <p className="flex items-center gap-2 font-bold"><Pencil size={20} aria-hidden="true" />Remata corrigió esta publicación</p>
      <Cambios antes={a.antes ?? {}} despues={a.despues ?? {}}>
        {!!a.fotos_quitadas && (
          <Bloque titulo={fotosQuitadas(a.fotos_quitadas)}>
            <span>{quedan ? quedanFotos(quedan) : 'Ya no se ve en tu publicación.'}</span>
          </Bloque>
        )}
      </Cambios>
      <Motivo titulo="Motivo" texto={a.motivo} />
    </AvisoCerrable>
  );
}
