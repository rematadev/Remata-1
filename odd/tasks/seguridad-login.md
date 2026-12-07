# Feature: contraseñas fuertes y protección del login
Branch `feat/login-usuario-password` (continues it). Strong password rule enforced by the app and Supabase, temporary lockout after failed logins, and rejection of leaked passwords.
High risk (auth, item 2): verify + native review per unit.

## Specs
- S1 User: "tiene que ser obligatorio que la pass tenga minimo 8 caracteres, una mayuscula y 1 caracter especial. Necesito mucha seguridad en el login"
- S2 Rule: "8+, mayúscula, minúscula, número y símbolo — Es más estricta que lo que pediste, pero la exige también Supabase: nadie la puede saltear llamando directo a la API. Ejemplo válido: Remata#2026."
- S3 Lockout: "Bloqueo por intentos fallidos — Después de 5 intentos fallidos en 15 minutos, ese usuario queda bloqueado 15 minutos, con el mismo mensaje genérico para no revelar si existe. Frena a quien prueba contraseñas."
- S4 Leaked: "Aviso de contraseñas filtradas — Rechaza contraseñas que aparecen en filtraciones conocidas (Have I Been Pwned), sin enviar la contraseña."

## Tasks
- [x] T1 S1,S2 — Password rule in the shared schema (registro, nueva contraseña, crear acceso) + Supabase `password_requirements`; forced change for logins with a non-compliant password — worker — commit: 1fcf5fb, 62b754c (native review approved after 1 correction, review-320c21c6c7be1624)
- [x] T2 S3 — Lockout: service-role-only attempts table + functions, wired into the login action; pgTAP + vitest — worker — commit: 31f7e73 (native review approved review-9b74c16b1b7b2fd1)
- [x] T2b S3 — Lockout hardening from review: atomic reservation of each attempt before sign-in (advisory lock, no parallel bypass), hourly global prune of attempts older than 1 day (pg_cron), local-scope signOut — worker — commit: e560df1 (native review approved review-7db278aaf8abc96f)
- [ ] T2c S3 — Release only this request's reservation (by id) on phone_not_confirmed and on temporary failures (phone lookup error, GoTrue 5xx); log signOut error codes — worker — commit: _
- [ ] T3 S4 — Leaked password check (HIBP range API, k-anonymity) on every password set; tests — worker — commit: _

## Log
- L1 User: "tiene que ser obligatorio que la pass tenga minimo 8 caracteres, una mayuscula y 1 caracter especial. Necesito mucha seguridad en el login"
- L2 Answers: rule "8+, mayúscula, minúscula, número y símbolo"; extras "Bloqueo por intentos fallidos" + "Aviso de contraseñas filtradas" (not SMS 2FA).
- L3 Design (agent): Supabase local config `password_requirements = "lower_upper_letters_digits_symbols"`, `minimum_password_length = 8`. Forced change: at successful login, if the plaintext password fails the rule, set `usuarios.debe_cambiar_contrasena = true` (service role) and redirect to /auth/actualizar-contrasena; the middleware gate (already reads usuarios) sends flagged users there; that page accepts a session whose amr has a recent 'password' or 'otp' method (≤10 min), asks only for the new password, clears the flag. Lockout keyed by normalized username (also for unknown usernames, so existence is not revealed); 5 failures within 15 min → blocked 15 min; success clears; message "Demasiados intentos. Esperá 15 minutos e intentá de nuevo."; known trade-off: someone can lock a victim's username for 15 min. Leaked check: SHA-1, send only the 5-char prefix to https://api.pwnedpasswords.com/range/<prefix> with `Add-Padding: true`, compare suffix locally; on network error/timeout (3 s) allow and log (fail-open); message "Esa contraseña apareció en filtraciones de datos. Elegí otra."
- L4 T1 done: 521 vitest, 394 pgTAP. Symbol rule narrowed to Supabase's ASCII set (space/¿/€ no longer count). Review CRITICAL R1-password-change-bypass fixed: marcar_contrasena_actualizada(p_usuario_id) is service_role only, called by the server after a successful update. Fold into T2: stale session on /auth/actualizar-contrasena must sign out before sending to /auth (avoid redirect loop); a compliant password login clears the flag. Supabase hosted: set password requirements in the dashboard.
- L5 T2 done: 534 vitest, 429 pgTAP. Review advisories → T2b: check-then-act race lets parallel requests exceed 5 attempts; attempts table grows unbounded under username spraying (cleanup only per username); signOut() defaults to global scope (revokes all devices).
- L6 T2b done: 543 vitest, 458 pgTAP; two-session psql proof of the advisory lock. Parent change: phone_not_confirmed clears attempts. Review advisories → T2c: clear-all on phone_not_confirmed also wipes concurrent failures (release only own reservation by id instead); temporary failures now count (release by id). Hosted: pg_cron required by 20261206170000 (if the extension statement fails, the migration rolls back and lockout fails open).
