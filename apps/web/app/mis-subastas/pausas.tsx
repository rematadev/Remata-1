import { TarjetaSubasta } from '@/components/avisos-remata/tarjeta-subasta';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { resolverPausa } from './resolver-pausa';

type Pausa = { id: string; titulo: string; precio_base: number; moneda: string };
type Consulta = (nombre: 'mis_pausas') => PromiseLike<{ data: Pausa[] | null; error: object | null }>;

/** Frenadas que Remata ocultó y restauró: mismas decisiones, con su motivo. */
type Restaurada = { titulo: string; foto?: string; motivo: string };

const reiniciar = resolverPausa.bind(null, 'reiniciar');
const archivar = resolverPausa.bind(null, 'archivar');

function Duracion() {
  return (
    <label>Duración <select name="horas" required className="min-h-11 rounded-lg bg-white p-2">
      <option value="">Elegí un plazo</option>
      {[1,3,6,12,24,72,168].map(h => <option key={h} value={h}>{h < 24 ? `${h} h` : `${h / 24} ${h === 24 ? 'día' : 'días'}`}</option>)}
    </select></label>
  );
}

export default async function Pausas({ restauradas = new Map<string, Restaurada>() }: { restauradas?: Map<string, Restaurada> } = {}) {
  const db = await createServerSupabaseClient();
  if (!db) return null;
  const consultar = db.rpc.bind(db) as Consulta;
  const { data, error } = await consultar('mis_pausas');
  if (error) return <p role="alert">No pudimos consultar las subastas pausadas. Volvé a cargar la página.</p>;
  if (!data?.length) return null;
  const deRemata = data.flatMap(p => {
    const aviso = restauradas.get(p.id);
    return aviso ? [{ id: p.id, ...aviso }] : [];
  });
  const otras = data.filter(p => !restauradas.has(p.id));
  return (
    <>
    {deRemata.length > 0 && (
      <section aria-label="Subastas frenadas por Remata" className="mt-4 grid gap-3 sm:grid-cols-2">
        {deRemata.map(({ id, ...tarjeta }) => (
          <TarjetaSubasta key={id} estado="frenada" {...tarjeta}>
            <p className="text-sm text-remata-secondary">Elegí qué hacer. Si la reiniciás, empieza de cero y las pujas anteriores no cuentan.</p>
            <form action={reiniciar} className="grid gap-2">
              <input type="hidden" name="id" value={id} />
              <Duracion />
              <button className="button-primary min-h-11 px-4" type="submit">Reiniciar subasta</button>
              <details className="text-sm">
                <summary className="button-secondary min-h-11 w-full cursor-pointer px-4">Archivar</summary>
                <p className="mt-2">Esta decisión es definitiva. No podrás reiniciar esta subasta.</p>
                <button formNoValidate className="min-h-11 font-semibold underline" formAction={archivar}>Confirmar archivo</button>
              </details>
            </form>
          </TarjetaSubasta>
        ))}
      </section>
    )}
    {otras.length > 0 && (
    <section className="mt-6 rounded-xl bg-remata-sand p-4">
      <h2 className="font-bold">Subastas pausadas</h2>
      <p className="text-sm">La original queda archivada con su historial. La nueva empieza sin pujas.</p>
      {otras.map(p => (
        <form key={p.id} action={reiniciar} className="mt-4 border-t pt-4">
          <input type="hidden" name="id" value={p.id} />
          <h3 className="font-semibold">{p.titulo} · Base: {p.moneda} {p.precio_base}</h3>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Duracion />
            <button className="button-primary px-4" type="submit">Empezar una subasta nueva</button>
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer">Archivar sin volver a publicar</summary>
            <p>Esta decisión es definitiva. No podrás reiniciar esta subasta.</p>
            <button formNoValidate className="py-3 font-semibold underline" formAction={archivar}>Confirmar archivo</button>
          </details>
        </form>
      ))}
    </section>
    )}
    </>
  );
}
