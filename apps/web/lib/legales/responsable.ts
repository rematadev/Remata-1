export type Responsable = {
  nombre: string;
  nit: string;
  direccion: string;
  contacto: string;
  /** Lo pone en true quien revise los textos. */
  revisado: boolean;
};

export const RESPONSABLE: Responsable = {
  nombre: '',
  nit: '',
  direccion: '',
  contacto: '',
  revisado: false,
};

/** Sin esto las páginas legales no existen ni se las da por aceptadas. */
export function legalesCompletos(r: Responsable = RESPONSABLE) {
  return r.revisado && [r.nombre, r.nit, r.direccion, r.contacto].every((dato) => dato.trim() !== '');
}
