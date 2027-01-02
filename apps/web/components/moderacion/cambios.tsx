import type { ReactNode } from 'react';
import { CATEGORIAS, getSubcategoria } from '@/lib/categorias/catalogo';

const CAMPOS = [['titulo', 'Título'], ['descripcion', 'Descripción'], ['categoria', 'Categoría'], ['subcategoria', 'Subcategoría']] as const;

export type Valores = Partial<Record<(typeof CAMPOS)[number][0], string>>;

function legible(campo: string, valor = '') {
  if (campo === 'categoria') return CATEGORIAS.find((c) => c.id === valor)?.nombre ?? valor;
  if (campo === 'subcategoria') return getSubcategoria(valor)?.nombre ?? valor;
  return valor;
}

export function Bloque({ titulo, ahora, children }: { titulo: string; ahora?: boolean; children: ReactNode }) {
  return (
    <div className={`grid gap-0.5 rounded-2xl px-3.5 py-2.5 ${ahora ? 'bg-remata-surface-ice' : 'bg-remata-surface-muted'}`}>
      <b className="text-xs text-remata-secondary">{titulo}</b>
      {children}
    </div>
  );
}

/** Antes y después de lo que cambió, y nada más. */
export function Cambios({ antes, despues, children }: { antes: Valores; despues: Valores; children?: ReactNode }) {
  return (
    <div className="grid gap-2 [overflow-wrap:anywhere]">
      {CAMPOS.filter(([campo]) => despues[campo] !== undefined).map(([campo, nombre]) => (
        <div key={campo} className="grid gap-2">
          <Bloque titulo={`${nombre}, antes`}><span className="whitespace-pre-line">{legible(campo, antes[campo])}</span></Bloque>
          <Bloque titulo={`${nombre}, ahora`} ahora><span className="whitespace-pre-line">{legible(campo, despues[campo])}</span></Bloque>
        </div>
      ))}
      {children}
    </div>
  );
}

export const fotosQuitadas = (n: number) => (n === 1 ? 'Foto quitada' : `${n} fotos quitadas`);
export const quedanFotos = (n: number) => (n === 1 ? 'Queda 1 foto' : `Quedan ${n} fotos`);
