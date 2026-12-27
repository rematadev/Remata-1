const PASOS = [
  {
    numero: '01',
    icono: '🔍',
    titulo: 'Encontrá lo que buscás',
    descripcion:
      'Navegá subastas activas en tiempo real. Filtrá por categoría, precio o condición. Todo verificado.',
  },
  {
    numero: '02',
    icono: '🔨',
    titulo: 'Pujá o comprá',
    descripcion:
      'Hacé tu oferta en la subasta o comprá a precio fijo. El precio es vinculante — nada de regateo después.',
  },
  {
    numero: '03',
    icono: '📦',
    titulo: 'Recibí con garantía',
    descripcion:
      'Elegís uno de los días y lugares de quien vende, o coordinan un Yango por WhatsApp. Tu plata queda protegida hasta que confirmés que recibiste el producto.',
  },
] as const;

export function ComoFunciona() {
  return (
    <section className="py-16 sm:py-24">
      <div className="container-shell">
        {/* Header */}
        <div className="mx-auto max-w-2xl text-center">
          <div className="eyebrow mx-auto w-fit text-sm">Así de fácil</div>
          <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-remata-ink sm:text-4xl">
            Tres pasos y listo
          </h2>
          <p className="mt-3 text-base text-remata-stone">
            Sin vueltas, sin letra chica, sin sorpresas.
          </p>
        </div>

        {/* Pasos */}
        <div className="mx-auto mt-12 grid max-w-4xl gap-6 sm:mt-16 sm:grid-cols-3 sm:gap-8">
          {PASOS.map((paso) => (
            <div
              key={paso.numero}
              className="group relative rounded-2xl border border-black/[0.06] bg-white p-6 transition-all duration-300 hover:border-remata-orange/30 hover:shadow-card"
            >
              {/* Número decorativo */}
              <span className="absolute -top-3 right-4 rounded-full bg-remata-peach px-2.5 py-0.5 text-sm font-bold text-remata-orange">
                {paso.numero}
              </span>

              <span className="text-3xl">{paso.icono}</span>

              <h3 className="mt-4 text-lg font-bold text-remata-ink">
                {paso.titulo}
              </h3>

              <p className="mt-2 text-sm leading-relaxed text-remata-stone">
                {paso.descripcion}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
