import { redirect } from 'next/navigation';
import Link from 'next/link';
import Pausas from './pausas';
import { AvisoCerrable } from '@/components/avisos-remata/aviso-cerrable';
import { TarjetaSubasta } from '@/components/avisos-remata/tarjeta-subasta';
import { leerMiApelacion } from '@/lib/apelaciones/leer';
import { leerAvisos, leerSituacion } from '@/lib/avisos-remata/leer';
import { decisionesSobreSubastas, retirada } from '@/lib/avisos-remata/subastas';
import { ReservasPendientes } from '@/components/lives/reservas-pendientes';
import { Archivados } from '@/components/publicar/archivados';
import { SinPublicar } from '@/components/publicar/sin-publicar';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getCurrentUser } from '@/lib/auth/queries/get-current-user';
import { getSubastasPorVendedor } from '@/lib/subastas/queries';
import { getOrdenesDeSubastas } from '@/lib/subastas/queries-plazos';
import { VolverAPublicar } from '@/components/cobros/volver-a-publicar';
import { SubastaCard } from '@/components/subastas/subasta-card';
import { getOrdenesLive } from '@/lib/subastas/queries-ordenes-live';
import { OrdenLiveFila } from '@/components/ordenes/orden-live-fila';
import { FeedRealtimeRefresher } from '@/components/subastas/feed-realtime-refresher';
import { estaEnJuego, pausadasAlFinal } from '@/lib/subastas/pausa';
import type { EstadoSubasta } from '@/lib/supabase/types';
import type { Route } from 'next';

export const dynamic = 'force-dynamic';

const TABS = [
  { key: 'activas', label: 'Activas', filtro: 'activa' },
  { key: 'finalizadas', label: 'Finalizadas', filtro: 'finalizada' },
  { key: 'todas', label: 'Todas', filtro: null },
] as const;

// Una cancelada también terminó: por ejemplo, cuando el producto se vendió en un live.
const terminada = (s: { estado: EstadoSubasta }) => s.estado === 'finalizada' || s.estado === 'cancelada';

const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;

type TabKey = typeof TABS[number]['key'];

type MisSubastasPageProps = {
  searchParams: Promise<{ tab?: string; pausa?: string }>;
};

export default async function MisSubastasPage({ searchParams }: MisSubastasPageProps) {
  const params = await searchParams;
  const currentUser = await getCurrentUser();

  if (currentUser.status !== 'authenticated') {
    redirect('/auth?redirect=/mis-subastas');
  }

  const [todasLasSubastas, ventasLive] = await Promise.all([
    getSubastasPorVendedor(currentUser.user.id),
    getOrdenesLive(currentUser.user.id, 'vendedor'),
  ]);

  const db = await createServerSupabaseClient();
  type Aviso = { id: string; titulo: string };
  const consultar = db?.rpc.bind(db) as ((nombre: 'mis_resultados_retenidos') => PromiseLike<{ data: Aviso[] | null; error: object | null }>) | undefined;
  const avisos = await consultar?.('mis_resultados_retenidos');

  // null: no se pudo leer. Sin base (modo muestra) no hay avisos.
  const [avisosRemata, situacion] = db ? await Promise.all([leerAvisos(db), leerSituacion(db)]) : [[], null];
  const decisiones = decisionesSobreSubastas(avisosRemata ?? []);
  const reactivada = situacion?.cuenta.estado === 'habilitada' && situacion.cuenta.accion === 'reactivar'
    ? situacion.cuenta
    : null;
  // Null: nadie apeló o no se pudo leer; el aviso sale igual con su motivo.
  const aceptada = reactivada && db ? (await leerMiApelacion(db))?.apelacion?.estado === 'habilitada' : false;
  const propias = new Map(todasLasSubastas.map((s) => [s.id, s]));
  const datos = (id: string, titulo: string | null) => {
    const producto = propias.get(id)?.producto;
    return { titulo: producto?.titulo ?? titulo ?? 'Tu subasta', foto: producto?.fotos[0] };
  };
  const retiradas = [...decisiones.values()].filter(retirada);
  // Las frenadas las muestra Pausas, con sus botones; acá solo las que volvieron a correr o terminaron.
  const vueltas = [...decisiones.values()].filter((a) => {
    const estado = propias.get(a.objetivo_id)?.estado;
    return a.accion === 'subasta_restaurada' && estado !== undefined && estado !== 'cancelada';
  });
  const restauradas = new Map([...decisiones.values()]
    .filter((a) => a.accion === 'subasta_restaurada')
    .map((a) => [a.objetivo_id, { ...datos(a.objetivo_id, a.titulo), motivo: a.motivo }]));
  // Lo retirado tiene su recuadro arriba: no se repite como una cancelada cualquiera.
  const enLista = todasLasSubastas.filter((s) => !retirada(decisiones.get(s.id)));

  // Tab activo
  const tabActivo: TabKey = TABS.some((t) => t.key === params.tab)
    ? (params.tab as TabKey)
    : 'activas';

  const tabConfig = TABS.find((t) => t.key === tabActivo)!;

  // Filtrar por estado
  const subastasFiltradas = tabConfig.filtro === 'activa'
    ? pausadasAlFinal(enLista.filter((s) => estaEnJuego(s.estado)))
    : tabConfig.filtro
      ? enLista.filter(terminada)
      : enLista;

  const ordenes = await getOrdenesDeSubastas(todasLasSubastas.filter((s) => s.estado === 'finalizada').map((s) => s.id));

  // La página abre en Activas: sin este aviso, la venta caída queda escondida en Finalizadas.
  const caidas = tabActivo !== 'activas' ? [] : todasLasSubastas.filter((s) => {
    const orden = ordenes.get(s.id);
    return orden?.sinPago && !orden.republicadoId && orden.canceladaEn && Date.now() - Date.parse(orden.canceladaEn) < SEMANA_MS;
  });

  // Contadores para badges
  const contadores: Record<TabKey, number> = {
    activas: enLista.filter((s) => estaEnJuego(s.estado)).length,
    finalizadas: enLista.filter(terminada).length,
    todas: enLista.length,
  };

  return (
    <main className="container-shell py-6 sm:py-8">
      <FeedRealtimeRefresher />
      <div className="mx-auto max-w-5xl">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-remata-ink">
              Mis publicaciones
            </h1>
            <p className="mt-1 text-sm text-remata-stone">
              Gestioná todas las subastas que publicaste.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
            <Link href={'/lives/estudio' as Route} className="button-secondary px-5">
              Transmitir en vivo
            </Link>
            <Link href="/publicar" className="button-primary px-5">
              + Nueva subasta
            </Link>
          </div>
        </div>

        {reactivada && (
          <AvisoCerrable id={`cuenta:${reactivada.desde}`}>
            <p className="font-bold">{aceptada && 'Aceptamos tu apelación. '}Tu cuenta está habilitada otra vez.</p>
            {reactivada.motivo && <p className="text-sm [overflow-wrap:anywhere]">{aceptada ? 'Respuesta de Remata' : 'Motivo'}: “{reactivada.motivo}”</p>}
          </AvisoCerrable>
        )}

        {avisosRemata === null && (
          <p role="alert" className="feedback-error mt-4">No pudimos cargar los avisos de Remata. Volvé a cargar la página.</p>
        )}

        {await ReservasPendientes({ userId: currentUser.user.id, rol: 'vendedor' })}

        {avisos?.error ? (
          <p role="alert">No pudimos consultar las adjudicaciones en revisión.</p>
        ) : avisos?.data?.map((aviso) => (
          <p key={aviso.id} role="status" className="mt-4 rounded-xl bg-remata-sand p-4">
            <strong>{aviso.titulo}</strong> · Adjudicación en revisión. No pidas el pago ni prepares la entrega.
          </p>
        ))}

        {caidas.map((s) => (
          <div key={s.id} role="status" className="mt-4 rounded-xl bg-remata-sand px-4 pb-1 pt-4">
            <p><strong>{s.producto.titulo}</strong> · No se pagó en 24 horas y se canceló la venta.</p>
            <Link href={`/ordenes/${s.id}` as Route} className="inline-flex min-h-11 items-center font-semibold underline">Ver y volver a publicar</Link>
          </div>
        ))}

        {params.pausa === 'error' && <p role="alert">No pudimos completar la acción. Revisá si la subasta sigue pausada.</p>}
        {params.pausa === 'archivada' && <p role="status">Subasta archivada.</p>}
        {params.pausa === 'retirada' && (
          <p role="alert">Remata ocultó o canceló esa subasta: no se puede reiniciar ni archivar.</p>
        )}

        {avisosRemata?.filter((a) => a.accion === 'tag_quitado').map((a) => (
          <AvisoCerrable key={a.id} id={`tag:${a.id}`}>
            <p className="font-bold [overflow-wrap:anywhere]">Remata quitó el tag “{a.detalle}” de tu live “{a.titulo}”.</p>
            <p className="text-sm [overflow-wrap:anywhere]">Motivo: “{a.motivo}”</p>
          </AvisoCerrable>
        ))}

        {vueltas.map((a) => (
          <AvisoCerrable key={a.id} id={`subasta:${a.id}`}>
            <p className="font-bold">Remata restauró tu subasta “{datos(a.objetivo_id, a.titulo).titulo}”.</p>
            <p className="text-sm [overflow-wrap:anywhere]">Motivo: “{a.motivo}”</p>
          </AvisoCerrable>
        ))}

        {retiradas.length > 0 && (
          <section aria-label="Subastas ocultas o canceladas por Remata" className="mt-4 grid gap-3 sm:grid-cols-2">
            {retiradas.map((a) => {
              const cancelada = a.accion === 'subasta_cancelada';
              return (
                <TarjetaSubasta key={a.id} estado={cancelada ? 'cancelada' : 'oculta'} motivo={a.motivo} {...datos(a.objetivo_id, a.titulo)}>
                  {cancelada && <p className="text-sm text-remata-secondary">No se puede volver a activar.</p>}
                </TarjetaSubasta>
              );
            })}
          </section>
        )}

        {await Pausas({ restauradas })}

        {ventasLive === null && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            No pudimos cargar tus ventas en lives. Volvé a cargar la página.
          </p>
        )}

        {ventasLive && ventasLive.length > 0 && (
          <section aria-labelledby="ventas-live-titulo" className="mt-6">
            <h2 id="ventas-live-titulo" className="text-sm font-bold text-remata-ink">Ventas en lives</h2>
            <div className="mt-2 flex flex-col gap-3">
              {ventasLive.map((orden) => (
                <OrdenLiveFila key={orden.id} orden={orden} contraparte={`Comprador: ${orden.comprador.nombreCompleto}`} />
              ))}
            </div>
          </section>
        )}

        {await SinPublicar({ userId: currentUser.user.id })}

        {await Archivados({ userId: currentUser.user.id })}

        {/* Tabs */}
        <div className="mt-6 flex flex-wrap gap-1 rounded-xl border border-black/[0.06] bg-remata-sand/30 p-1">
          {TABS.map((tab) => (
            <Link
              key={tab.key}
              href={`/mis-subastas?tab=${tab.key}` as Route}
              className={`
                flex min-h-11 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all
                ${tabActivo === tab.key
                  ? 'bg-white text-remata-ink shadow-sm'
                  : 'text-remata-stone hover:text-remata-ink'
                }
              `}
            >
              {tab.label}
              <span
                className={`
                  rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums
                  ${tabActivo === tab.key
                    ? 'bg-remata-orange text-white'
                    : 'bg-remata-sand text-remata-stone'
                  }
                `}
              >
                {contadores[tab.key]}
              </span>
            </Link>
          ))}
        </div>

        {/* Grid de subastas */}
        {subastasFiltradas.length > 0 ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:gap-4">
            {subastasFiltradas.map((subasta) => {
              const orden = ordenes.get(subasta.id);
              if (!orden?.sinPago) return <SubastaCard key={subasta.id} subasta={subasta} />;
              return (
                <div key={subasta.id} className="flex flex-col gap-2">
                  <SubastaCard subasta={subasta} />
                  <p className="text-sm font-semibold text-red-700">No se pagó a tiempo</p>
                  <VolverAPublicar ordenId={orden.id} republicadoId={orden.republicadoId} />
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mt-12 text-center">
            <p className="text-4xl">📦</p>
            <p className="mt-3 text-sm font-semibold text-remata-ink">
              {tabActivo === 'activas'
                ? 'No tenés subastas activas'
                : tabActivo === 'finalizadas'
                  ? 'No tenés subastas finalizadas'
                  : 'Todavía no publicaste nada'
              }
            </p>
            <p className="mt-1 text-xs text-remata-stone">
              Publicá tu primer producto y empezá a vender.
            </p>
            <Link href="/publicar" className="button-primary mt-5 inline-flex text-xs">
              Publicar subasta
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
