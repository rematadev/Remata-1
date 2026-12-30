# Login con contraseña, verificación SMS y preferencias por navegador
Rama: `feat/login-sms-equipo` desde `391926e`. Entrega: ask-on-risk, ~1500 líneas estimadas; separar por unidad T1–T5, sin publicar.
Pruebas: Vitest, pgTAP en base descartable, tipos y suite web.

## Specs
S1. «quita la opcion de logearse con el celular» — comprobar acceso habitual sin alternativa de ingreso solo por celular.
S2. «cuando logeas con tu contraseña te llega el codigo de verificacion a tu telefono» — contraseña correcta antes del SMS; sin acceso hasta completar la verificación requerida. Comprobar éxito y rechazo.
S3. «recordar este equipo por 30 dias para evitar que cada login pida el codigo del sms» — comprobar omisión solo del SMS para esa cuenta y navegador, antes del vencimiento y no después.
S4. «Mantener logeado» — comprobar persistencia opcional de la sesión independiente de S3, incluida la renovación de cookies.
S5. «Permitirles crear su acceso una sola vez (recomendado). Verifican el celular y definen usuario y contraseña antes de entrar. No habrá un botón para ingresar solo por SMS.» — comprobar el alta de acceso anterior y la continuidad de registro y recuperación.
S6. «Usar Twilio Verify sin sumar otro abono (recomendado). Se mantiene el costo por verificaciones. Remata debe exigir la validación desde el servidor.» — probar con dobles y entorno aislado, no con SMS reales.
S7. «arreglalos» — corregir los dos problemas informados: alta nueva y anterior con permisos limitados hasta completar las credenciales; renovar sesiones vigentes anteriores de cuentas con usuario sin contraseña guardada sin aprobar nuevos ingresos.

## Tasks
T1 · S1,S5,S7 · worker + parent · bloqueada por R3-001 tras 036f501 (140 líneas, 66+4 pruebas independientes) · Alta restringida, perfil y credenciales, 103+4 pruebas independientes; dos fallos reproducidos por concurrencia · 1715901 + ce38762 (1114 líneas, flujo y pruebas integrados), 05d1fc9 (153 líneas; reserva por cuenta, 35+3 pruebas web y 9 SQL independientes).
T2 · S4 · worker + parent · completada · 41 pruebas independientes y revisión aprobada · corte 22cdec0 (426 líneas).
T3 · S2,S3,S6,S7 · worker + parent · completada · Revisión aprobada, control independiente en base exclusiva (salida 0, log no disponible), Auth local antes/después OK, transición 22/22, pgTAP 2474/2474 · 998f2d3 sobre 8dce82d + 3acb4b2 (405 líneas).
T4 · S2,S3,S4,S6 · worker + parent · en verificación independiente · Contraseña, SMS y preferencias: 96 pruebas focalizadas y tipos OK · commit pendiente.
T5 · S1–S6 · parent · pendiente de revalidación · Integración, recuperación aislada (48 pruebas OK), operación y requisitos de activación · commit pendiente.

## Log
L1. quita la opcion de logearse con el celular, vamos a cambiar que cuando logeas con tu contraseña te llega el codigo de verificacion a tu telefono, hay que tener la opcion de recordar este equipo por 30 dias para evitar que cada login pida el codigo del sms. tambien tener la opcion de Mantener logeado.
L2. 2026-12-28. Formulario login-sms-decisiones: legacy=migrate, cost=existing. Respuestas textuales en S5 y S6.
L3. «continua». Cuota de los seis escritores agotada, sin trabajos activos. Se retoma en la misma rama. Primer control: 29 pruebas web fallidas, pgTAP sin RPC. Tras completar alta, tipos de cookies y pantalla SMS: 87 pruebas web focalizadas pasaron. Falta integración.
L4. Suite web 1695/1695, tipos y lint OK. Navegador en modo simulado: preferencias desmarcadas e independientes y página del OTP. Base aislada: 5/83 fallaron antes de corregir permisos del alta; luego 2474/2474 pgTAP. Prueba real de Auth local con OTP ficticio para cuenta completa: pendiente → aprobación → renovación → equipo reconocido. Revisor independiente: SQL estático solamente; no ejecutó pgTAP.
L5. Revisión de T3 escalada tras una corrección: NO ACTIVAR. TV-001: el permiso remata_alta no sirve para las consultas normales del perfil, falta una ruta restringida de alta verificada. R3-001/R4-001: la instantánea excluye sesiones antiguas de cuentas con usuario sin contraseña guardada. La revisión requiere inspección de mantenimiento, no reintentar ni liberar automáticamente. Web, guía y config locales sin commit. Sin publicación ni cambios remotos.
L6. «arreglalos». Se verificó el selector de mantenimiento; la liberación no se inició (managed_assets_outdated). Decisión posterior: «Dejar el mantenimiento en pausa». No sincronizar ni liberar. Sin nuevos cambios de aplicación. Al retomar se requiere una decisión nueva y volver a comprobar la autoridad.
L7. «Autorizar y continuar con los arreglos». Sincronización realizada por el usuario; liberación de review-5938d5be44031080 confirmada sin aprobar el cambio anterior. Nueva implementación local, sin publicación.
L8. Revisión T3 aprobada y renovación real confirmada; T1 review-38bd999730bad668 requiere recovery scope_changed hacia review-93d5b5734c892f97 por la migración, prueba y tipos de la reserva. No ejecutada. HEAD 05d1fc9. Pasaron tipos, lint, build simulado, 1713 Vitest y 2483 pgTAP. T4 y T5 sin commit; no activar.
L9. «Autorizar la recuperación y continuar». «Motivo: Completar la auditoría de seguridad del login y validar las correcciones realizadas.» Recuperación confirmada por cambio de alcance en review-93d5b5734c892f97. Corrección de hasta 200 líneas: rechazar el perfil ya completado, conservar el texto de alta anterior, comprobar la marca de contraseña y recuperar una reserva con respuesta perdida.
L10. 036f501: 7 fallos reproducidos y 66 controles en verde; 4/4 sondas independientes. Revisión review-93d5b5734c892f97 escalada (native_stop_required): R1-001, R2-001, R3-003 y R4-001 aceptados; R3-001 rechazado porque si falla la marca todavía se informa éxito. No se admiten nuevas correcciones en esta revisión. Preflight de solo lectura unsupported, 0 candidatos. T4 y T5 sin publicar ni revisar nativamente. Tipos, lint y 1725 pruebas web OK.
