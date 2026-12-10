# Subcategorías de productos
Branch: `feat/subcategorias`, stacked on `feat/blanco-y-tinta-web` (PR #1, unmerged). Two-level taxonomy (categoría → subcategoría) for publishing, filtering and search.
Runner: `pnpm test:web`, `pnpm lint:web`, `pnpm typecheck:web`, `pnpm test:db` (local Supabase only, never the hosted database).

## Specs
- S1: “Necesito que trabajemos en sub categorias. Por ejemplo en Electronicos deberia haber celulares para que la busqueda del usuario sea mejor. Hace una investigacion en base a las categorias que tenemos que subcategorias crear.”
- S2: User decisions, verbatim: “1. Si 2. No animales ni nada vivo 3. Mas adelante. 4. dejalo como subcategoria.” They answer, in order: (1) the subcategory is mandatory when publishing; (2) no animals or anything alive; (3) cars and motorcycles come later, not now; (4) Celulares stays a subcategory of Electrónica.
- S3: Approved taxonomy (the user selected all 63 rows of the proposed table). IDs are `<categoria_id>-<slug>`. Order is as listed, with “Otros” last in each category.
  - `electronica`: celulares “Celulares”, accesorios-celulares “Accesorios para celulares”, computadoras “Computadoras y laptops”, tablets “Tablets”, consolas “Consolas y videojuegos”, audio “Audio”, tv-video “TV y video”, camaras-drones “Cámaras y drones”, relojes-inteligentes “Relojes inteligentes”, otros “Otros”
  - `vehiculos`: scooters-bicis-electricas “Scooters y bicis eléctricas”, repuestos “Repuestos y autopartes”, llantas-aros “Llantas y aros”, accesorios “Accesorios para vehículos”, otros “Otros”
  - `hogar`: muebles “Muebles”, colchones-ropa-cama “Colchones y ropa de cama”, electrodomesticos “Electrodomésticos”, pequenos-electrodomesticos “Pequeños electrodomésticos”, climatizacion “Aire acondicionado y ventiladores”, cocina-menaje “Cocina y menaje”, decoracion-iluminacion “Decoración e iluminación”, jardin-patio “Jardín y patio”, otros “Otros”
  - `ropa`: mujer “Ropa de mujer”, hombre “Ropa de hombre”, calzado “Calzado”, carteras-mochilas “Carteras y mochilas”, relojes-joyas-lentes “Relojes, joyas y lentes”, belleza “Belleza y cuidado personal”, otros “Otros”
  - `deportes`: bicicletas “Bicicletas”, gimnasio-fitness “Gimnasio y fitness”, futbol-equipo “Fútbol y deportes de equipo”, camping-caza-pesca “Camping, caza y pesca”, ropa-calzado-deportivo “Ropa y calzado deportivo”, otros “Otros”
  - `herramientas`: electricas “Herramientas eléctricas”, manuales “Herramientas manuales”, generadores-compresores “Generadores y compresores”, jardineria “Jardinería”, construccion-soldadura “Construcción y soldadura”, otros “Otros”
  - `juguetes`: juguetes “Juguetes”, juegos-mesa “Juegos de mesa”, coches-sillas-bebe “Coches y sillas para bebé”, muebles-infantiles “Muebles infantiles”, ropa-bebe-ninos “Ropa de bebé y niños”, otros “Otros”
  - `libros`: escolares-universitarios “Escolares y universitarios”, literatura “Literatura y novelas”, infantiles-comics “Infantiles y cómics”, utiles-oficina “Útiles y oficina”, otros “Otros”
  - `mascotas`: alimento “Alimento”, accesorios-juguetes “Accesorios y juguetes”, camas-transportadoras “Camas, casas y transportadoras”, peceras-acuarios “Peceras y acuarios”, otros “Otros”
  - `otros`: instrumentos-musicales “Instrumentos musicales”, coleccionables-antiguedades “Coleccionables y antigüedades”, arte-manualidades “Arte y manualidades”, otros “Otros”
- S4: User answered “Sí, todo” to: “¿Implemento las subcategorías como te describí, incluyendo que la búsqueda también mire la subcategoría?”. The approved description includes:
  - DB: a subcategory table tied to its category; each product gets a mandatory subcategory; the DB rejects mismatched pairs; existing products move to their category's “Otros”; local DB only.
  - Publishing: a second mandatory “Subcategoría” selector that changes with the category, plus this permanent notice: “No se permiten animales, plantas ni nada vivo. Autos y motos todavía no.”
  - Browsing: in `/subastas`, choosing a category shows its subcategories as a filter. Search matches the title (as today) OR the subcategory name, so “celulares” finds an “iPhone 15 Pro”.
  - Landing: shortcuts that point to non-existent categories (“Ropa y calzado”, “Gaming”, “Accesorios”) now point to real categories/subcategories.
- S5: User answered “Encima del PR #1” to the branch question: “Rama nueva desde feat/blanco-y-tinta-web: sin conflictos y con el diseño nuevo. Se mergea después del #1.”

## Contract (shared by all tasks)
- Table `public.subcategorias(id text primary key, categoria_id text not null references public.categorias(id), nombre text not null, orden smallint not null default 0, created_at timestamptz not null default now(), unique (categoria_id, id))`. Public read RLS, like `categorias`.
- `productos.subcategoria_id text not null`, composite FK `(categoria_id, subcategoria_id) references subcategorias(categoria_id, id)`, plus an index on `subcategoria_id`.
- TS source of truth: `apps/web/lib/categorias/catalogo.ts` exports the S3 taxonomy (`CATEGORIAS` with nested `subcategorias`, each `{ id, nombre, orden }`), plus helpers `getSubcategorias(categoriaId)`, `esSubcategoriaDe(categoriaId, subcategoriaId)` and `getSubcategoria(id)`. Every web layer reads it instead of hardcoding ids.
- URL filter: `subcategoria=<id>` alongside `categoria=<id>`. A child that doesn't belong to the parent is ignored. Changing or clearing the parent clears the child.

## Tasks
- T1 · S2, S3, S4 · writer · blocked (pgTAP not executed: Docker not installed) · `275b55a`, `24ac1fc` · forward migration (table, seed, backfill to `<cat>-otros`, NOT NULL, composite FK, index, RLS) plus pgTAP (hierarchy, mismatch rejected, backfill, public read; existing fixtures updated). Risk: item 1 (stored data / schema).
- T2 · S3, S4 · writer · done · `d891362`, `24ac1fc` · `lib/categorias/catalogo.ts`, Supabase and domain types, queries carry `subcategoriaId`, filtros (subcategoria filter; q matches title or subcategory name, case- and accent-insensitive for the subcategory name), mocks with real subcategories. Risk: item 3 (shared feed filter).
- T3 · S2, S4 · writer · done · `7aa7af7` · publishing: zod validation from the catalog, dependent required select, server action persists and validates the pair, prohibited-items notice. Risk: none expected.
- T4 · S4 · writer · done · `aa3936e` · browsing: sidebar/category filter shows children, URL handling, landing/hero shortcuts fixed. Risk: none expected.
- T5 · S1–S5 · parent · done except DB execution · build, browser checks on the mock build, `pnpm test:db` locally, review gate, commits.

## Log
- L1: “Necesito que trabajemos en sub categorias. Por ejemplo en Electronicos deberia haber celulares para que la busqueda del usuario sea mejor. Hace una investigacion en base a las categorias que tenemos que subcategorias crear.”
- L2: Research: ECDB via El Deber/HostDron puts Bolivian ecommerce at electronics 24.5 %, fashion 22 %, home 11.6 %. Mercado Libre uses two levels with about 10 subcategories plus “Otros”. Baymard: about 10 options per group, attributes as filters. El Dorado launched in Santa Cruz in Oct 2026 with celulares, motos and autos. A 65-row proposal was shown in a UI table.
- L3: “1. Si 2. No animales ni nada vivo 3. Mas adelante. 4. dejalo como subcategoria.” Removed the autos/motos rows and plants from the examples (63 rows); the user selected all 63.
- L4: Explorer map: `categorias` is flat (`supabase/migrations/20260410170000_create_subastas_schema.sql:9-28`) and `productos.categoria_id` is a required FK. Publishing inserts the product and then the auction in `lib/publicar/actions.ts` (no RPC). The ten ids are hardcoded in `lib/validations/publicar/producto.ts` and `app/publicar/publicar-form.tsx`. The feed filters in JS (`lib/subastas/filtros.ts`, title-only `q`). The landing links `ropa-calzado`, `gaming` and `accesorios` are broken. Five pgTAP fixtures insert products with `otros`. The demo seed migration inserts products, so a backfill is needed even on reset.
- L5: “Sí, todo” + “Encima del PR #1”. Created `feat/subcategorias` from `48e1a3f`.
- L6: Workers T1–T4 done. T1 SQL was written, but `docker` was not found, so `pnpm db:reset` / `pnpm test:db` could not run (pgTAP unexecuted). Parent fix: “otros” no longer matches every “Otros” subcategory (RED→GREEN). Browser on the mock build: the subcategory list shows under Electrónica; Celulares narrows to 2 phones; a mismatched child is ignored; q=celulares/consolas works and q=otros returns nothing; the publish dependent select resets on category change; the notice renders verbatim (14px ink); landing hrefs are all valid.
- L7: Independent verify: S3 matches 63/63 between spec, SQL and TS; S1, S2, S5 PASS by source; S4 execution UNVERIFIED (its runner setup failed; no Docker). Its lone-combining-accent finding was fixed with a RED→GREEN test, and pgTAP now asserts the demo products exist (`24ac1fc`).
- L8: Native review (lineage `review-130913b8ac5fdc67`, lenses risk + reliability) approved and acknowledged. Advisories: R3-001 URL→filter wiring (verified in the browser); R3-002 non-mock select (`select('*')`, not a defect); R3-003 TS/SQL catalog drift. Added `apps/web/lib/categorias/catalogo-seed.test.ts`, which passes now and failed when one name was altered.
