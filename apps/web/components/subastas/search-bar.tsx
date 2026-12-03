'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { useState } from 'react';
import { Search, X } from 'lucide-react';

export function SearchBar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryInicial = searchParams.get('q') ?? '';
  const [query, setQuery] = useState(queryInicial);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams(searchParams.toString());

    if (query.trim()) {
      params.set('q', query.trim());
    } else {
      params.delete('q');
    }

    router.push(`/subastas?${params.toString()}` as Route);
  }

  function handleClear() {
    setQuery('');
    const params = new URLSearchParams(searchParams.toString());
    params.delete('q');
    router.push(`/subastas?${params.toString()}` as Route);
  }

  return (
    <form onSubmit={handleSubmit} className="relative w-full">
      <Search
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-remata-stone/50"
        size={18}
        strokeWidth={2.5}
      />
      <input
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar subastas..."
        className="field-shell pl-10 pr-10"
      />
      {query.length > 0 && (
        <button
          type="button"
          onClick={handleClear}
          className="absolute right-3.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-remata-stone/50 transition-colors hover:bg-remata-sand hover:text-remata-ink"
        >
          <X size={16} />
        </button>
      )}
    </form>
  );
}
