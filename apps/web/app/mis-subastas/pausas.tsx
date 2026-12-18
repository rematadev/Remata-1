import { createServerSupabaseClient } from '@/lib/supabase/server';
import { resolverPausa } from './resolver-pausa';

type Pausa = { id: string; titulo: string; precio_base: number; moneda: string };
type Consulta = (nombre: 'mis_pausas') => PromiseLike<{ data: Pausa[] | null; error: object | null }>;

export default async function Pausas() {
  const db = await createServerSupabaseClient();
  if (!db) return null;
  const consultar = db.rpc.bind(db) as Consulta;
  const { data, error } = await consultar('mis_pausas');
  if (error) return <p role="alert">No pudimos consultar las subastas pausadas. Volvé a cargar la página.</p>;
  if (!data?.length) return null;
  return (
    <section className="mt-6 rounded-xl bg-remata-sand p-4">
      <h2 className="font-bold">Subastas pausadas</h2>
      <p className="text-sm">La original queda archivada con su historial. La nueva empieza sin pujas.</p>
      {data.map(p => (
        <form key={p.id} action={resolverPausa} className="mt-4 border-t pt-4">
          <input type="hidden" name="id" value={p.id} />
          <h3 className="font-semibold">{p.titulo} · Base: {p.moneda} {p.precio_base}</h3>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label>Duración <select name="horas" required className="rounded-lg bg-white p-2">
              <option value="">Elegí un plazo</option>
              {[1,3,6,12,24,72,168].map(h => <option key={h} value={h}>{h < 24 ? `${h} h` : `${h / 24} ${h === 24 ? 'día' : 'días'}`}</option>)}
            </select></label>
            <button className="button-primary px-4" name="accion" value="reiniciar">Empezar una subasta nueva</button>
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer">Archivar sin volver a publicar</summary>
            <p>Esta decisión es definitiva. No podrás reiniciar esta subasta.</p>
            <button formNoValidate className="py-3 font-semibold underline" name="accion" value="archivar">Confirmar archivo</button>
          </details>
        </form>
      ))}
    </section>
  );
}
