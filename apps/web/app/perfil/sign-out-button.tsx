'use client';

import { useTransition } from 'react';
import { LogOut } from 'lucide-react';
import { signOut } from '@/lib/auth/actions/sign-out';

export function SignOutButton() {
  const [isPending, startTransition] = useTransition();

  function handleSignOut() {
    startTransition(async () => {
      await signOut();
    });
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={isPending}
      className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.06] px-3 py-1.5 text-xs font-semibold text-remata-stone transition-all hover:border-red-300 hover:text-red-600 disabled:opacity-60"
    >
      <LogOut size={14} />
      {isPending ? 'Saliendo...' : 'Cerrar sesión'}
    </button>
  );
}
