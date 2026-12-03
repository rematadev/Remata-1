import { Hero } from '@/components/landing/hero';
import { SubastasShowcase } from '@/components/landing/subastas-showcase';
import { CategoriasLanding } from '@/components/landing/categorias-landing';
import { ComoFunciona } from '@/components/landing/como-funciona';
import { PorQueRemata } from '@/components/landing/por-que-remata';
import { CtaFinal } from '@/components/landing/cta-final';
import { getSubastasCalientes, getSubastasCerrandoPronto } from '@/lib/subastas/queries';

export default async function HomePage() {
  const [calientes, cerrandoPronto] = await Promise.all([
    getSubastasCalientes(8),
    getSubastasCerrandoPronto(8),
  ]);

  // Evitar duplicados: si una subasta ya está en "calientes", no la mostramos en "cerrando pronto"
  const idsCalientes = new Set(calientes.map((s) => s.id));
  const cerrandoSinDuplicados = cerrandoPronto.filter((s) => !idsCalientes.has(s.id));

  return (
    <main className="min-h-screen">
      <Hero />

      <SubastasShowcase
        titulo="Subastas más calientes"
        subtitulo="Lo que todos quieren — las subastas con más pujas ahora mismo"
        badge="Populares"
        subastas={calientes}
        verTodasHref="/subastas"
        verTodasLabel="Ver todas las subastas"
      />

      <SubastasShowcase
        titulo="Cerrando pronto"
        subtitulo="Apurate, estas subastas están por terminar"
        badge="Urgente"
        subastas={cerrandoSinDuplicados}
        verTodasHref="/subastas"
        verTodasLabel="Ver todas"
      />

      <CategoriasLanding />

      <ComoFunciona />

      <PorQueRemata />

      <CtaFinal />
    </main>
  );
}
