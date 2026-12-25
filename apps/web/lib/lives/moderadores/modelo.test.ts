import { describe, expect, it } from 'vitest';
import { resolveAuthRedirect } from '@/lib/auth/resolve-auth-redirect';
import { elegirParaVolver, enlaceInvitacion, enSegundaPersona, estadoInvitacion, estadoModerador, mensajeModeracion, retornoInvitacion, tokenDeFragmento } from './modelo';

const chat = { puede_chat: true, puede_productos: false, puede_vendido: true };

describe('moderación de lives', () => {
  it('pide elección manual si al excluir Vendido no quedan permisos; si quedan, omite los tres parámetros', () => {
    expect(elegirParaVolver(chat)).toBe('automatico');
    expect(elegirParaVolver({ ...chat, puede_chat: false })).toBe('manual');
  });

  it.each([
    ['pendiente', 'en_vivo', 'pendiente'], ['aceptada', 'en_vivo', 'usada'],
    ['anulada', 'en_vivo', 'anulada'], ['rechazada', 'en_vivo', 'anulada'],
    ['caducada', 'finalizado', 'terminada'], ['pendiente', 'finalizado', 'terminada'],
  ] as const)('reduce el estado %s de un live %s a %s', (estado, live_estado, salida) => {
    expect(estadoInvitacion({ estado, live_estado })).toBe(salida);
  });

  it('solo un miembro activo dispone de herramientas, y nunca antes de salir al aire', () => {
    expect(estadoModerador('en_vivo', { ...chat, quitado_en: null })).toBe('en_vivo');
    expect(estadoModerador('preparando', { ...chat, quitado_en: null })).toBe('espera');
    expect(estadoModerador(null, { ...chat, quitado_en: '2026-12-28' })).toBe('baja');
    expect(estadoModerador('en_vivo', null)).toBe('sin_acceso');
    expect(estadoModerador('finalizado', { ...chat, quitado_en: null })).toBe('final');
  });

  it('traduce errores de aceptación sin reflejar datos de transporte', () => {
    expect(mensajeModeracion('MODERADOR_CON_RESERVA')).toBe('No podés ayudar mientras tenés una reserva abierta en este live.');
    expect(mensajeModeracion('MODERADOR_ES_VENDEDOR')).toBe('Ya sos el vendedor de este live.');
    expect(mensajeModeracion('NO_VERIFICADO')).toBe('Verificá tu celular y completá tu perfil para continuar.');
    expect(mensajeModeracion('MODERADOR_YA_ACTIVO')).toBe('Ya estás ayudando en este live.');
    expect(mensajeModeracion('token inesperado')).toBe('No pudimos completar la acción. Intentá de nuevo.');
  });

  it('no manda el token en un path/query ni acepta destinos externos como retorno', () => {
    const token = 'a'.repeat(32);
    expect(enlaceInvitacion(token)).toBe(`/lives/invitacion#${token}`);
    expect(tokenDeFragmento(`#${token}`)).toBe(token);
    expect(tokenDeFragmento('#//ejemplo.net')).toBeNull();
    expect(tokenDeFragmento(`#${token}?a=1`)).toBeNull();
    const url = new URL(retornoInvitacion('/auth'), 'https://remata.bo');
    expect(url.pathname).toBe('/auth');
    expect(resolveAuthRedirect(url.searchParams.get('redirect'))).toBe('/lives?invitacion=1');
    expect(resolveAuthRedirect('//ejemplo.net/lives')).toBe('/subastas');
  });
});

it.each([
  ['creó un enlace de invitación.', 'Creaste un enlace de invitación.'],
  ['cambió los permisos de Diego M.', 'Cambiaste los permisos de Diego M.'],
  ['dejó de mostrar un producto.', 'Dejaste de mostrar un producto.'],
  ['hizo un cambio en el live.', 'Hiciste un cambio en el live.'],
])('la actividad propia se cuenta en segunda persona: %s', (hecho, esperado) => {
  expect(enSegundaPersona(hecho)).toBe(esperado);
});
