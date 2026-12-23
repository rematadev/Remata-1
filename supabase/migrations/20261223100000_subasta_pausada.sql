-- Va sola: un valor nuevo de enum no se puede usar en la transacción que lo agrega.
-- 'pausada' = subasta con el producto reservado en un live. El cierre y procesar_puja
-- solo actúan sobre 'activa', así que no cierra, no acepta pujas ni se extiende.
alter type public.estado_subasta add value if not exists 'pausada';
