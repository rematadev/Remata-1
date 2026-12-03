'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';

type FilterSectionProps = {
  titulo: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
};

export function FilterSection({ titulo, defaultOpen = true, children }: FilterSectionProps) {
  const [abierto, setAbierto] = useState(defaultOpen);

  return (
    <div className="border-b border-remata-stone/10 pb-3">
      <button
        type="button"
        onClick={() => setAbierto(!abierto)}
        className="flex w-full items-center justify-between py-2 text-xs font-bold uppercase tracking-wider text-remata-stone/60 transition-colors hover:text-remata-ink"
      >
        {titulo}
        <ChevronDown
          size={14}
          className={`transition-transform duration-200 ${abierto ? 'rotate-180' : ''}`}
        />
      </button>

      <div
        className={`grid transition-all duration-200 ease-out ${
          abierto ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="flex flex-col gap-1 pt-1">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
