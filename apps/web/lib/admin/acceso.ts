import { redirect } from 'next/navigation';
import { leerNiveles } from './niveles';
import { puede, type Nivel, type SeccionId } from './secciones';

/** Guarda de cada página del panel. Null: no se pudo comprobar y no hay que mostrar nada más que el error. */
export async function exigirSeccion(id: SeccionId): Promise<Nivel[] | null> {
  let niveles: Nivel[];
  try {
    niveles = await leerNiveles();
  } catch {
    console.error('admin: no se pudieron leer los niveles');
    return null;
  }
  if (!niveles.length) redirect('/perfil');
  if (!puede(niveles, id)) redirect('/admin');
  return niveles;
}
