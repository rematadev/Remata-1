import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { Estudio } from '@/components/lives/estudio/estudio';
import styles from '@/components/lives/estudio/estudio.module.css';
import { buildAuthPath } from '@/lib/auth/build-auth-path';
import { accesoEstudio } from '@/lib/lives/estudio/acceso';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Transmitir en vivo | Remata' };

const BLOQUEOS = {
  sin_sesion: {
    mensaje: 'Iniciá sesión para transmitir en vivo.',
    enlace: 'Iniciar sesión',
    href: buildAuthPath('/auth', '/lives/estudio'),
  },
  sin_celular: {
    mensaje: 'Verificá tu celular para transmitir en vivo.',
    enlace: 'Completar verificación',
    // Manda el código por SMS a una cuenta que ya existe y vuelve acá.
    href: buildAuthPath('/auth', '/lives/estudio'),
  },
  sin_perfil: {
    mensaje: 'Completá tu perfil para transmitir en vivo.',
    enlace: 'Completar perfil',
    href: buildAuthPath('/auth/completar-perfil', '/lives/estudio'),
  },
  restringida: {
    mensaje: 'Remata frenó tu cuenta y por ahora no podés transmitir.',
    enlace: 'Ver el motivo',
    href: '/auth/cuenta-restringida' as Route,
  },
  error: {
    mensaje: 'No pudimos revisar tu cuenta. Probá de nuevo en un rato.',
    enlace: 'Volver a los lives',
    href: '/lives' as Route,
  },
};

export default async function EstudioPage() {
  const acceso = await accesoEstudio();
  if (acceso.tipo === 'listo') return <Estudio userId={acceso.userId} ahoraServidor={Date.now()} />;

  const { mensaje, enlace, href } = BLOQUEOS[acceso.tipo];
  return (
    <main className={styles.pagina}>
      <h1>Transmitir en vivo</h1>
      <p>{mensaje}</p>
      <Link href={href} className={`${styles.btn} ${styles.pri}`}>
        {enlace}
      </Link>
    </main>
  );
}
