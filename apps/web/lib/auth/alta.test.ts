import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  getUser: vi.fn(), getCookie: vi.fn(), setCookie: vi.fn(), commit: vi.fn(),
  admin: vi.fn(), moderar: vi.fn(), leerPerfil: vi.fn(), insertar: vi.fn(), actualizar: vi.fn(),
  guardarContrasena: vi.fn(), guardarPerfil: vi.fn(), fijarUsuario: vi.fn(),
  eqLectura: vi.fn(), eqEscritura: vi.fn(), esNulo: vi.fn(), filtrada: vi.fn(), normal: vi.fn(),
  titular: vi.fn(),
  redirigir: vi.fn((destino: string): never => { throw new Error(`NEXT_REDIRECT ${destino}`); }),
}));
vi.mock('next/navigation', () => ({ redirect: m.redirigir }));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: m.getCookie, set: m.setCookie }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminSupabaseClient: m.admin }));
vi.mock('@/lib/supabase/pending', () => ({
  createPendingSupabaseClient: async () => ({ client: { auth: { getUser: m.getUser } }, commit: m.commit }),
}));
vi.mock('@/lib/supabase/server', () => ({ createServerSupabaseClient: m.normal }));
vi.mock('./contrasena-filtrada', () => ({ contrasenaFiltrada: m.filtrada, CONTRASENA_FILTRADA: 'Contraseña filtrada.' }));

import { completeProfile } from './actions/complete-profile';
import { crearAcceso } from './actions/crear-acceso';
import { initialCrearAccesoActionState } from './actions/crear-acceso-state';
import { initialCompleteProfileActionState } from './actions/complete-profile-state';

const datos = { nombre: 'Carla', apellido: 'Suárez', email: 'carla@example.com' };
const usuario = { id: 'usuario-validado', phone: '59171111111', phone_confirmed_at: 'confirmado', user_metadata: { nombre_usuario: 'carla_v' } };
const perfil = { ...datos, nombre_usuario: null };
const clave = 'SoloPrueba#123';

function cookie({ role = 'remata_alta', method = 'otp', edad = 0, sub = usuario.id } = {}) {
  const claims = { role, sub, session_id: 'sesion', amr: [{ method, timestamp: Math.floor(Date.now() / 1000) - edad }] };
  m.getCookie.mockReturnValue({ value: `jwt.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.firma` });
}

function formulario(valores: Record<string, string>) {
  const form = new FormData();
  Object.entries(valores).forEach(([campo, valor]) => form.set(campo, valor));
  return form;
}

function credenciales(redirect = '/publicar', nombreUsuario = 'carla_v') {
  return crearAcceso(initialCrearAccesoActionState, formulario({
    id: 'otro-usuario', nombreUsuario, password: clave, confirmarPassword: clave, redirect,
  }));
}

const LISTO = 'NEXT_REDIRECT /auth?redirect=%2Fpublicar&aviso=acceso-creado';

beforeEach(() => {
  cookie();
  m.redirigir.mockImplementation((destino: string): never => { throw new Error(`NEXT_REDIRECT ${destino}`); });
  m.getUser.mockResolvedValue({ data: { user: usuario }, error: null });
  m.titular.mockResolvedValue({ data: null, error: null });
  let titular: string | null = null;
  m.moderar.mockImplementation(async (fn: string, args: { p_operacion: string; p_liberar: boolean }) => {
    if (fn !== 'reservar_finalizacion_alta') return { data: true, error: null };
    if (args.p_liberar ? titular !== args.p_operacion : titular !== null) return { data: false, error: null };
    titular = args.p_liberar ? null : args.p_operacion;
    return { data: true, error: null };
  });
  m.leerPerfil.mockResolvedValue({ data: perfil, error: null });
  m.eqLectura.mockReturnValue({ maybeSingle: m.leerPerfil });
  m.eqEscritura.mockReturnValue({ is: m.esNulo });
  m.esNulo.mockReturnValue({ select: (cols: string) => ({ maybeSingle: cols === 'id' ? m.guardarPerfil : m.fijarUsuario }) });
  m.insertar.mockReturnValue({ select: () => ({ maybeSingle: m.guardarPerfil }) });
  m.actualizar.mockReturnValue({ eq: m.eqEscritura });
  m.guardarPerfil.mockResolvedValue({ data: { id: usuario.id }, error: null });
  // Real Auth deletes every session of the user when the admin API writes a password.
  m.guardarContrasena.mockImplementation(async () => {
    m.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'session_not_found' } });
    return { error: null };
  });
  m.fijarUsuario.mockResolvedValue({ data: { nombre_usuario: 'carla_v' }, error: null });
  m.admin.mockReturnValue({ rpc: m.moderar, auth: { admin: { updateUserById: m.guardarContrasena } }, from: () => ({
    select: (cols: string) => ({ eq: cols === 'id' ? () => ({ neq: () => ({ maybeSingle: m.titular }) }) : m.eqLectura }), insert: m.insertar, update: m.actualizar,
  }) });
  m.filtrada.mockResolvedValue(false);
});
afterEach(() => vi.resetAllMocks());

describe('alta con OTP restringido', () => {
  it('saves a new profile using only the verified ID and phone, without setting the username yet', async () => {
    m.leerPerfil.mockResolvedValue({ data: null, error: null });
    const estado = await completeProfile(initialCompleteProfileActionState, formulario({
      ...datos, id: 'otro-usuario', phone: '79999999', nombreUsuario: 'no_fijar', isSeller: 'on', redirect: '/publicar',
    }));
    expect(estado).toEqual({ status: 'success', message: 'Perfil guardado. Ahora confirmá tu usuario y contraseña.',
      fieldErrors: {}, redirectTo: '/auth/crear-acceso?redirect=%2Fpublicar' });
    expect(m.insertar).toHaveBeenCalledExactlyOnceWith({
      ...datos, id: usuario.id, telefono: '71111111', nombre_completo: 'Carla Suárez', ciudad: null, zona: null, mostrar_telefono: false,
    });
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.normal).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();
  });

  it('rejects a stale second tab without saving its email or phone visibility', async () => {
    const estado = await completeProfile(initialCompleteProfileActionState, formulario({
      ...datos, email: 'otra@example.com', mostrarTelefono: 'on', redirect: '/publicar',
    }));
    expect(estado).toEqual({ status: 'error', message: 'El perfil ya se completó. No guardamos estos cambios. Recargá la página para seguir.',
      fieldErrors: {}, redirectTo: null });
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.insertar).not.toHaveBeenCalled();
  });

  it('completes missing legacy data in place without writing credentials or replacing the row', async () => {
    m.leerPerfil.mockResolvedValue({ data: { ...perfil, email: null }, error: null });
    const prematuro = await credenciales();
    expect(prematuro.nextStepHref).toBe('/auth/completar-perfil?redirect=%2Fpublicar');
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    const estado = await completeProfile(initialCompleteProfileActionState, formulario(datos));
    expect(estado.redirectTo).toBe('/auth/crear-acceso');
    expect(m.insertar).not.toHaveBeenCalled();
    expect(m.actualizar).toHaveBeenCalledExactlyOnceWith({
      ...datos, nombre_completo: 'Carla Suárez', ciudad: null, zona: null, mostrar_telefono: false,
    });
    expect(m.eqEscritura).toHaveBeenCalledExactlyOnceWith('id', usuario.id);
    expect(m.esNulo).toHaveBeenCalledExactlyOnceWith('nombre_usuario', null);
  });

  it('never fixes a username when the password write fails; a retry ends at regular login', async () => {
    m.guardarContrasena.mockResolvedValueOnce({ error: { code: 'temporary', message: 'unavailable' } });
    const fallo = await credenciales();
    expect(fallo).toEqual({ status: 'error', message: 'No pudimos guardar tu contraseña. Intentá de nuevo.',
      nombreUsuarioFijado: null, nextStepHref: null, fieldErrors: {} });
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();

    await expect(credenciales()).rejects.toThrow(LISTO);
    const marca = m.moderar.mock.calls.map(([fn]) => fn).lastIndexOf('marcar_contrasena_actualizada');
    expect(m.moderar.mock.invocationCallOrder[marca]).toBeLessThan(m.guardarContrasena.mock.invocationCallOrder[1]);
    expect(m.guardarContrasena).toHaveBeenLastCalledWith(usuario.id, { password: clave });
    expect(m.guardarContrasena.mock.invocationCallOrder[1]).toBeLessThan(m.actualizar.mock.invocationCallOrder[0]);
    expect(m.actualizar).toHaveBeenCalledExactlyOnceWith({ nombre_usuario: 'carla_v' });
    expect(m.eqLectura).toHaveBeenLastCalledWith('id', usuario.id);
    expect(m.eqEscritura).toHaveBeenCalledExactlyOnceWith('id', usuario.id);
    expect(m.esNulo).toHaveBeenCalledExactlyOnceWith('nombre_usuario', null);
    expect(m.moderar).toHaveBeenCalledWith('marcar_contrasena_actualizada', { p_usuario_id: usuario.id });
    expect(m.setCookie).toHaveBeenCalledExactlyOnceWith('remata-alta', '', { path: '/auth', httpOnly: true, sameSite: 'lax', secure: false, maxAge: 0 });
    expect(m.commit).not.toHaveBeenCalled();
    expect(m.normal).not.toHaveBeenCalled();
  });

  it.each(['returned', 'thrown'])('writes nothing when the password mark fails (%s); the same cookie can retry', async (modo) => {
    const rpc = m.moderar.getMockImplementation()!;
    let fallar = true;
    m.moderar.mockImplementation(async (fn, args) => {
      if (fn === 'marcar_contrasena_actualizada' && fallar) {
        fallar = false;
        if (modo === 'thrown') throw new Error('sin respuesta');
        return { data: null, error: { message: 'sin respuesta' } };
      }
      return rpc(fn, args);
    });
    const alerta = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await credenciales()).toEqual({ status: 'error', message: 'No pudimos terminar de crear tu acceso. Intentá de nuevo.',
        nombreUsuarioFijado: null, nextStepHref: null, fieldErrors: {} });
      expect(alerta).toHaveBeenCalledWith('[crearAcceso] marcar_contrasena_actualizada falló',
        { usuarioId: usuario.id, operacion: m.moderar.mock.calls[1][1].p_operacion });
      expect(m.guardarContrasena).not.toHaveBeenCalled();
      expect(m.actualizar).not.toHaveBeenCalled();
      expect(m.setCookie).not.toHaveBeenCalled();
      await expect(credenciales()).rejects.toThrow(LISTO);
    } finally { alerta.mockRestore(); }
  });

  it('rejects a taken username before writing the password, so the same cookie can choose another', async () => {
    m.titular.mockResolvedValueOnce({ data: { id: 'otra-cuenta' }, error: null });
    expect(await credenciales()).toEqual({ status: 'error', message: 'Revisá los datos marcados.', nombreUsuarioFijado: null,
      nextStepHref: null, fieldErrors: { nombreUsuario: ['Ese usuario ya está en uso. Elegí otro.'] } });
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();
    await expect(credenciales('/publicar', 'carla_otro')).rejects.toThrow(LISTO);
  });

  it('writes nothing when the username lookup fails', async () => {
    m.titular.mockResolvedValueOnce({ data: null, error: { message: 'sin respuesta' } });
    expect(await credenciales()).toMatchObject({ status: 'error', message: 'No pudimos revisar ese usuario. Intentá de nuevo.' });
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    await expect(credenciales()).rejects.toThrow(LISTO);
  });

  it.each([
    ['usuario-tomado', { code: '23505', message: 'usuarios_nombre_usuario_key' }],
    ['usuario-pendiente', { code: '42501', message: 'denied' }],
    ['usuario-pendiente', null],
  ])('asks for a new code (%s) when the username write fails after the password was saved', async (aviso, error) => {
    m.fijarUsuario.mockResolvedValueOnce({ data: null, error, status: error ? 409 : 200 });
    await expect(credenciales()).rejects.toThrow(`NEXT_REDIRECT /auth/celular?redirect=%2Fpublicar&aviso=${aviso}`);
    expect(m.guardarContrasena).toHaveBeenCalledOnce();
    expect(m.setCookie).toHaveBeenCalledExactlyOnceWith('remata-alta', '', { path: '/auth', httpOnly: true, sameSite: 'lax', secure: false, maxAge: 0 });
  });

  it('drops an unsafe redirect on success', async () => {
    await expect(credenciales('//fuera.example.com')).rejects.toThrow(/^NEXT_REDIRECT \/auth\?aviso=acceso-creado$/);
  });

  it.each(['returned', 'thrown'])('can retry a committed reservation with a %s response error', async (modo) => {
    const rpc = m.moderar.getMockImplementation()!;
    m.moderar.mockImplementationOnce(rpc).mockImplementationOnce(async (fn, args) => {
      await rpc(fn, args);
      if (modo === 'thrown') throw new Error('sin respuesta');
      return { data: null, error: { message: 'sin respuesta' } };
    });
    expect(await credenciales()).toMatchObject({ status: 'error', nombreUsuarioFijado: null });
    const adquisicion = m.moderar.mock.calls[1][1];
    expect(m.moderar).toHaveBeenLastCalledWith('reservar_finalizacion_alta', { ...adquisicion, p_liberar: true });
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();
    await expect(credenciales()).rejects.toThrow(LISTO);
  });

  it('logs the account and operation without unlocking a competing reservation after an unknown response', async () => {
    const rpc = m.moderar.getMockImplementation()!;
    await rpc('reservar_finalizacion_alta', { p_operacion: 'otra', p_liberar: false });
    m.moderar.mockImplementationOnce(rpc).mockRejectedValueOnce(new Error('sin respuesta'));
    const alerta = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await credenciales()).toEqual({ status: 'error', nombreUsuarioFijado: null, fieldErrors: {}, nextStepHref: '/auth?redirect=%2Fpublicar',
        message: 'No pudimos confirmar el alta. Si ya creaste tu acceso, entrá con tu usuario y contraseña. Si no, probá de nuevo en una hora.' });
      expect(alerta).toHaveBeenCalledWith('No se pudo confirmar la liberación de la reserva de alta.',
        { usuarioId: usuario.id, operacion: m.moderar.mock.calls[1][1].p_operacion });
      expect(m.moderar.mock.calls[2][1]).toMatchObject({ p_liberar: true, p_operacion: expect.not.stringMatching(/^otra$/) });
      expect(await credenciales()).toMatchObject({ status: 'error' });
      expect(m.guardarContrasena).not.toHaveBeenCalled();
      expect(m.actualizar).not.toHaveBeenCalled();
      expect(m.setCookie).not.toHaveBeenCalled();
    } finally { alerta.mockRestore(); }
  });

  it('does not release the reservation after an uncertain password write', async () => {
    m.guardarContrasena.mockResolvedValueOnce({ error: { status: 503 } });
    const alerta = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await credenciales()).toMatchObject({ status: 'error' });
      expect(await credenciales()).toMatchObject({ status: 'error' });
      expect(m.guardarContrasena).toHaveBeenCalledOnce();
      expect(m.actualizar).not.toHaveBeenCalled();
      expect(m.setCookie).not.toHaveBeenCalled();
    } finally { alerta.mockRestore(); }
  });

  it('keeps the successful login pair when a second tab submits during the first password write', async () => {
    let avisar!: () => void, continuar!: () => void;
    const escribiendo = new Promise<void>(resolve => { avisar = resolve; });
    const terminar = new Promise<void>(resolve => { continuar = resolve; });
    let vigente = '', nombre = '';
    m.guardarContrasena.mockImplementation(async (_id, { password }) => {
      vigente = password;
      if (password === clave) { avisar(); await terminar; }
      m.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'session_not_found' } });
      return { error: null };
    });
    m.actualizar.mockImplementation(({ nombre_usuario }) => ({ eq: () => ({ is: () => ({ select: () => ({
      maybeSingle: async () => {
        if (nombre_usuario === 'ocupado') return { error: { code: '23505', message: 'usuarios_nombre_usuario_key' } };
        nombre = nombre_usuario;
        return { data: { nombre_usuario }, error: null };
      },
    }) }) }) }));
    const primera = credenciales().catch((redireccion: Error) => redireccion.message);
    await escribiendo;
    const otra = 'OtraPrueba#456';
    const segunda = await crearAcceso(initialCrearAccesoActionState, formulario({
      nombreUsuario: 'ocupado', password: otra, confirmarPassword: otra,
    }));
    continuar();
    expect(await primera).toBe(LISTO);
    expect(segunda.status).toBe('error');
    const ingresar = (usuario: string, password: string) => usuario === nombre && password === vigente;
    expect(ingresar('carla_v', clave)).toBe(true);
    expect(ingresar('carla_v', otra)).toBe(false);
    expect(m.guardarContrasena).toHaveBeenCalledOnce();
  });

  it('rechecks the profile after acquiring the reservation before writing either credential', async () => {
    m.leerPerfil.mockResolvedValueOnce({ data: perfil, error: null })
      .mockResolvedValue({ data: { ...perfil, nombre_usuario: 'ya_fijo' }, error: null });
    expect((await credenciales()).status).toBe('error');
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
  });

  it('does not overwrite credentials if another request already fixed the username', async () => {
    m.leerPerfil.mockResolvedValue({ data: { ...perfil, nombre_usuario: 'fijo' }, error: null });
    await expect(credenciales()).rejects.toThrow('/auth?redirect=%2Fpublicar&aviso=acceso-creado');
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
  });

  it.each([{ edad: 601 }, { role: 'authenticated' }, { role: 'remata_pendiente' }, { method: 'password' }, { sub: 'otro-usuario' }])(
    'rejects a mismatched role, identity or authentication proof %j before using admin', async (opciones) => {
      cookie(opciones);
      const estado = await credenciales();
      expect(estado).toMatchObject({ status: 'error', nextStepHref: '/auth/celular?redirect=%2Fpublicar' });
      expect(m.getUser).toHaveBeenCalledOnce();
      expect(m.admin).not.toHaveBeenCalled();
      expect(m.actualizar).not.toHaveBeenCalled();
      expect(m.setCookie).not.toHaveBeenCalled();
    },
  );

  it('rejects a token Auth cannot verify even if all the decoded claims match', async () => {
    m.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'token inválido' } });
    const estado = await completeProfile(initialCompleteProfileActionState, formulario(datos));
    expect(estado).toMatchObject({ status: 'error', redirectTo: null });
    expect(m.admin).not.toHaveBeenCalled();
    expect(m.normal).not.toHaveBeenCalled();
  });

  it('checks moderation again before loading or updating the profile', async () => {
    m.moderar.mockResolvedValue({ data: false, error: null });
    const estado = await credenciales();
    expect(estado).toMatchObject({ status: 'error', message: 'Tu cuenta está suspendida.', nextStepHref: null });
    expect(m.moderar).toHaveBeenCalledExactlyOnceWith('cuenta_habilitada_recuperacion', { p_usuario_id: usuario.id });
    expect(m.leerPerfil).not.toHaveBeenCalled();
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
  });
});
