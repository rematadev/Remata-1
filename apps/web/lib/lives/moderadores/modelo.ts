import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { resolveAuthRedirect } from '@/lib/auth/resolve-auth-redirect';
import type { EstadoInvitacionLive, EstadoLive } from '@/lib/supabase/types';
import type { Route } from 'next';

export type Permisos = { puede_chat: boolean; puede_productos: boolean; puede_vendido: boolean };
export const SIN_PERMISOS: Permisos = { puede_chat: false, puede_productos: false, puede_vendido: false };
export const PERMISOS = [
  { clave: 'puede_chat', nombre: 'Chat', detalle: 'Escribir como ayuda y ocultar mensajes.' },
  { clave: 'puede_productos', nombre: 'Productos', detalle: 'Agregar, editar, ordenar y quitar productos, y elegir cuál sale en pantalla.' },
  { clave: 'puede_vendido', nombre: 'Marcar vendido', detalle: 'Confirmar que llegó el pago.' },
] as const;
export const AVISO_VENDIDO = 'No se deshace. La plata llega a tu cuenta. Dáselo solo a quien pueda comprobar el pago.';
export const nombresPermisos = (p: Permisos) => PERMISOS.filter(({ clave }) => p[clave]).map(({ nombre }) => nombre);
/** Con el cobro con QR las ventas se marcan solas: ese permiso no se muestra ni se da. */
export const sinMarcarVendido = <T extends Permisos>(p: T): T => ({ ...p, puede_vendido: false });
export const elegirParaVolver = (p: Permisos) => p.puede_chat || p.puede_productos ? 'automatico' : 'manual';
export const argsPermisos = (p: Permisos) => ({ p_chat: p.puede_chat, p_productos: p.puede_productos, p_vendido: p.puede_vendido });

/** «@Ayuda » → «ayuda»: la gente copia el usuario con arroba, espacios o mayúsculas. */
export const limpiarUsuario = (texto: string) => texto.trim().toLowerCase().replace(/^@+/, '');
export const RUTA_AYUDAR = '/lives/ayudar' as Route;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TOKEN = /^[0-9a-f]{32}$/;
export const RUTA_INVITACION = '/lives/invitacion';
export const TOKEN_SESION = 'remata.invitacion-live';
export const enlaceInvitacion = (token: string) => `${RUTA_INVITACION}#${token}`;
export const tokenDeFragmento = (fragmento: string) => /^#[0-9a-f]{32}$/.test(fragmento) ? fragmento.slice(1) : null;
// La lista permitida de Auth ya admite /lives con query. El token queda en la pestaña.
export const retornoInvitacion = (auth: '/auth' | '/auth/celular' | '/auth/completar-perfil') =>
  buildAuthPath(auth, resolveAuthRedirect('/lives?invitacion=1'));
export const rutaModerador = (liveId: string) => `/lives/${liveId}/moderador` as Route;

export function estadoInvitacion({ estado, live_estado }: { estado: EstadoInvitacionLive; live_estado: EstadoLive }) {
  if (estado === 'aceptada') return 'usada';
  if (estado === 'rechazada' || estado === 'anulada') return 'anulada';
  if (estado === 'caducada' || live_estado === 'finalizado') return 'terminada';
  return 'pendiente';
}

export function estadoModerador(estado: EstadoLive | null, miembro: (Permisos & { quitado_en: string | null }) | null) {
  if (!miembro) return 'sin_acceso';
  if (miembro.quitado_en) return 'baja';
  if (estado === 'finalizado') return 'final';
  if (estado === 'en_vivo') return 'en_vivo';
  return estado === 'preparando' ? 'espera' : 'sin_acceso';
}

const ERRORES: Record<string, string> = {
  SIN_SESION: 'Necesitás iniciar sesión.',
  NO_VERIFICADO: 'Verificá tu celular y completá tu perfil para continuar.',
  CUENTA_RESTRINGIDA: 'Tu cuenta está suspendida.',
  PERMISOS_REQUERIDOS: 'Elegí al menos un permiso.',
  NOTA_INVALIDA: 'La nota puede tener hasta 60 caracteres.',
  INVITACION_YA_PENDIENTE: 'Esta persona ya tiene una invitación pendiente.',
  INVITACION_NO_ENCONTRADA: 'No encontramos esta invitación.',
  INVITACION_USADA: 'Este enlace ya se usó.',
  INVITACION_ANULADA: 'Esta invitación fue anulada.',
  INVITACION_RECHAZADA: 'Esta invitación fue rechazada.',
  INVITACION_CADUCADA: 'La invitación ya no sirve porque el live terminó.',
  INVITACION_ANTERIOR_A_BAJA: 'Necesitás una invitación nueva para volver a ayudar.',
  MODERADOR_ES_VENDEDOR: 'Ya sos el vendedor de este live.',
  MODERADOR_YA_ACTIVO: 'Ya estás ayudando en este live.',
  MODERADOR_CON_RESERVA: 'No podés ayudar mientras tenés una reserva abierta en este live.',
  MODERADOR_SIN_HISTORIAL: 'Esta persona todavía no te ayudó en otro live.',
  USUARIO_NO_ENCONTRADO: 'No encontramos a nadie con ese nombre de usuario.',
  MODERADOR_RECHAZO: 'Esta persona rechazó la invitación. Si cambió de idea, mandale un enlace.',
  MODERADOR_NO_ENCONTRADO: 'Ya no estás ayudando en este live o no encontramos a esa persona.',
  MODERADOR_NO_PUEDE_COMPRAR: 'No podés reservar productos mientras ayudás en este live.',
  MODERADOR_NO_PUEDE_MOSTRAR: 'Mostrá otro producto antes de quitar el que está en pantalla.',
  LISTA_CAMBIO: 'La lista cambió. Actualizala y volvé a intentar.',
  RESERVA_NO_ENCONTRADA: 'No encontramos esta reserva o ya no tenés permiso para confirmarla.',
  RESERVA_VENCIDA: 'La reserva venció.',
  RESERVA_CERRADA: 'La reserva ya está cerrada.',
  PAGO_AUTOMATICO: 'El pago se confirma solo cuando entra.',
  ESTADO_LIVE: 'Este live ya finalizó.',
  LIVE_NO_ENCONTRADO: 'No encontramos este live.',
  LIVE_NO_ACTIVO: 'El live no está al aire.',
  MENSAJE_NO_ENCONTRADO: 'No encontramos el mensaje o ya no tenés permiso para ocultarlo.',
  MENSAJE_DEL_VENDEDOR: 'No podés ocultar un mensaje del vendedor.',
  MENSAJE_INVALIDO: 'El mensaje tiene que tener entre 1 y 200 caracteres.',
  LIMITE_MENSAJES: 'Estás escribiendo muy rápido. Esperá unos segundos.',
};
export function mensajeModeracion(codigo: string) {
  return (Object.hasOwn(ERRORES, codigo) ? ERRORES[codigo] : undefined) ?? 'No pudimos completar la acción. Intentá de nuevo.';
}
export type FalloModeracion = { ok: false; codigo: string; error: string };
export type RespuestaModeracion<T = object> = ({ ok: true } & T) | FalloModeracion;
export const falloModeracion = (codigo = 'SIN_RESPUESTA'): FalloModeracion => ({ ok: false, codigo, error: mensajeModeracion(codigo) });

/** «creó un enlace.» → «Creaste un enlace.» Los hechos de la actividad usan verbos regulares en -ar, salvo «hizo». */
export function enSegundaPersona(hecho: string) {
  const texto = hecho.replace(/^hizo /, 'hiciste ').replace(/^(\S+)ó /, '$1aste ');
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
