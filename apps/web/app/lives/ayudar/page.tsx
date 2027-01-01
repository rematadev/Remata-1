import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { PantallaAyudar } from '@/components/lives/moderadores/ayudar';
import styles from '@/components/lives/moderadores/moderadores.module.css';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { accesoEstudio } from '@/lib/lives/estudio/acceso';
import { RUTA_AYUDAR } from '@/lib/lives/moderadores/modelo';
import { createServerSupabaseClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Ayudar en un live | Remata', robots: { index: false, follow: false } };

const BLOQUEOS = {
  sin_sesion: { mensaje: 'Iniciá sesión para ver tus invitaciones.', enlace: 'Iniciar sesión', href: buildAuthPath('/auth', RUTA_AYUDAR) },
  sin_celular: { mensaje: 'Verificá tu celular para ayudar en un live.', enlace: 'Completar verificación', href: buildAuthPath('/auth', RUTA_AYUDAR) },
  sin_perfil: { mensaje: 'Completá tu perfil para ayudar en un live.', enlace: 'Completar perfil', href: buildAuthPath('/auth/completar-perfil', RUTA_AYUDAR) },
  restringida: { mensaje: 'Remata frenó tu cuenta y por ahora no podés ayudar en lives.', enlace: 'Ver el motivo', href: '/auth/cuenta-restringida' as Route },
  error: { mensaje: 'No pudimos revisar tu cuenta. Probá de nuevo en un rato.', enlace: 'Volver a los lives', href: '/lives' as Route },
};

export default async function AyudarPage() {
  const acceso = await accesoEstudio();
  if (acceso.tipo !== 'listo') {
    const { mensaje, enlace, href } = BLOQUEOS[acceso.tipo];
    return <main className={styles.pagina}><div className={`${styles.entrada} ${styles.pila}`}>
      <h1>Ayudar en un live</h1><p>{mensaje}</p>
      <Link href={href} className={`${styles.boton} ${styles.pri}`}>{enlace}</Link>
    </div></main>;
  }
  const cliente = acceso.userId ? await createServerSupabaseClient() : null;
  // Sin el nombre de usuario la pantalla sirve igual: solo cambia el texto de ayuda.
  const perfil = cliente && acceso.userId
    ? await cliente.schema('public').from('usuarios').select('nombre_usuario').eq('id', acceso.userId).maybeSingle() : null;
  return <PantallaAyudar userId={acceso.userId} nombreUsuario={perfil?.data?.nombre_usuario ?? null} />;
}
