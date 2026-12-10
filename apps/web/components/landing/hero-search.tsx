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
        className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-remata-secondary"
        size={20}
        strokeWidth={2.5}
      />
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscá celulares, consolas, bicicletas..."
        className="w-full rounded-full border border-remata-control-outline bg-white py-3.5 pl-12 pr-28 text-sm text-remata-ink shadow-soft outline-none transition-all placeholder:text-remata-secondary focus:border-remata-accent focus:ring-2 focus:ring-remata-ink focus:ring-offset-2"
      />
      <button
        type="submit"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-full bg-remata-orange px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-remata-accent-hover"
      >
        Buscar
      </button>
    </form>
  );
}
