/** Deja inerte todo lo que no contiene a `raiz`; devuelve cómo deshacerlo. */
export function aislar(raiz: HTMLElement): () => void {
  const puestos = new Set<Element>();
  const cerrar = () => {
    for (let nodo: HTMLElement = raiz; nodo !== document.body && nodo.parentElement; nodo = nodo.parentElement) {
      for (const hermano of nodo.parentElement.children) {
        if (hermano === nodo || hermano.hasAttribute('inert')) continue;
        hermano.setAttribute('inert', '');
        puestos.add(hermano);
      }
    }
  };
  cerrar();
  const observador = new MutationObserver(cerrar);
  for (let nodo = raiz.parentElement; nodo && nodo !== document.documentElement; nodo = nodo.parentElement) {
    observador.observe(nodo, { childList: true });
  }
  return () => {
    observador.disconnect();
    puestos.forEach((e) => e.removeAttribute('inert'));
  };
}
