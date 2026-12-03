'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Route } from 'next';

/**
 * Barra de búsqueda del hero de la landing.
 * Submit navega a /subastas?q=... (no depende de searchParams del feed).
 */
export function HeroSearch() {
  const router = useRouter();
  const [query, setQuery] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      router.push(`/subastas?q=${encodeURIComponent(trimmed)}` as Route);
    } else {
      router.push('/subastas' as Route);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="relative mx-auto w-full max-w-xl">
      <Search
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-remata-stone/50"
        size={20}
        strokeWidth={2.5}
      />
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscá celulares, consolas, bicicletas..."
        className="w-full rounded-full border border-black/[0.08] bg-white py-3.5 pl-12 pr-28 text-sm text-remata-ink shadow-[0_4px_24px_rgba(13,13,13,0.06)] outline-none transition-all placeholder:text-remata-stone/60 focus:border-remata-orange/50 focus:shadow-[0_4px_24px_rgba(255,92,26,0.1)]"
      />
      <button
        type="submit"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-remata-orange px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#e95114]"
      >
        Buscar
      </button>
    </form>
  );
}
