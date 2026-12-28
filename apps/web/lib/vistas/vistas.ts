// Cuenta vistas sin molestar: si algo falla, la persona no ve nada.
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

export type TipoVista = 'live' | 'subasta';

const ESPERA_VISTA_MS = 3000;
const AGRUPAR_MS = 500;
const POR_PEDIDO = 50;
const CLAVE_VISITANTE = 'remata.visitante';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lo único que se usa del cliente de Supabase. */
type ClienteVistas = {
  rpc(
    funcion: 'registrar_vistas',
    args: { p_tipo: TipoVista; p_ids: string[]; p_visitante: string },
  ): PromiseLike<{ error: { message: string } | null }>;
};

const enviados = new Set<string>();
const pendientes: Record<TipoVista, string[]> = { live: [], subasta: [] };
let envio: ReturnType<typeof setTimeout> | undefined;
let enMemoria: string | undefined;

// randomUUID solo existe en contextos seguros (https o localhost).
function uuidNuevo() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (n) => n.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function visitante() {
  if (enMemoria) return enMemoria;
  try {
    const guardado = window.localStorage.getItem(CLAVE_VISITANTE);
    if (guardado && UUID.test(guardado)) return (enMemoria = guardado);
  } catch {
    // Almacenamiento bloqueado: queda el de memoria.
  }
  enMemoria = uuidNuevo();
  try {
    window.localStorage.setItem(CLAVE_VISITANTE, enMemoria);
  } catch {
    // Igual.
  }
  return enMemoria;
}

async function enviar(tipo: TipoVista, ids: string[]) {
  try {
    const cliente = createBrowserSupabaseClient() as unknown as ClienteVistas | null;
    if (!cliente) return;
    const { error } = await cliente.rpc('registrar_vistas', { p_tipo: tipo, p_ids: ids, p_visitante: visitante() });
    if (!error) return;
  } catch {
    // Sin aviso ni reintento: se prueba de nuevo si se vuelve a ver.
  }
  for (const id of ids) enviados.delete(`${tipo}:${id}`);
}

function anotar(tipo: TipoVista, id: string) {
  const clave = `${tipo}:${id}`;
  if (enviados.has(clave)) return;
  enviados.add(clave);
  pendientes[tipo].push(id);
  envio ??= setTimeout(() => {
    envio = undefined;
    for (const t of ['subasta', 'live'] as const) {
      const ids = pendientes[t].splice(0);
      for (let i = 0; i < ids.length; i += POR_PEDIDO) void enviar(t, ids.slice(i, i + POR_PEDIDO));
    }
  }, AGRUPAR_MS);
}

/** Registra la vista tras 3 segundos seguidos con la pestaña a la vista. Devuelve cómo dejar de mirar. */
export function mirar(tipo: TipoVista, id: string): () => void {
  let espera: ReturnType<typeof setTimeout> | undefined;
  const contar = () => {
    clearTimeout(espera);
    if (document.visibilityState === 'visible') espera = setTimeout(() => anotar(tipo, id), ESPERA_VISTA_MS);
  };
  contar();
  document.addEventListener('visibilitychange', contar);
  return () => {
    clearTimeout(espera);
    document.removeEventListener('visibilitychange', contar);
  };
}

type Tarjeta = { tipo: TipoVista; id: string; parar?: () => void };
const tarjetas = new Map<Element, Tarjeta>();
let observador: IntersectionObserver | undefined;

function alCruzar(entradas: IntersectionObserverEntry[]) {
  for (const entrada of entradas) {
    const tarjeta = tarjetas.get(entrada.target);
    if (!tarjeta) continue;
    // El margen cubre el redondeo del navegador justo en la mitad.
    if (entrada.isIntersecting && entrada.intersectionRatio >= 0.49) {
      tarjeta.parar ??= mirar(tarjeta.tipo, tarjeta.id);
    } else {
      tarjeta.parar?.();
      tarjeta.parar = undefined;
    }
  }
}

/** Como `mirar`, pero solo mientras al menos la mitad del elemento está en pantalla. */
export function observarTarjeta(elemento: Element, tipo: TipoVista, id: string): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => {};
  observador ??= new IntersectionObserver(alCruzar, { threshold: 0.5 });
  tarjetas.set(elemento, { tipo, id });
  observador.observe(elemento);
  return () => {
    tarjetas.get(elemento)?.parar?.();
    tarjetas.delete(elemento);
    observador?.unobserve(elemento);
    if (tarjetas.size) return;
    observador?.disconnect();
    observador = undefined;
  };
}
