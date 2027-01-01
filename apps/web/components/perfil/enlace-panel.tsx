import { ShieldCheck } from 'lucide-react';
import Link from 'next/link';

export function EnlacePanel() {
  return (
    <Link href="/admin" className="mt-4 flex min-h-11 items-center gap-3 rounded-2xl border border-remata-accent bg-white p-5 text-remata-ink">
      <ShieldCheck size={20} aria-hidden="true" className="shrink-0" />
      <span className="min-w-0 flex-1 font-bold">Panel de Remata</span>
      <span aria-hidden="true">→</span>
    </Link>
  );
}
