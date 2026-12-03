import { redirect } from 'next/navigation';

/** Ruta legacy — redirige al flujo principal de auth */
export default function AuthCelularPage() {
  redirect('/auth');
}
