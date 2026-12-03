import type { ReactNode } from 'react';

/**
 * Layout de auth — los flujos de login son fullscreen.
 * El navbar se oculta vía CSS global en el body.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div data-auth-layout="">
      {children}
    </div>
  );
}
