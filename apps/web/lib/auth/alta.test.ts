import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  getUser: vi.fn(), getCookie: vi.fn(), setCookie: vi.fn(), commit: vi.fn(),
  admin: vi.fn(), moderar: vi.fn(), leerPerfil: vi.fn(), insertar: vi.fn(), actualizar: vi.fn(),
  guardarContrasena: vi.fn(), guardarPerfil: vi.fn(), fijarUsuario: vi.fn(),
  eqLectura: vi.fn(), eqEscritura: vi.fn(), esNulo: vi.fn(), filtrada: vi.fn(), normal: vi.fn(),
}));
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

beforeEach(() => {
  cookie();
  m.getUser.mockResolvedValue({ data: { user: usuario }, error: null });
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
  m.guardarContrasena.mockResolvedValue({ error: null });
  m.fijarUsuario.mockResolvedValue({ data: { nombre_usuario: 'carla_v' }, error: null });
  m.admin.mockReturnValue({ rpc: m.moderar, auth: { admin: { updateUserById: m.guardarContrasena } }, from: () => ({
    select: () => ({ eq: m.eqLectura }), insert: m.insertar, update: m.actualizar,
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

    const estado = await credenciales();
    expect(estado).toEqual({ status: 'success', message: 'Listo, ya podés entrar con tu usuario y contraseña.',
      nombreUsuarioFijado: 'carla_v', nextStepHref: '/auth?redirect=%2Fpublicar', fieldErrors: {} });
    expect(m.guardarContrasena).toHaveBeenLastCalledWith(usuario.id, { password: clave });
    expect(m.guardarContrasena.mock.invocationCallOrder[1]).toBeLessThan(m.actualizar.mock.invocationCallOrder[0]);
    expect(m.actualizar).toHaveBeenCalledExactlyOnceWith({ nombre_usuario: 'carla_v' });
    expect(m.eqLectura).toHaveBeenLastCalledWith('id', usuario.id);
    expect(m.eqEscritura).toHaveBeenCalledExactlyOnceWith('id', usuario.id);
    expect(m.esNulo).toHaveBeenCalledExactlyOnceWith('nombre_usuario', null);
    expect(m.setCookie).toHaveBeenCalledExactlyOnceWith('remata-alta', '', { path: '/auth', httpOnly: true, sameSite: 'lax', secure: false, maxAge: 0 });
    expect(m.commit).not.toHaveBeenCalled();
    expect(m.normal).not.toHaveBeenCalled();
  });

  it('maps a username conflict and allows retry with the already saved password', async () => {
    m.fijarUsuario.mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'usuarios_nombre_usuario_key' } });
    const fallo = await credenciales();
    expect(fallo.fieldErrors).toEqual({ nombreUsuario: ['Ese usuario ya está en uso. Elegí otro.'] });
    expect(fallo.nombreUsuarioFijado).toBeNull();
    expect(m.setCookie).not.toHaveBeenCalled();
    m.guardarContrasena.mockResolvedValueOnce({ error: { code: 'same_password' } });
    m.fijarUsuario.mockResolvedValueOnce({ data: { nombre_usuario: 'carla_otro' }, error: null });
    const estado = await credenciales('//fuera.example.com', 'carla_otro');
    expect(m.actualizar).toHaveBeenLastCalledWith({ nombre_usuario: 'carla_otro' });
    expect(estado.nextStepHref).toBe('/auth');
    expect(estado.status).toBe('success');
  });

  it('keeps the successful login pair when a second tab submits during the first password write', async () => {
    let avisar!: () => void, continuar!: () => void;
    const escribiendo = new Promise<void>(resolve => { avisar = resolve; });
    const terminar = new Promise<void>(resolve => { continuar = resolve; });
    let vigente = '', nombre = '';
    m.guardarContrasena.mockImplementation(async (_id, { password }) => {
      vigente = password;
      if (password === clave) { avisar(); await terminar; }
      return { error: null };
    });
    m.actualizar.mockImplementation(({ nombre_usuario }) => ({ eq: () => ({ is: () => ({ select: () => ({
      maybeSingle: async () => {
        if (nombre_usuario === 'ocupado') return { error: { code: '23505', message: 'usuarios_nombre_usuario_key' } };
        nombre = nombre_usuario;
        return { data: { nombre_usuario }, error: null };
      },
    }) }) }) }));
    const primera = credenciales();
    await escribiendo;
    const otra = 'OtraPrueba#456';
    const segunda = await crearAcceso(initialCrearAccesoActionState, formulario({
      nombreUsuario: 'ocupado', password: otra, confirmarPassword: otra,
    }));
    continuar();
    expect(await primera).toMatchObject({ status: 'success', nombreUsuarioFijado: 'carla_v' });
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
    const estado = await credenciales();
    expect(estado).toMatchObject({ status: 'error', nextStepHref: '/auth?redirect=%2Fpublicar' });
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
