# Feature: datos obligatorios de la cuenta
Branch `feat/login-usuario-password` (continues it). Accounts must provide Nombre, Apellido and email; optional Ciudad (list) and Zona; the user chooses whether to show their phone publicly.
High risk (stored personal data + public exposure of phone, items 1-2): verify + native review per unit.

## Specs
- S1 User: "Necesitamos que la cuenta tenga de manera obligatoria Nombre y Apellido"
- S2 User: "Al momento de crear la cuenta hay que pedir todos los datos. Nombre Completo, Apellido, email son obligatorios. despues estan los campos Ciudad, Zona. El usuario tiene la opcion de elegir mostrar su numero de telefono o no mostrarlo"
- S3 When: "En completar perfil — Igual que hoy: después de validar el celular, junto con el toggle de vendedor. El registro queda corto: usuario, celular y contraseña."
- S4 Email: "Solo se guarda — Se valida el formato y que no lo use otra cuenta. No se manda un mail de confirmación, porque el celular ya valida la cuenta."
- S5 Ciudad: "Lista de ciudades — Un selector con las ciudades de Bolivia, empezando por Santa Cruz de la Sierra."
- S6 Phone visibility: "Cualquiera, en su perfil y tienda — Aparece en la página pública de su tienda o perfil."
- S7 Existing accounts: "Pedirlos al entrar — La próxima vez que entren, la app les pide Nombre, Apellido y email antes de seguir."

## Tasks
- [x] T1 S1,S2,S4,S5,S6 — DB: columns nombre, apellido, email (unique case-insensitive), ciudad (fixed list), zona, mostrar_telefono (default false); nombre_completo kept in sync; perfiles_publicos exposes telefono only when mostrar_telefono; onboarding accepts the new fields; pgTAP — worker — commit: 4de688d (native review approved review-2808fc164cac464e)
- [x] T2 S2,S3,S7 — App: completar-perfil collects all fields; /auth/completar-datos + middleware gate for existing profiles missing nombre/apellido/email; tests — worker — commit: b2035a7 (native review approved review-be2a461c1b8e6b8f)
- [x] T3 S2,S6 — /perfil edits the data (incl. phone visibility); /tiendas/[slug] shows the phone when allowed; tests — worker — commit: d529291 (native review approved review-0faccb5d9271b4f7)

## Log
- L1 User: "Necesitamos que la cuenta tenga de manera obligatoria Nombre y Apellido"
- L2 User (custom answer): "Al momento de crear la cuenta hay que pedir todos los datos. Nombre Completo, Apellido, email son obligatorios. despues estan los campos Ciudad, Zona. El usuario tiene la opcion de elegir mostrar su numero de telefono o no mostrarlo"
- L3 Answers: email "Solo se guarda"; ciudad "Lista de ciudades"; phone "Cualquiera, en su perfil y tienda"; existing "Pedirlos al entrar"; step "En completar perfil".
- L4 Design (agent): "Nombre Completo" in L2 read as the first name field (Nombre). nombre/apellido 2-40 chars each, letters (incl. accents/ñ), spaces, apostrophe, hyphen; nombre_completo = nombre || ' ' || apellido maintained by trigger (existing reads keep working). email trimmed, lowercased, unique. Ciudad list: Santa Cruz de la Sierra, La Paz, El Alto, Cochabamba, Sucre, Oruro, Potosí, Tarija, Trinidad, Cobija. Zona free text up to 60. mostrar_telefono default false.
- L5 T1 done: 324 pgTAP. Review advisories → T2: new 10-arg onboarding accepts SQL nulls for nombre/apellido/email and falls back to legacy (must reject); invalid nombre/ciudad surface as raw 23514 (map to Spanish field errors). → T3: the trigger overrides nombre_completo when nombre+apellido exist, so /perfil and /tienda/editar must edit nombre/apellido instead of nombre_completo. Accepted by design (S4, no email verification): a user could claim someone else's email first; note in BACKLOG.
- L6 T2 done: 358 pgTAP, 359 vitest. Onboarding body moved to private.completar_onboarding_vendedor (not exposed by the API). Advisories: 'obligatorios' RPC message unmapped (unreachable after zod); fail-open gate on profile read errors untested; error-mapping order fragile.
- L7 T3 done: 382 vitest; removed the unused name-only editor (update-profile*, edit-name-form) so nothing writes nombre_completo directly. Live: /tiendas/carla-tech 200. Advisories in BACKLOG.
