'use client';

import { useState } from 'react';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';

/** Abre por un minuto la copia privada de una foto que quitó Remata. */
export function FotoQuitada({ ruta }: { ruta: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  async function ver() {
    setError('');
    const pedido = await createBrowserSupabaseClient()?.storage.from('fotos-retiradas').createSignedUrl(ruta, 60)
      .catch(() => null);
    if (pedido?.data) setUrl(pedido.data.signedUrl);
    else setError('No pudimos abrir la foto. Intentá de nuevo.');
  }

  return (
    <>
      <button type="button" className="min-h-11 w-max text-sm font-bold underline" onClick={() => void ver()}>Ver foto quitada</button>
      {url && <img src={url} alt="Foto quitada" className="max-h-60 w-max max-w-full rounded-xl" />}
      {error && <p role="alert" className="text-sm font-semibold text-remata-red-live">{error}</p>}
    </>
  );
}
