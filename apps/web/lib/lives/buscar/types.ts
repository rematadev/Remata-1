export type MotivoLive = 'tag' | 'titulo' | 'producto';

export type ResultadoLive = { id: string; titulo: string; vendedorNombre: string; vendedorVerificado?: boolean; tags: string[]; motivo: MotivoLive };

export const TEXTO_MOTIVO: Record<MotivoLive, string | null> = { tag: null, titulo: 'Por el título', producto: 'Por un producto' };

export const LARGO_BUSQUEDA = 80;
