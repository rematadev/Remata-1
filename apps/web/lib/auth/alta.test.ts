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

const ERROR_ALTA = { status: 'error', nombreUsuarioFijado: null, fieldErrors: {}, nextStepHref: null };
const CONCILIAR = { ...ERROR_ALTA, consultarEstado: true,
  message: 'No pudimos confirmar el alta. Contactá a soporte antes de volver a intentar.' };
const LISTO = 'NEXT_REDIRECT /auth?redirect=%2Fpublicar&aviso=acceso-creado';

beforeEach(() => {
  cookie();
  m.redirigir.mockImplementation((destino: string): never => { throw new Error(`NEXT_REDIRECT ${destino}`); });
  m.getUser.mockResolvedValue({ data: { user: usuario }, error: null });
  m.titular.mockResolvedValue({ data: null, error: null });
  let titular: string | null = null;
  let previa = false, incierta = false;
  m.moderar.mockImplementation(async (fn: string, args: { p_operacion: string; p_liberar?: boolean; p_iniciar?: boolean }) => {
    if (fn === 'cuenta_habilitada_recuperacion') return { data: true, error: null };
    if (fn === 'alta_en_curso') return { data: titular !== null && !incierta, error: null };
    if (fn === 'marcar_alta_incierta') {
      if (titular !== args.p_operacion) return { data: false, error: null };
      incierta = true;
      return { data: true, error: null };
    }
    if (fn === 'preparar_finalizacion_alta' && args.p_iniciar) {
      if (!previa || titular !== args.p_operacion) return { data: false, error: null };
      previa = false;
      return { data: true, error: null };
    }
    if (!['reservar_finalizacion_alta', 'preparar_finalizacion_alta'].includes(fn)) throw new Error(fn);
    if (args.p_liberar ? titular !== args.p_operacion : titular !== null) return { data: false, error: null };
    previa = fn === 'preparar_finalizacion_alta';
    incierta = !previa;
    titular = args.p_liberar ? null : args.p_operacion;
    return { data: true, error: null };
  });
  m.leerPerfil.mockResolvedValue({ data: perfil, error: null });
  m.eqLectura.mockReturnValue({ maybeSingle: m.leerPerfil });
  m.eqEscritura.mockReturnValue({ is: m.esNulo });
  m.esNulo.mockReturnValue({ is: m.esNulo, select: (cols: string) => ({ maybeSingle: cols === 'id' ? m.guardarPerfil : m.fijarUsuario }) });
  m.insertar.mockReturnValue({ select: () => ({ maybeSingle: m.guardarPerfil }) });
  m.actualizar.mockReturnValue({ eq: m.eqEscritura });
  m.guardarPerfil.mockResolvedValue({ data: { id: usuario.id }, error: null });
  // Real Auth deletes every session of the user when the admin API writes a password.
  m.guardarContrasena.mockImplementation(async () => {
    m.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'session_not_found' } });
    return { error: null };
  });
  m.fijarUsuario.mockResolvedValue({ data: { nombre_usuario: 'carla_v', debe_cambiar_contrasena: false }, error: null });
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
    expect(m.esNulo.mock.calls).toContainEqual(['nombre_usuario', null]);
  });

  it.each([null, ''])('only the first concurrent submission completes a profile with email %j', async email => {
    let guardado = { ...perfil, email, id: usuario.id, mostrar_telefono: false, ciudad: null, zona: null };
    let lecturas = 0, abrir!: () => void;
    const barrera = new Promise<void>(resolve => { abrir = resolve; });
    m.leerPerfil.mockImplementation(async () => {
      const data = { ...guardado };
      if (++lecturas === 2) abrir();
      await barrera;
      return { data, error: null };
    });
    m.actualizar.mockImplementation(campos => {
      const condiciones: [keyof typeof guardado, unknown][] = [];
      const filtrar = (campo: keyof typeof guardado, valor: unknown) => { condiciones.push([campo, valor]); return escritura; };
      const escritura = { eq: (campo: keyof typeof guardado, valor: string) => filtrar(campo, String(valor)),
        is: (campo: keyof typeof guardado, valor: null) => {
          expect(valor).toBeNull();
          return filtrar(campo, valor);
        }, select: () => ({ maybeSingle: async () => {
        if (!condiciones.every(([campo, valor]) => guardado[campo] === valor)) return { data: null, error: null };
        guardado = { ...guardado, ...campos };
        return { data: { id: guardado.id }, error: null };
      } }) };
      return escritura;
    });
    const opciones = [datos, { ...datos, nombre: 'Clara', email: 'otra@example.com', mostrarTelefono: 'on', ciudad: 'Santa Cruz de la Sierra' }];
    const estados = await Promise.all(opciones.map(opcion => completeProfile(initialCompleteProfileActionState, formulario(opcion))));
    const ganador = estados.findIndex(estado => estado.status === 'success');
    expect(ganador).toBeGreaterThanOrEqual(0);
    expect(estados[ganador]).toEqual({ status: 'success', message: 'Perfil guardado. Ahora confirmá tu usuario y contraseña.',
      fieldErrors: {}, redirectTo: '/auth/crear-acceso' });
    expect(estados[1 - ganador]).toEqual({ status: 'error', fieldErrors: {}, redirectTo: null,
      message: 'No pudimos guardar tu perfil inicial. Recargá la página e intentá de nuevo.' });
    const opcion = opciones[ganador];
    expect(guardado).toMatchObject({ id: usuario.id, nombre_usuario: null, nombre: opcion.nombre, apellido: opcion.apellido,
      email: opcion.email, mostrar_telefono: ganador === 1, ciudad: ganador === 1 ? 'Santa Cruz de la Sierra' : null });
    expect(m.insertar).not.toHaveBeenCalled();
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();
  });

  it.each(['cancelled', 'lost reply', 'lost reply and failed release'])('requires the owner transition before Auth: %s', async (modo) => {
    const rpc = m.moderar.getMockImplementation()!;
    m.moderar.mockImplementation(async (fn, args) => {
      if (modo === 'lost reply and failed release' && args.p_liberar) throw new Error('sin liberación');
      if (fn !== 'preparar_finalizacion_alta' || !args.p_iniciar) return rpc(fn, args);
      if (modo === 'cancelled') {
        await rpc('reservar_finalizacion_alta', { p_operacion: args.p_operacion, p_liberar: true });
        return rpc(fn, args);
      }
      await rpc(fn, args);
      throw new Error('sin respuesta');
    });
    const respuesta = await credenciales();
    const inicio = m.moderar.mock.calls[1][1];
    expect(inicio).toMatchObject({ p_usuario_id: usuario.id, p_iniciar: false });
    expect(m.moderar).toHaveBeenCalledWith('preparar_finalizacion_alta', { ...inicio, p_iniciar: true });
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.commit).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();
    if (modo === 'cancelled') {
      expect(m.moderar).toHaveBeenLastCalledWith('preparar_finalizacion_alta', { ...inicio, p_iniciar: true });
    } else {
      const clave = { p_usuario_id: usuario.id, p_operacion: inicio.p_operacion };
      expect(m.moderar.mock.calls.filter(([, args]) => args.p_liberar)).toEqual([
        ['reservar_finalizacion_alta', { ...clave, p_liberar: true }],
      ]);
      if (modo === 'lost reply and failed release') expect(m.moderar).toHaveBeenLastCalledWith('marcar_alta_incierta', clave);
      else expect(m.moderar).toHaveBeenLastCalledWith('reservar_finalizacion_alta', { ...clave, p_liberar: true });
    }
    expect(respuesta).toEqual(modo === 'lost reply'
      ? { ...ERROR_ALTA, message: 'No pudimos iniciar el alta. Intentá de nuevo.' } : CONCILIAR);
    m.moderar.mockImplementation(rpc);
    if (modo === 'lost reply') await expect(credenciales()).rejects.toThrow(LISTO);
    if (modo === 'lost reply and failed release') {
      expect(await credenciales()).toEqual(CONCILIAR);
      expect(m.guardarContrasena).not.toHaveBeenCalled();
    }
  });

  it('requires support immediately if a rejected password leaves the reservation unreleased', async () => {
    const rpc = m.moderar.getMockImplementation()!;
    m.moderar.mockImplementation((fn, args) => fn === 'reservar_finalizacion_alta' && args.p_liberar
      ? Promise.reject(new Error('sin respuesta')) : rpc(fn, args));
    m.guardarContrasena.mockResolvedValueOnce({ error: { code: 'validation_failed', status: 422 } });
    const alerta = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const primera = await credenciales();
      expect(await credenciales()).toEqual(CONCILIAR);
      expect(m.guardarContrasena).toHaveBeenCalledOnce();
      expect(m.actualizar).not.toHaveBeenCalled();
      expect(m.commit).not.toHaveBeenCalled();
      expect(alerta).toHaveBeenCalledWith('No se pudo liberar la reserva de alta.',
        { usuarioId: usuario.id, operacion: m.moderar.mock.calls[1][1].p_operacion });
      expect(primera).toEqual(CONCILIAR);
    } finally { alerta.mockRestore(); }
  });

  it('never fixes a username when the password write fails; a retry ends at regular login', async () => {
    m.guardarContrasena.mockResolvedValueOnce({ error: { code: 'validation_failed', status: 422 } });
    const fallo = await credenciales();
    expect(fallo).toEqual({ status: 'error', message: 'No pudimos guardar tu contraseña. Intentá de nuevo.',
      nombreUsuarioFijado: null, nextStepHref: null, fieldErrors: {} });
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();

    await expect(credenciales()).rejects.toThrow(LISTO);
    expect(m.guardarContrasena).toHaveBeenLastCalledWith(usuario.id, { password: clave });
    expect(m.guardarContrasena.mock.invocationCallOrder[1]).toBeLessThan(m.actualizar.mock.invocationCallOrder[0]);
    expect(m.actualizar).toHaveBeenCalledExactlyOnceWith({ nombre_usuario: 'carla_v', debe_cambiar_contrasena: false });
    expect(m.eqLectura).toHaveBeenLastCalledWith('id', usuario.id);
    expect(m.eqEscritura).toHaveBeenCalledExactlyOnceWith('id', usuario.id);
    expect(m.esNulo).toHaveBeenCalledExactlyOnceWith('nombre_usuario', null);
    expect(m.moderar).not.toHaveBeenCalledWith('marcar_contrasena_actualizada', expect.anything());
    expect(m.setCookie).toHaveBeenCalledExactlyOnceWith('remata-alta', '', { path: '/auth', httpOnly: true, sameSite: 'lax', secure: false, maxAge: 0 });
    expect(m.commit).not.toHaveBeenCalled();
    expect(m.normal).not.toHaveBeenCalled();
  });

  it('requires a fresh OTP after a definite profile write failure and accepts the already saved password', async () => {
    let guardado = { ...perfil, debe_cambiar_contrasena: true };
    m.fijarUsuario.mockResolvedValueOnce({
      data: null, error: { code: '42501', message: 'denied' }, status: 403,
    }).mockImplementationOnce(async () => {
      guardado = { ...guardado, ...m.actualizar.mock.lastCall?.[0] };
      return { data: guardado, error: null };
    });
    await expect(credenciales()).rejects.toThrow('NEXT_REDIRECT /auth/celular?redirect=%2Fpublicar&aviso=usuario-pendiente');
    expect(guardado).toEqual({ ...perfil, debe_cambiar_contrasena: true });
    expect(m.setCookie).toHaveBeenCalledOnce();

    expect(await credenciales()).toEqual({ status: 'error', message: 'Tu sesión venció. Entrá de nuevo con tu código.',
      nombreUsuarioFijado: null, nextStepHref: '/auth/celular?redirect=%2Fpublicar', fieldErrors: {} });
    expect(m.guardarContrasena).toHaveBeenCalledOnce();
    expect(m.actualizar).toHaveBeenCalledOnce();

    cookie();
    m.getUser.mockResolvedValue({ data: { user: usuario }, error: null });
    m.guardarContrasena.mockResolvedValueOnce({ error: { code: 'same_password', status: 422 } });
    await expect(credenciales()).rejects.toThrow(LISTO);
    expect(guardado).toEqual({ ...perfil, nombre_usuario: 'carla_v', debe_cambiar_contrasena: false });
    expect(m.guardarContrasena).toHaveBeenCalledTimes(2);
    expect(m.actualizar).toHaveBeenCalledTimes(2);
    expect(m.setCookie).toHaveBeenCalledTimes(2);
    expect(m.normal).not.toHaveBeenCalled();
  });

  it('rejects a taken username before writing the password, so the same cookie can choose another', async () => {
    m.titular.mockResolvedValueOnce({ data: { id: 'otra-cuenta' }, error: null });
    expect(await credenciales()).toEqual({ status: 'error', message: 'Revisá los datos marcados.', nombreUsuarioFijado: null,
      nextStepHref: null, fieldErrors: { nombreUsuario: ['Ese usuario ya está en uso. Elegí otro.'] } });
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();
    m.fijarUsuario.mockResolvedValueOnce({ data: { nombre_usuario: 'carla_otro', debe_cambiar_contrasena: false }, error: null });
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
    expect(await credenciales()).toEqual({ ...ERROR_ALTA, message: 'No pudimos iniciar el alta. Intentá de nuevo.' });
    const adquisicion = m.moderar.mock.calls[1][1];
    expect(m.moderar).toHaveBeenLastCalledWith('reservar_finalizacion_alta', {
      p_usuario_id: usuario.id, p_operacion: adquisicion.p_operacion, p_liberar: true,
    });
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
      expect(await credenciales()).toEqual(CONCILIAR);
      expect(alerta).toHaveBeenCalledWith('No se pudo confirmar la liberación de la reserva de alta.',
        { usuarioId: usuario.id, operacion: m.moderar.mock.calls[1][1].p_operacion });
      expect(m.moderar.mock.calls[2][1]).toMatchObject({ p_liberar: true, p_operacion: expect.not.stringMatching(/^otra$/) });
      expect(await credenciales()).toMatchObject({ status: 'error' });
      expect(m.guardarContrasena).not.toHaveBeenCalled();
      expect(m.actualizar).not.toHaveBeenCalled();
      expect(m.setCookie).not.toHaveBeenCalled();
    } finally { alerta.mockRestore(); }
  });

  it.each([
    ['server error', { status: 503 }],
    ['timeout', { status: 408 }],
    ['timeout code', { status: 422, code: 'request_timeout' }],
    ['unknown status', { code: 'temporary' }],
    ['thrown error', null],
  ])('does not release the reservation after an uncertain password write (%s)', async (_caso, respuesta) => {
    if (respuesta) m.guardarContrasena.mockResolvedValueOnce({ error: respuesta });
    else m.guardarContrasena.mockRejectedValueOnce(new Error('sin respuesta'));
    const alerta = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await credenciales()).toEqual(CONCILIAR);
      expect(await credenciales()).toEqual(CONCILIAR);
      expect(m.guardarContrasena).toHaveBeenCalledOnce();
      expect(m.actualizar).not.toHaveBeenCalled();
      expect(m.setCookie).not.toHaveBeenCalled();
      expect(m.moderar.mock.calls.filter(([fn, args]) => fn === 'reservar_finalizacion_alta' && args.p_liberar)).toEqual([]);
      expect(alerta).toHaveBeenCalledWith('Alta pendiente por una escritura sin confirmar.',
        { usuarioId: usuario.id, operacion: m.moderar.mock.calls[1][1].p_operacion });
    } finally { alerta.mockRestore(); }
  });

  it.each([
    ['server error', { status: 503 }],
    ['timeout', { status: 408 }],
    ['thrown error', null],
  ])('does not release the reservation after an uncertain profile write (%s)', async (_caso, respuesta) => {
    if (respuesta) m.fijarUsuario.mockResolvedValueOnce({ ...respuesta, data: null, error: { message: 'sin respuesta' } });
    else m.fijarUsuario.mockRejectedValueOnce(new Error('sin respuesta'));
    const alerta = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(await credenciales()).toEqual(CONCILIAR);
      // Even a fresh OTP cannot take an unresolved reservation.
      cookie();
      m.getUser.mockResolvedValue({ data: { user: usuario }, error: null });
      expect(await credenciales()).toEqual(CONCILIAR);
      expect(m.guardarContrasena).toHaveBeenCalledOnce();
      expect(m.actualizar).toHaveBeenCalledOnce();
      expect(m.setCookie).not.toHaveBeenCalled();
      expect(m.moderar.mock.calls.filter(([fn, args]) => fn === 'reservar_finalizacion_alta' && args.p_liberar)).toEqual([]);
      expect(alerta).toHaveBeenCalledWith('Alta pendiente por una escritura sin confirmar.',
        { usuarioId: usuario.id, operacion: m.moderar.mock.calls[1][1].p_operacion });
    } finally { alerta.mockRestore(); }
  });

  it.each([
    { nombre_usuario: 'carla_v' },
    { nombre_usuario: 'carla_v', debe_cambiar_contrasena: true },
    { nombre_usuario: 'otro_usuario', debe_cambiar_contrasena: false },
  ])('does not confirm access without the expected username and flag: %j', async data => {
    m.fijarUsuario.mockResolvedValueOnce({ data, error: null, status: 200 });
    await expect(credenciales()).rejects.toThrow('NEXT_REDIRECT /auth/celular?redirect=%2Fpublicar&aviso=usuario-pendiente');
    expect(m.guardarContrasena).toHaveBeenCalledOnce();
    expect(m.actualizar).toHaveBeenCalledOnce();
    expect(m.setCookie).toHaveBeenCalledOnce();
    expect(m.normal).not.toHaveBeenCalled();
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
    m.actualizar.mockImplementation(({ nombre_usuario, debe_cambiar_contrasena }) => ({ eq: () => ({ is: () => ({ select: () => ({
      maybeSingle: async () => {
        if (nombre_usuario === 'ocupado') return { error: { code: '23505', message: 'usuarios_nombre_usuario_key' } };
        nombre = nombre_usuario;
        return { data: { nombre_usuario, debe_cambiar_contrasena }, error: null };
      },
    }) }) }) }));
    const primera = credenciales().catch((redireccion: Error) => redireccion.message);
    await escribiendo;
    const otra = 'OtraPrueba#456';
    const segunda = await crearAcceso(initialCrearAccesoActionState, formulario({
      nombreUsuario: 'ocupado', password: otra, confirmarPassword: otra, redirect: '/publicar',
    }));
    continuar();
    expect(segunda).toEqual({ ...ERROR_ALTA, nextStepHref: '/auth?redirect=%2Fpublicar',
      message: 'Hay otra solicitud de alta. Si ya creaste tu acceso, continuá para ingresar. Si no reconocés la solicitud o no termina, contactá a soporte.' });
    expect(await primera).toBe(LISTO);
    const ingresar = (usuario: string, password: string) => usuario === nombre && password === vigente;
    expect(ingresar('carla_v', clave)).toBe(true);
    expect(ingresar('carla_v', otra)).toBe(false);
    expect(m.guardarContrasena).toHaveBeenCalledOnce();
  });

  it('does not infer an active writer from a recent reservation after the support marker fails', async () => {
    const rpc = m.moderar.getMockImplementation()!;
    m.moderar.mockImplementation((fn, args) => fn === 'marcar_alta_incierta'
      ? Promise.resolve({ data: null, error: { message: 'sin marca' } }) : rpc(fn, args));
    m.guardarContrasena.mockRejectedValueOnce(new Error('sin respuesta'));
    expect(await credenciales()).toEqual(CONCILIAR);
    expect(await credenciales()).toEqual(CONCILIAR);
    expect(m.guardarContrasena).toHaveBeenCalledOnce();
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.moderar.mock.calls.some(([, args]) => args.p_liberar)).toBe(false);
  });

  it('drops external destinations on contention and never releases the other operation', async () => {
    const rpc = m.moderar.getMockImplementation()!;
    await rpc('preparar_finalizacion_alta', { p_operacion: 'otra', p_iniciar: false });
    m.leerPerfil.mockResolvedValueOnce({ data: perfil, error: null })
      .mockResolvedValueOnce({ data: perfil, error: null })
      .mockResolvedValueOnce({ data: { ...perfil, nombre_usuario: 'ya_fijo' }, error: null });
    expect(await credenciales('https://fuera.example')).toMatchObject({ status: 'error', nextStepHref: '/auth' });
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
    expect(m.setCookie).not.toHaveBeenCalled();
    expect(m.moderar.mock.calls.some(([, args]) => args.p_liberar)).toBe(false);
  });

  it('rechecks the profile after acquiring the reservation before writing either credential', async () => {
    m.leerPerfil.mockResolvedValueOnce({ data: perfil, error: null })
      .mockResolvedValue({ data: { ...perfil, nombre_usuario: 'ya_fijo' }, error: null });
    expect(await credenciales()).toMatchObject({ status: 'error', nextStepHref: '/auth?redirect=%2Fpublicar' });
    expect(m.guardarContrasena).not.toHaveBeenCalled();
    expect(m.actualizar).not.toHaveBeenCalled();
  });

  it('does not overwrite credentials if another request already fixed the username', async () => {
    m.leerPerfil.mockResolvedValue({ data: { ...perfil, nombre_usuario: 'fijo' }, error: null });
    await expect(credenciales()).rejects.toThrow(LISTO);
    expect(m.redirigir).toHaveBeenCalledExactlyOnceWith('/auth?redirect=%2Fpublicar&aviso=acceso-creado');
    expect(m.setCookie).toHaveBeenCalledOnce();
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
