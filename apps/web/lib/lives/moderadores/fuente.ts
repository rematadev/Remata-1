import { z } from 'zod';
import type { SupabasePublicClient } from '@/lib/supabase/server';
import type { Database, Json } from '@/lib/supabase/types';
import type { Mensaje } from '../feed/types';
import { argsPermisos, falloModeracion, type Permisos, type RespuestaModeracion } from './modelo';

type Tablas = Database['public']['Tables'];
export type Miembro = Tablas['live_moderadores']['Row'];
export type Invitacion = Tablas['live_invitaciones']['Row'];
export type Actividad = Tablas['live_actividad']['Row'];
const permisos = z.object({ puede_chat: z.boolean(), puede_productos: z.boolean(), puede_vendido: z.boolean() });
const liveEstado = z.enum(['preparando', 'en_vivo', 'finalizado']);
const invitacionPublica = permisos.extend({ vendedor_nombre: z.string().nullable(), live_titulo: z.string(), live_estado: liveEstado });
const ver = invitacionPublica.extend({ estado: z.enum(['pendiente', 'aceptada', 'anulada', 'rechazada', 'caducada']) });
const dirigida = invitacionPublica.extend({ live_id: z.string().uuid(), invitacion_id: z.string().uuid() });
const previa = permisos.extend({ usuario_id: z.string().uuid(), nombre: z.string().nullable() });
export type InvitacionPublica = z.infer<typeof ver>;
export type Dirigida = z.infer<typeof dirigida>;
export type Previa = z.infer<typeof previa>;
export type Gestion = { miembros: Miembro[]; invitaciones: Invitacion[]; previos: Previa[]; actividad: Actividad[]; nombres: Record<string, string> };
export type DatosLive = {
  id: string; titulo: string; vendedor: string; estado: z.infer<typeof liveEstado>; playback: string | null; poster?: string | null;
};
export type Ayuda = { miembro: Miembro | null; live: DatosLive | null; mensajes: Mensaje[] };
export type AccionVendedor =
  | { tipo: 'crear'; permisos: Permisos; nota: string }
  | { tipo: 'volver'; usuario: string; permisos?: Permisos }
  | { tipo: 'permisos'; usuario: string; permisos: Permisos }
  | { tipo: 'permisos_invitacion'; id: string; permisos: Permisos }
  | { tipo: 'anular'; id: string }
  | { tipo: 'quitar'; usuario: string };
export type FuenteModeracion = {
  gestion(liveId: string): Promise<Gestion>;
  dirigidas(): Promise<Dirigida[]>;
  ayuda(liveId: string): Promise<Ayuda>;
  moderando(liveId: string): Promise<boolean>;
  ver(token: string): Promise<RespuestaModeracion<InvitacionPublica>>;
  aceptar(clave: { token: string } | { id: string }): Promise<RespuestaModeracion<{ live_id: string }>>;
  rechazar(id: string): Promise<RespuestaModeracion>;
  gestionar(liveId: string, accion: AccionVendedor): Promise<RespuestaModeracion<{ token?: string }>>;
  salir(liveId: string): Promise<RespuestaModeracion>;
  enviar(liveId: string, texto: string): Promise<RespuestaModeracion>;
  ocultar(liveId: string, mensajeId: string): Promise<RespuestaModeracion>;
  suscribir(liveId: string, alcance: 'gestion' | 'ayuda' | 'membresia', cambiar: () => void): () => void;
};

const ok = z.object({});
const token = z.object({ token: z.string().regex(/^[0-9a-f]{32}$/).optional() });
const aceptada = z.object({ live_id: z.string().uuid() });
const conPrevios = z.object({ personas: z.array(previa) });
const conDirigidas = z.object({ invitaciones: z.array(dirigida) });
const errorRpc = z.object({ codigo: z.string() });

type Rpc = PromiseLike<{ data: Json | null; error: unknown }>;
async function resultado<T extends object>(pedido: Rpc, forma: z.ZodType<T>): Promise<RespuestaModeracion<T>> {
  // No se imprime el error del transporte ni sus argumentos: una invitación lleva un token.
  try {
    const { data, error } = await pedido;
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) return falloModeracion();
    if (data.ok !== true) {
      const fallo = errorRpc.safeParse(data);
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
        case 'volver': return resultado(db.rpc('volver_a_sumar_moderador_live', {
          ...base, p_usuario_id: a.usuario, ...(a.permisos ? argsPermisos(a.permisos) : {}),
        }), token);
        case 'permisos': return resultado(db.rpc('cambiar_permisos_moderador_live', { ...base, p_usuario_id: a.usuario, ...argsPermisos(a.permisos) }), token);
        case 'permisos_invitacion': return resultado(db.rpc('cambiar_permisos_invitacion_live', { p_invitacion_id: a.id, ...argsPermisos(a.permisos) }), token);
        case 'anular': return resultado(db.rpc('anular_invitacion_live', { p_invitacion_id: a.id }), token);
        case 'quitar': return resultado(db.rpc('quitar_moderador_live', { ...base, p_usuario_id: a.usuario }), token);
      }
    },
    async dirigidas() {
      const r = await resultado(db.rpc('listar_mis_invitaciones_live'), conDirigidas);
      if (r.ok) return r.invitaciones;
      if (r.codigo === 'SIN_SESION' || r.codigo === 'CUENTA_RESTRINGIDA') return [];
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
          ? db.from('live_mensajes').select('id, autor_nombre, texto, es_vendedor, es_moderador, created_at').eq('live_id', id)
            .order('created_at', { ascending: false }).limit(50) : null,
      ]);
      if (chat?.error) throw Error('No pudimos leer el chat.');
      return { miembro, live: { id, estado: f.estado, titulo: f.titulo, vendedor: personas[f.vendedor_id] ?? 'el vendedor', playback: f.playback_url },
        mensajes: (chat?.data ?? []).reverse().map((m) => ({ id: m.id, autorNombre: m.autor_nombre, texto: m.texto,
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
          .on('postgres_changes', { schema: 'public', table: 'live_invitaciones', event: '*', filter: filtro }, cambiar)
          .on('postgres_changes', { schema: 'public', table: 'live_productos', event: '*', filter: filtro }, cambiar);
        if (alcance === 'ayuda') canal = canal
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
