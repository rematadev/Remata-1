'use client';

import { useEffect, useState } from 'react';
import { crearGuardadoTags, type EstadoTags } from '@/lib/lives/estudio/tags-guardado';
import type { FuenteEstudio } from '@/lib/lives/estudio/types';

export function useTags(fuente: FuenteEstudio, liveId: string | undefined) {
  const [estado, setEstado] = useState<EstadoTags>({ tags: [], texto: '', listo: true, invalido: '', error: '', reintento: null });
  const [control] = useState(() => crearGuardadoTags(fuente, setEstado));
  useEffect(() => {
    if (liveId) control.vincular(liveId);
  }, [control, liveId]);
  return { ...control, ...estado };
}

export type ControlTags = ReturnType<typeof useTags>;
