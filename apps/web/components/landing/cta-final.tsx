import Link from 'next/link';

export function CtaFinal() {
  return (
    <section className="relative overflow-hidden py-16 sm:py-24">
      {/* Fondo */}
      <div className="pointer-events-none absolute inset-0 bg-remata-ink" />
      <div className="pointer-events-none absolute -right-20 -top-20 h-[400px] w-[400px] rounded-full bg-remata-orange/15 blur-[100px]" />
      <div className="pointer-events-none absolute -bottom-20 -left-20 h-[300px] w-[300px] rounded-full bg-remata-orange/10 blur-[80px]" />

      <div className="container-shell relative">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            El comercio boliviano merece algo mejor
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-white/60">
            Dejá de arriesgarte con pagos a desconocidos.
            Remata protege tu plata, coordina la entrega y te da la tranquilidad que Marketplace nunca pudo.
          </p>

          <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-center sm:gap-4">
            <Link
              href="/auth"
              className="inline-flex min-h-[3rem] w-full items-center justify-center rounded-full bg-remata-orange px-8 text-sm font-semibold text-white shadow-[0_12px_30px_rgba(255,92,26,0.3)] transition-all hover:bg-[#e95114] sm:w-auto"
            >
              Empezar gratis
            </Link>
            <Link
              href="/subastas"
              className="inline-flex min-h-[3rem] w-full items-center justify-center rounded-full border border-white/20 px-8 text-sm font-semibold text-white transition-all hover:border-white/40 hover:bg-white/5 sm:w-auto"
            >
              Explorar subastas
            </Link>
          </div>

          <p className="mt-6 text-xs text-white/40">
            Sin comisión para compradores · Vendedores: solo pagás cuando vendés
          </p>
        </div>
      </div>
    </section>
  );
}
