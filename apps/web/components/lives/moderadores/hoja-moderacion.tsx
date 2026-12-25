'use client';

import type { ComponentProps, KeyboardEvent } from 'react';
import { Hoja } from '@/components/lives/feed/hoja';

const SELECTOR = 'a[href], button, input:not([type=hidden]), select, textarea, [tabindex]';

function envolverFoco(e: KeyboardEvent<HTMLDivElement>) {
  if (e.key !== 'Tab' || !(e.target instanceof HTMLElement)) return;
  const dialogo = e.target.closest('dialog[open]');
  if (!dialogo) return;
  const destinos = Array.from(dialogo.querySelectorAll<HTMLElement>(SELECTOR)).filter((el) =>
    el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length > 0);
  const destino = e.shiftKey ? destinos.at(-1) : destinos[0];
  const limite = e.shiftKey ? destinos[0] : destinos.at(-1);
  // En Chrome, el Tab nativo puede ceder un turno a la barra del navegador.
  if (destino && (e.target === limite || !destinos.includes(e.target))) {
    e.preventDefault();
    destino.focus();
  }
}

export function HojaModeracion(props: ComponentProps<typeof Hoja>) {
  return <div onKeyDown={envolverFoco}><Hoja {...props} /></div>;
}
