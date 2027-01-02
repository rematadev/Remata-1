import { CORREGIDA_POR_REMATA, corregidaPorRemata } from '@/lib/moderacion/corregida-por-remata';
import { errorSilencio } from '@/lib/moderacion/silencio';
import { leerPagosActivos } from '../pagos-activos';
import { z } from 'zod';
import type { SupabasePublicClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/lib/supabase/types';
import { CONDICION_LABELS } from '@/lib/subastas/types';
import type { ProductoCatalogo, SinRecompra } from '../estudio/types';
import type { Live, Mensaje } from '../feed/types';
import type { ServiciosCarga } from '../carga-rapida/servicios';
import { argsPermisos, falloModeracion, limpiarUsuario, type Permisos, type RespuestaModeracion } from './modelo';

type Tablas = Database['public']['Tables'];
export type Miembro = Tablas['live_moderadores']['Row'];
export type Invitacion = Tablas['live_invitaciones']['Row'];
export type Actividad = Tablas['live_actividad']['Row'];
const permisos = z.object({ puede_chat: z.boolean(), puede_productos: z.boolean(), puede_vendido: z.boolean() });
const liveEstado = z.enum(['preparando', 'en_vivo', 'finalizado']);
const invitacionPublica = permisos.extend({ vendedor_nombre: z.string().nullable(), live_titulo: z.string(), live_estado: liveEstado });
const ver = invitacionPublica.extend({ estado: z.enum(['pendiente', 'aceptada', 'anulada', 'rechazada', 'caducada']) });
const dirigida = invitacionPublica.extend({ live_id: z.string().uuid(), invitacion_id: z.string().uuid() });
const ayudando = invitacionPublica.extend({ live_id: z.string().uuid() });
const previa = permisos.extend({ usuario_id: z.string().uuid(), nombre: z.string().nullable() });
export type InvitacionPublica = z.infer<typeof ver>;
export type Dirigida = z.infer<typeof dirigida>;
export type Ayudando = z.infer<typeof ayudando>;
export type MisAyudas = { invitaciones: Dirigida[]; ayudando: Ayudando[] };
export type Previa = z.infer<typeof previa>;
export type Gestion = { miembros: Miembro[]; invitaciones: Invitacion[]; previos: Previa[]; actividad: Actividad[]; nombres: Record<string, string> };
export type DatosLive = {
  id: string; titulo: string; vendedor: string; estado: z.infer<typeof liveEstado>; playback: string | null; poster?: string | null;
};
export type Ayuda = { miembro: Miembro | null; live: DatosLive | null; mensajes: Mensaje[] };
export type AccionVendedor =
  | { tipo: 'crear'; permisos: Permisos; nota: string }
  | { tipo: 'usuario'; nombreUsuario: string; permisos: Permisos }
  | { tipo: 'volver'; usuario: string; permisos?: Permisos }
  | { tipo: 'permisos'; usuario: string; permisos: Permisos }
  | { tipo: 'permisos_invitacion'; id: string; permisos: Permisos }
  | { tipo: 'anular'; id: string }
  | { tipo: 'quitar'; usuario: string };
export type AccionProducto =
  | { tipo: 'agregar'; id: string; precio: number }
  | { tipo: 'editar'; id: string; precio: number; descripcion: string }
  | { tipo: 'quitar'; id: string }
  | { tipo: 'ordenar'; ids: string[] }
  | { tipo: 'mostrar'; id: string }
  | { tipo: 'pasar'; desde: string | null };
export type ListaProductos = Pick<Live, 'productos' | 'productoMostradoId'>;
const pago = z.object({
  reserva_id: z.string().uuid(), live_producto_id: z.string().uuid(), titulo: z.string(), foto: z.string().nullable(),
  precio: z.number().positive(), moneda: z.string(), comprador_nombre: z.string().nullable(), vendido: z.boolean(),
  pago_reportado_en: z.string().datetime({ offset: true }).nullable(), vence_en: z.string().datetime({ offset: true }),
});
const listaPagos = z.object({ pagos: z.array(pago) });
export type PagoModeracion = z.infer<typeof pago>;
const sinRecompra = z.object({ personas: z.array(z.object({
  reserva_id: z.string().uuid(), titulo: z.string(), estado: z.enum(['vencida', 'liberada']), comprador_nombre: z.string().nullable(),
}).transform((p): SinRecompra => ({ id: p.reserva_id, titulo: p.titulo, estado: p.estado, compradorNombre: p.comprador_nombre ?? 'Un comprador' }))) });
export type FuenteModeracion = {
  /** null: no se pudo saber. */
  pagosActivos(): Promise<boolean | null>;
  sinRecompra(liveId: string): Promise<RespuestaModeracion<{ personas: SinRecompra[] }>>;
  permitirRecompra(liveId: string, reservaId: string): Promise<RespuestaModeracion>;
  listaProductos(liveId: string): Promise<RespuestaModeracion<ListaProductos>>;
  listaPagos(liveId: string): Promise<RespuestaModeracion<{ pagos: PagoModeracion[] }>>;
  confirmarPago(reservaId: string): Promise<RespuestaModeracion>;
  catalogoProductos(liveId: string): Promise<RespuestaModeracion<{ productos: ProductoCatalogo[] }>>;
  gestionarProducto(liveId: string, accion: AccionProducto): Promise<RespuestaModeracion>;
  serviciosCarga?: ServiciosCarga;
  gestion(liveId: string): Promise<Gestion>;
  /** Lo que la persona tiene para aceptar y los lives donde ya ayuda. */
  misAyudas(): Promise<MisAyudas>;
  ayuda(liveId: string): Promise<Ayuda>;
  moderando(liveId: string): Promise<boolean>;
  ver(token: string): Promise<RespuestaModeracion<InvitacionPublica>>;
  aceptar(clave: { token: string } | { id: string }): Promise<RespuestaModeracion<{ live_id: string }>>;
  rechazar(id: string): Promise<RespuestaModeracion>;
  gestionar(liveId: string, accion: AccionVendedor): Promise<RespuestaModeracion<{ token?: string }>>;
  salir(liveId: string): Promise<RespuestaModeracion>;
  enviar(liveId: string, texto: string): Promise<RespuestaModeracion>;
  ocultar(liveId: string, mensajeId: string): Promise<RespuestaModeracion>;
  suscribir(liveId: string, alcance: 'gestion' | 'ayuda' | 'membresia' | 'productos' | 'pagos', cambiar: () => void): () => void;
};

const ok = z.object({});
const token = z.object({ token: z.string().regex(/^[0-9a-f]{32}$/).optional() });
const aceptada = z.object({ live_id: z.string().uuid() });
const conPrevios = z.object({ personas: z.array(previa) });
const conAyudas = z.object({ invitaciones: z.array(dirigida), ayudando: z.array(ayudando) });
const errorRpc = z.object({ codigo: z.string(), error: z.string().optional() });
const fotos = z.array(z.string()).nullish();
const numero = z.number();
const catalogo = z.object({ productos: z.array(z.object({
  producto_id: z.string().uuid(), titulo: z.string(), fotos, precio_base: numero, puja_mas_alta: numero.nullable(),
})) });
const lista = z.object({ productos: z.array(z.object({
  live_producto_id: z.string().uuid(), producto_id: z.string().uuid(), titulo: z.string(), descripcion: z.string(), fotos,
  condicion: z.custom<keyof typeof CONDICION_LABELS>((v) => typeof v === 'string' && Object.hasOwn(CONDICION_LABELS, v)),
  precio: numero, moneda: z.string(), estado: z.enum(['disponible', 'reservado', 'vendido']), orden: numero, salio_en: z.string().nullable(),
})) });

type Rpc = PromiseLike<{ data: Json | null; error: unknown }>;
async function resultado<T extends object>(pedido: Rpc, forma: z.ZodType<T, z.ZodTypeDef, unknown>, productos = false): Promise<RespuestaModeracion<T>> {
  // No se imprime el error del transporte ni sus argumentos: una invitación lleva un token.
  try {
    const { data, error } = await pedido;
    if (corregidaPorRemata(error)) return { ok: false, codigo: 'CORREGIDA_POR_REMATA', error: CORREGIDA_POR_REMATA };
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) return falloModeracion();
    if (data.ok !== true) {
      const fallo = errorRpc.safeParse(data);
      if (data.codigo === 'SILENCIADO') return { ok: false, codigo: data.codigo, error: errorSilencio(data) };
      if (productos && fallo.success && fallo.data.error) return { ok: false, codigo: fallo.data.codigo, error: fallo.data.error };
      return falloModeracion(fallo.success ? fallo.data.codigo : undefined);
    }
    const salida = forma.safeParse(data);
    return salida.success ? { ...salida.data, ok: true } : falloModeracion();
  } catch {
    return falloModeracion();
  }
}

export function crearFuenteModeracion(cliente: SupabasePublicClient, usuario: string | null): FuenteModeracion {
  const db = cliente.schema('public');
  const pLive = (id: string) => ({ p_live_id: id });
  async function nombres(ids: (string | null)[]) {
    const unicos = [...new Set(ids.filter((id): id is string => Boolean(id)))];
    if (!unicos.length) return {};
    const { data, error } = await db.from('perfiles_publicos').select('id, nombre_completo').in('id', unicos);
    if (error) throw Error('No pudimos leer los nombres.');
    return Object.fromEntries(data.map((f) => [f.id, f.nombre_completo]));
  }
  return {
    pagosActivos: () => leerPagosActivos(db as unknown as Parameters<typeof leerPagosActivos>[0]),
    sinRecompra: (id) => resultado(db.rpc('listar_sin_recompra_live', pLive(id)), sinRecompra),
    permitirRecompra: (_id, reserva) => resultado(db.rpc('permitir_recompra_live', { p_reserva_id: reserva }), ok, true),
    listaPagos: (id) => resultado(db.rpc('listar_pagos_moderacion_live', pLive(id)).abortSignal(AbortSignal.timeout(9_000)), listaPagos),
    confirmarPago: (id) => resultado(db.rpc('confirmar_pago_reserva', { p_reserva_id: id }), ok),
    async listaProductos(id) {
      const r = await resultado(db.rpc('listar_productos_moderacion_live', pLive(id)), lista, true);
      if (!r.ok) return r;
      const ids = r.productos.map((p) => p.producto_id);
      // La lista moderada incluye borradores en preparación. Solo complementamos datos públicos bajo RLS.
      const [live, productos, subastas] = await Promise.all([
        db.from('lives').select('producto_mostrado_id').eq('id', id).maybeSingle(),
        ids.length ? db.from('productos').select('id, estado').in('id', ids) : null,
        ids.length ? db.from('subastas').select('producto_id, precio_actual, total_pujas, estado, finaliza_en').in('producto_id', ids) : null,
      ]);
      if (live.error || productos?.error || subastas?.error) return falloModeracion();
      if (!live.data) return falloModeracion('LIVE_NO_ENCONTRADO');
      const estados = new Map(productos?.data?.map((p) => [p.id, p.estado]));
      const pujas = new Map<string, number>();
      const cierres = new Map<string, string>();
      for (const s of subastas?.data ?? []) {
        if (s.total_pujas > 0) pujas.set(s.producto_id, Math.max(pujas.get(s.producto_id) ?? 0, s.precio_actual));
        if (s.estado === 'activa') cierres.set(s.producto_id, s.finaliza_en);
      }
      return { ok: true, productoMostradoId: live.data.producto_mostrado_id, productos: r.productos.map((p) => {
        const estado = estados.get(p.producto_id);
        const vendido = p.estado === 'vendido' || estado === 'vendido' || estado === 'vendido_externamente';
        const reservado = p.estado === 'reservado' || estado === 'reservado';
        return { id: p.live_producto_id, productoId: p.producto_id, liveId: id, titulo: p.titulo, descripcion: p.descripcion,
          foto: p.fotos?.[0] ?? null, detalle: CONDICION_LABELS[p.condicion], precio: p.precio, moneda: p.moneda,
          estado: vendido ? 'vendido' : reservado ? 'reservado' : 'disponible', orden: p.orden, salioEn: p.salio_en,
          pujaMasAlta: pujas.get(p.producto_id) ?? null, subastaCierraEn: cierres.get(p.producto_id) ?? null,
          venceEn: null, compradorNombre: null };
      }) };
    },
    async catalogoProductos(id) {
      const r = await resultado(db.rpc('listar_catalogo_moderacion_live', pLive(id)), catalogo, true);
      if (!r.ok) return r;
      return { ok: true, productos: r.productos.map((p) => ({ id: p.producto_id, titulo: p.titulo, foto: p.fotos?.[0] ?? null,
        precioBase: p.precio_base, pujaMasAlta: p.puja_mas_alta, enSubasta: p.puja_mas_alta !== null, detalle: '', moneda: 'BOB' })) };
    },
    gestionarProducto(id, a) {
      switch (a.tipo) {
        case 'agregar': return resultado(db.rpc('agregar_producto_live', { ...pLive(id), p_producto_id: a.id, p_precio: a.precio }), ok, true);
        case 'editar': return resultado(db.rpc('editar_producto_live', { p_live_producto_id: a.id, p_precio: a.precio, p_descripcion: a.descripcion }), ok, true);
        case 'quitar': return resultado(db.rpc('quitar_producto_live', { p_live_producto_id: a.id }), ok, true);
        case 'ordenar': return resultado(db.rpc('reordenar_productos_live', { ...pLive(id), p_ids: a.ids }), ok, true);
        case 'mostrar': return resultado(db.rpc('mostrar_producto_live', { ...pLive(id), p_live_producto_id: a.id }), ok, true);
        case 'pasar': return resultado(db.rpc('pasar_siguiente_live', { ...pLive(id), p_desde: a.desde }), ok, true);
      }
    },
    ver: (id) => resultado(db.rpc('ver_invitacion_live', { p_token: id }), ver),
    aceptar: (clave) => resultado(db.rpc('aceptar_invitacion_live', 'token' in clave ? { p_token: clave.token } : { p_invitacion_id: clave.id }), aceptada),
    rechazar: (id) => resultado(db.rpc('rechazar_invitacion_live', { p_invitacion_id: id }), ok),
    salir: (id) => resultado(db.rpc('salir_como_moderador_live', pLive(id)), ok),
    enviar: (id, texto) => resultado(db.rpc('enviar_mensaje_live', { p_live_id: id, p_texto: texto }), ok),
    ocultar: (_id, mensajeId) => resultado(db.rpc('ocultar_mensaje_live', { p_mensaje_id: mensajeId }), ok),
    gestionar(id, a) {
      const base = pLive(id);
      switch (a.tipo) {
        case 'crear': return resultado(db.rpc('crear_invitacion_live', { ...base, ...argsPermisos(a.permisos), p_nota: a.nota }), token);
        case 'usuario': return resultado(db.rpc('invitar_moderador_por_usuario_live', {
          ...base, p_nombre_usuario: limpiarUsuario(a.nombreUsuario), ...argsPermisos(a.permisos),
        }), token);
        case 'volver': return resultado(db.rpc('volver_a_sumar_moderador_live', {
          ...base, p_usuario_id: a.usuario, ...(a.permisos ? argsPermisos(a.permisos) : {}),
        }), token);
        case 'permisos': return resultado(db.rpc('cambiar_permisos_moderador_live', { ...base, p_usuario_id: a.usuario, ...argsPermisos(a.permisos) }), token);
        case 'permisos_invitacion': return resultado(db.rpc('cambiar_permisos_invitacion_live', { p_invitacion_id: a.id, ...argsPermisos(a.permisos) }), token);
        case 'anular': return resultado(db.rpc('anular_invitacion_live', { p_invitacion_id: a.id }), token);
        case 'quitar': return resultado(db.rpc('quitar_moderador_live', { ...base, p_usuario_id: a.usuario }), token);
      }
    },
    async misAyudas() {
      const r = await resultado(db.rpc('listar_mis_invitaciones_live'), conAyudas);
      if (r.ok) return { invitaciones: r.invitaciones, ayudando: r.ayudando };
      if (r.codigo === 'SIN_SESION' || r.codigo === 'CUENTA_RESTRINGIDA') return { invitaciones: [], ayudando: [] };
      throw Error(r.error);
    },
    async gestion(id) {
      const [miembros, invitaciones, actividad, previos] = await Promise.all([
        db.from('live_moderadores').select('*').eq('live_id', id).order('alta_en'),
        db.from('live_invitaciones').select('*').eq('live_id', id).eq('estado', 'pendiente').order('created_at', { ascending: false }),
        db.from('live_actividad').select('*').eq('live_id', id).order('created_at', { ascending: false }).limit(30),
        resultado(db.rpc('listar_exmoderadores_live', pLive(id)), conPrevios),
      ]);
      if (miembros.error || invitaciones.error || actividad.error || !previos.ok) throw Error('No pudimos actualizar los moderadores.');
      const personas = await nombres([...miembros.data.map((f) => f.usuario_id), ...invitaciones.data.map((f) => f.destinatario_id),
        ...actividad.data.flatMap((f) => [f.actor_id, f.moderador_id])]);
      return { miembros: miembros.data, invitaciones: invitaciones.data, actividad: actividad.data, previos: previos.personas, nombres: personas };
    },
    async moderando(id) {
      if (!usuario) return false;
      const { data, error } = await db.from('live_moderadores').select('id').eq('live_id', id).eq('usuario_id', usuario).is('quitado_en', null).maybeSingle();
      if (error) throw Error('No pudimos revisar tus permisos.');
      return Boolean(data);
    },
    async ayuda(id) {
      const vacio = { miembro: null, live: null, mensajes: [] };
      if (!usuario) return vacio;
      const auth = await cliente.auth.getUser();
      if (auth.error && !['AuthSessionMissingError', 'AuthInvalidJwtError'].includes(auth.error.name)) throw Error('No pudimos revisar tu sesión.');
      if (auth.data.user?.id !== usuario) return vacio;
      const cuenta = await db.rpc('mi_cuenta_remata_habilitada');
      if (cuenta.error) throw Error('No pudimos revisar tu cuenta.');
      if (cuenta.data !== true) return vacio;
      const fila = await db.from('live_moderadores').select('*').eq('live_id', id).eq('usuario_id', usuario).maybeSingle();
      if (fila.error) throw Error('No pudimos revisar tus permisos.');
      const miembro = fila.data;
      if (!miembro) return vacio;
      if (miembro.quitado_en) return { ...vacio, miembro };
      const live = await db.from('lives').select('id, titulo, vendedor_id, estado, playback_url').eq('id', id).maybeSingle();
      if (live.error) throw Error('No pudimos revisar el live.');
      if (!live.data) return { ...vacio, miembro };
      const f = live.data;
      const [personas, chat] = await Promise.all([
        nombres([f.vendedor_id]),
        f.estado === 'en_vivo' && miembro.puede_chat
          ? db.from('live_mensajes').select('id, autor_nombre, autor_foto, texto, es_vendedor, es_moderador, created_at').eq('live_id', id)
            .order('created_at', { ascending: false }).limit(50) : null,
      ]);
      if (chat?.error) throw Error('No pudimos leer el chat.');
      return { miembro, live: { id, estado: f.estado, titulo: f.titulo, vendedor: personas[f.vendedor_id] ?? 'el vendedor', playback: f.playback_url },
        mensajes: (chat?.data ?? []).reverse().map((m) => ({ id: m.id, autorNombre: m.autor_nombre, autorFoto: m.autor_foto, texto: m.texto,
          creadoEn: m.created_at, esVendedor: m.es_vendedor, esModerador: m.es_moderador })) };
    },
    suscribir(id, alcance, cambiar) {
      let cerrado = false;
      let canal: ReturnType<typeof cliente.channel> | undefined;
      const filtro = `live_id=eq.${id}`;
      const abrir = () => {
        if (cerrado) return;
        canal = cliente.channel(`mod-${alcance}-${id}-${crypto.randomUUID()}`)
          .on('postgres_changes', { schema: 'public', table: 'live_moderadores', event: '*', filter: filtro }, cambiar);
        if (alcance === 'gestion') canal = canal
          .on('postgres_changes', { schema: 'public', table: 'live_invitaciones', event: '*', filter: filtro }, cambiar);
        if (alcance === 'gestion' || alcance === 'productos' || alcance === 'pagos') canal = canal
          .on('postgres_changes', { schema: 'public', table: 'live_productos', event: '*', filter: filtro }, cambiar);
        if (alcance === 'ayuda' || alcance === 'pagos') canal = canal
          .on('postgres_changes', { schema: 'public', table: 'live_mensajes', event: 'INSERT', filter: filtro }, cambiar);
        if (alcance !== 'membresia') canal = canal
          .on('postgres_changes', { schema: 'public', table: 'lives', event: 'UPDATE', filter: `id=eq.${id}` }, cambiar);
        canal.subscribe((estado) => { if (estado === 'SUBSCRIBED') cambiar(); });
      };
      const { data: auth } = cliente.auth.onAuthStateChange((evento) => {
        if (evento === 'SIGNED_OUT' || evento === 'SIGNED_IN') setTimeout(() => { if (!cerrado) cambiar(); }, 0);
      });
      void cliente.realtime.setAuth().then(abrir, abrir);
      return () => { cerrado = true; auth.subscription.unsubscribe(); if (canal) void cliente.removeChannel(canal); };
    },
  };
}
