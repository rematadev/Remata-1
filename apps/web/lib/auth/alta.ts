import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { leerCookieAlta, validarTokenAlta } from '@/lib/supabase/alta';
import { createPendingSupabaseClient } from '@/lib/supabase/pending';
import type { SupabasePublicClient } from '@/lib/supabase/server';
import type { Database } from '@/lib/supabase/types';
import { nombreUsuarioSchema } from '@/lib/validations/auth/nombre-usuario';
import type { DatosCuentaInput } from '@/lib/validations/auth/profile';
import { buildAuthPath } from './build-auth-path';
import { isAllowedAuthRedirect } from './resolve-auth-redirect';

// Señal de interfaz, nunca de autorización. En otra instancia solo confiamos en el perfil confirmado.
const altasEnEjecucion = new Map<string, string>();

type AltaRechazada = { estado: 'sin-sesion' | 'invalida' | 'suspendida' | 'error' | 'completa' };

export async function revisarAlta(auth: SupabasePublicClient['auth'], token: string, telefonoSolicitado?: string) {
  const identidad = await validarTokenAlta(auth, token);
  if (!identidad || (telefonoSolicitado !== undefined && identidad.telefono !== telefonoSolicitado)) {
    return { estado: 'invalida' } satisfies AltaRechazada;
  }

  const admin = createAdminSupabaseClient();
  if (!admin) return { estado: 'error' } satisfies AltaRechazada;
  const { user, telefono } = identidad;
  const id = user.id;
  const cuenta = await admin.rpc('cuenta_habilitada_recuperacion', { p_usuario_id: id });
  if (cuenta.error || typeof cuenta.data !== 'boolean') return { estado: 'error' } satisfies AltaRechazada;
  if (!cuenta.data) return { estado: 'suspendida' } satisfies AltaRechazada;

  const perfil = await admin.from('usuarios')
    .select('nombre_usuario, nombre, apellido, email, ciudad, zona, mostrar_telefono').eq('id', id).maybeSingle();
  if (perfil.error) return { estado: 'error' } satisfies AltaRechazada;
  if (perfil.data?.nombre_usuario != null) return { estado: 'completa' } satisfies AltaRechazada;

  // user_metadata solo sugiere un nombre. No acredita que exista contraseña.
  const sugerido = nombreUsuarioSchema.safeParse(user.user_metadata?.nombre_usuario);
  return {
    estado: 'ok' as const,
    telefono,
    datosPendientes: !perfil.data?.nombre || !perfil.data.apellido || !perfil.data.email,
    datosIniciales: perfil.data ? {
      nombre: perfil.data.nombre, apellido: perfil.data.apellido, email: perfil.data.email,
      ciudad: perfil.data.ciudad, zona: perfil.data.zona, mostrarTelefono: perfil.data.mostrar_telefono ?? false,
    } : undefined,
    nombreSugerido: sugerido.success ? sugerido.data : undefined,
    guardarPerfil(datos: DatosCuentaInput) {
      const campos = {
        nombre_completo: `${datos.nombre} ${datos.apellido}`.slice(0, 80).trim(),
        nombre: datos.nombre,
        apellido: datos.apellido,
        email: datos.email,
        ciudad: datos.ciudad,
        zona: datos.zona,
        mostrar_telefono: datos.mostrarTelefono,
      } satisfies Database['public']['Tables']['usuarios']['Update'];
      const anterior = perfil.data;
      if (!anterior) return admin.from('usuarios').insert({ ...campos, id, telefono }).select('id').maybeSingle();
      // Si otra solicitud completó este campo, este formulario ya está desactualizado.
      const pendiente = (['nombre', 'apellido', 'email'] as const).find(campo => !anterior[campo]);
      if (!pendiente) return { data: null, error: null };
      const valor = anterior[pendiente];
      const escritura = admin.from('usuarios').update(campos).eq('id', id).is('nombre_usuario', null);
      return (valor === null ? escritura.is(pendiente, null) : escritura.eq(pendiente, valor))
        .select('id').maybeSingle();
    },
    async finalizar(nombreUsuario: string, password: string) {
      const operacion = crypto.randomUUID();
      const clave = { p_usuario_id: id, p_operacion: operacion };
      type Respuesta = PromiseLike<{ data: boolean | null; error: unknown }>;
      const alta = admin as typeof admin & {
        rpc(fn: 'preparar_finalizacion_alta', args: typeof clave & { p_iniciar: boolean }): Respuesta;
        rpc(fn: 'alta_en_curso', args: { p_usuario_id: string }): Respuesta;
        rpc(fn: 'marcar_alta_incierta', args: typeof clave): Respuesta;
      };
      const reserva = async (accion: 'reservar' | 'iniciar' | 'liberar') => {
        try {
          const { data, error } = accion === 'liberar'
            ? await admin.rpc('reservar_finalizacion_alta', { ...clave, p_liberar: true })
            : await alta.rpc('preparar_finalizacion_alta', { ...clave, p_iniciar: accion === 'iniciar' });
          return !error && typeof data === 'boolean' ? data : null;
        } catch {
          return null;
        }
      };
      const inicio = await reserva('reservar');
      // Si se perdió la respuesta, solo podemos borrar la reserva de esta operación.
      const rastro = { usuarioId: id, operacion };
      const conciliar = async () => {
        try {
          const marca = await alta.rpc('marcar_alta_incierta', clave);
          if (marca.error) console.error('No se pudo marcar el alta para soporte.', rastro);
        } catch {
          console.error('No se pudo marcar el alta para soporte.', rastro);
        }
        return { estado: 'conciliar' } as const;
      };
      if (inicio === null) {
        if (await reserva('liberar') === true) return { estado: 'inicio-sin-confirmar' } as const;
        console.error('No se pudo confirmar la liberación de la reserva de alta.', rastro);
        return conciliar();
      }
      if (!inicio) {
        // Solo orienta al usuario: nunca libera, aprueba ni retoma la otra operación.
        try {
          const { data, error } = await alta.rpc('alta_en_curso', { p_usuario_id: id });
          if (!error && data === true) {
            if (altasEnEjecucion.has(id)) return { estado: 'otra-solicitud' } as const;
            // La marca de soporte también puede fallar. Una reserva reciente por sí sola no basta.
            for (const espera of [0, 350, 700]) {
              if (espera) await new Promise(resolve => setTimeout(resolve, espera));
              const perfilActual = await admin.from('usuarios').select('nombre_usuario').eq('id', id).maybeSingle();
              if (perfilActual.error) break;
              if (perfilActual.data?.nombre_usuario) return { estado: 'otra-solicitud' } as const;
            }
          }
        } catch {
          console.error('No se pudo comprobar la otra solicitud de alta.', rastro);
        }
        return { estado: 'conciliar' } as const;
      }
      // No liberar ante una escritura de resultado incierto: podría seguir en curso.
      let liberar = true;
      const ejecutar = async () => {
        const actual = await revisarAlta(auth, token, telefono);
        if (actual.estado === 'completa') return { estado: 'otra-solicitud' } as const;
        if (actual.estado !== 'ok' || actual.datosPendientes) return { estado: 'ocupada' } as const;
        const titular = await admin.from('usuarios').select('id').eq('nombre_usuario', nombreUsuario).neq('id', id).maybeSingle();
        if (titular.error) return { estado: 'usuario-sin-revisar' } as const;
        if (titular.data) return { estado: 'usuario-tomado' } as const;
        // Una cancelación de soporte invalida al escritor antes de que pueda tocar Auth.
        const escritura = await reserva('iniciar');
        // Sin respuesta aún no llamamos a Auth: intentar liberar solo nuestra operación.
        if (escritura === null) return { estado: 'inicio-sin-confirmar' } as const;
        liberar = false;
        if (!escritura) return { estado: 'transicion-denegada' } as const;
        const { error } = await admin.auth.admin.updateUserById(id, { password });
        // same_password confirma que Auth ya tiene esa contraseña; el alta volvió a comprobar el OTP.
        if (error && error.code !== 'same_password') {
          liberar = error.status !== undefined && error.status >= 400 && error.status < 500
            && error.status !== 408 && error.code !== 'request_timeout';
          if (!liberar) return { estado: 'conciliar' } as const;
          return { estado: 'contrasena', codigo: error.code } as const;
        }
        const usuario = await admin.from('usuarios')
          .update({ nombre_usuario: nombreUsuario, debe_cambiar_contrasena: false })
          .eq('id', id).is('nombre_usuario', null).select('nombre_usuario, debe_cambiar_contrasena').maybeSingle();
        liberar = !usuario.error || (usuario.status >= 400 && usuario.status < 500 && usuario.status !== 408);
        if (!liberar) return { estado: 'conciliar' } as const;
        const confirmado = usuario.data?.nombre_usuario === nombreUsuario && usuario.data.debe_cambiar_contrasena === false;
        return { estado: 'usuario', usuario: confirmado ? usuario : { ...usuario, data: null } } as const;
      };
      altasEnEjecucion.set(id, operacion);
      const resultado = await ejecutar().catch(() => ({ estado: 'conciliar' } as const)).finally(() => {
        if (altasEnEjecucion.get(id) === operacion) altasEnEjecucion.delete(id);
      });
      if (resultado.estado === 'transicion-denegada') return { estado: 'conciliar' } as const;
      if (!liberar) {
        console.error('Alta pendiente por una escritura sin confirmar.', rastro);
        return conciliar();
      }
      if (await reserva('liberar') !== true) {
        console.error('No se pudo liberar la reserva de alta.', rastro);
        // Un alta ya confirmada no necesita reintento. En cualquier otro caso no prometerlo.
        if (resultado.estado !== 'usuario' || resultado.usuario.error || !resultado.usuario.data) {
          return conciliar();
        }
      }
      return resultado;
    },
  };
}

export async function leerAlta() {
  const token = await leerCookieAlta();
  if (!token) return { estado: 'sin-sesion' } satisfies AltaRechazada;
  const pendiente = await createPendingSupabaseClient();
  if (!pendiente) return { estado: 'error' } satisfies AltaRechazada;
  return revisarAlta(pendiente.client.auth, token);
}

export function rutaAlta(path: string, destino: unknown) {
  return buildAuthPath(path, typeof destino === 'string' && isAllowedAuthRedirect(destino) ? destino : undefined);
}
