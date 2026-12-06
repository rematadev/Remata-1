# Feature: login con nombre de usuario y contraseña + validación por SMS
Branch `feat/login-usuario-password` from `feat/ordenes-entrega-yango` (ef618df). Replaces phone+OTP login with username+password; the phone is verified by SMS at signup and used for password recovery.
High risk (auth, item 2): every unit gets verify + native review.

## Specs
- S1 Request: "Quiero que el login sea con nombre de usuario y contraseña y tengan que validar su cuenta mediante un sms"
- S2 Username: "Uno propio para todos — Cada cuenta, compradora o vendedora, elige un usuario único, por ejemplo \"diego_scz\". La tienda del vendedor sigue teniendo su propio slug."
- S3 Recovery: "Código por SMS — Pone su usuario, le llega un código al celular registrado y elige una contraseña nueva."
- S4 Current login: "Reemplazarlo — Solo usuario y contraseña. Las cuentas que ya existen eligen usuario y contraseña la próxima vez que entren con su código."

## Tasks
- [x] T1 S2 — DB: `usuarios.nombre_usuario` (format, case-insensitive unique), availability RPC, server-only phone lookup (service_role), profile functions accept username; pgTAP — worker — commit: 52090f5 (native review approved review-fe1bf8095b66a231)
- [x] T2 S1,S2 — Signup: /auth/registro (usuario, celular, contraseña) → SMS code → completar perfil; local config SMS confirmations; tests — worker — commit: eb51ebd (native review approved review-0157d3c1c605d092)
- [x] T3 S1,S2 — Login: /auth with usuario + contraseña (server-side phone lookup with service-role client, generic errors, unconfirmed phone → re-send code); tests — worker — commit: 716e96e (native review approved review-7076819d760e6a9c)
- [x] T4 S3 — Recovery: /auth/recuperar (usuario → SMS code → nueva contraseña), generic responses; tests — worker — commit: a8e3122 (native review approved review-275056ab00fd8635)
- [x] T5 S4 — Existing accounts: "entrar con código" path, forced /auth/crear-acceso when no username/password, middleware gate; tests — worker — commit: d50bb5e (native review approved review-a7578c3a693f6846)
- [x] T6 S1-S4 — Docs (CLAUDE.md env SUPABASE_SERVICE_ROLE_KEY usage, BACKLOG), local browser check — inline — commit: e7ba1c7 (browser check pending with the user)

## Log
- L1 User: "Perfecto, ahora quiero hacer cambios en el login. Quiero que el login sea con nombre de usuario y contraseña y tengan que validar su cuenta mediante un sms"
- L2 Answers: username "Uno propio para todos"; recovery "Código por SMS"; current login "Reemplazarlo".
- L3 Design (agent): Supabase Auth phone+password (`signUp({ phone, password })` with SMS confirmations) — username is stored in `usuarios.nombre_usuario` and in signup user_metadata until the profile exists. Login resolves username→phone only on the server with the service-role key, then `signInWithPassword({ phone, password })`. Same message for unknown user and wrong password: "Usuario o contraseña incorrectos." Username: 3-20 chars, `^[a-z0-9_]+$`, stored lowercase, unique. Password: min 8 chars. Recovery and the legacy path never reveal whether a username exists.
- L4 T1 review advisories folded into T2: make nombre_usuario immutable once set (trigger; direct own-row UPDATE/upsert must not change or clear it), revoke complete_vendedor_onboarding from public/anon and pin search_path; username-conflict vs slug-conflict should be distinguishable by the app.
- L5 T2 done: 253 pgTAP, 177 vitest. Local auth: SMS confirmations on, min password 8 (config, needs restart), extra test number 59172222299. Advisories: availability check can apply a stale response (fold into T3); password limit counted in chars not bcrypt bytes (72); no pgTAP for the username-conflict message the app maps; untested error paths in get-nombre-usuario-registro/check-nombre-usuario.
- L6 T3 done: 205 vitest, typecheck clean after clearing stale .next/types. Dev server restarted with SUPABASE_SERVICE_ROLE_KEY inline (job-9); Supabase restarted for min password 8. The env example file is a blocked path, so document the var in CLAUDE.md (T6). Advisories: rate-limited resend still says a code was sent; profile-lookup error after sign-in shows an error although the session exists; login form submit wiring untested.
- L7 T4 done: 237 vitest; REST live check of recovery passed. Review advisory R3-002 (security): /auth/nueva-contrasena only checks that a session exists, so any signed-in user can change the password without a fresh code. Decision: fold into T5 — require the session JWT amr to contain an otp method with timestamp within the last 10 minutes (signed claim, cannot be forged client-side). Other advisories: weak_password always mapped to min-length message; resend reports success when rate-limited; form navigation untested. Local test data: +59173333333 / recupero_t4.
- L8 T5 done: 295 vitest; live: legacy session on /perfil → /auth/crear-acceso; password-only session cannot open /auth/nueva-contrasena; local Supabase emits amr method 'otp'. Advisories in BACKLOG (stranded username without password, masked OTP send errors). Local test data: +59172222222 legacy user (password legado-t5-clave, no username), +59173333333 recupero_t4, +59171111111 / +59172222299 confirmed without profile.
