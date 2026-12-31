# Cinco arreglos de cierre

Rama `fix/cierre-cinco` en `.worktrees/lives-tags`, desde `dac2e04` (publicado) más un commit de notas.
No publicar: mostrárselo al usuario y pedir permiso antes de tocar la base real o `main`.

## Specs

Lo anotado en `BACKLOG.md`, textual, y la regla que lo cierra. Las reglas marcadas (P) son propuestas del asistente, a informar al mostrarlo.

- S1. «La base revisa estado, pujas, ganador y precio inicial, pero no la duración, la moneda ni `precio_reserva`; un producto nuevo puede entrar con cualquier estado.» Para altas directas de clientes (`anon`, `authenticated`):
  - S1a. La subasta dura exactamente una de las siete opciones del formulario: 1h, 3h, 6h, 12h, 1d, 3d, 7d. (P)
  - S1b. Una `activa` empieza ahora, con 5 minutos de tolerancia para cada lado. Una `programada` sigue permitida, pero no puede empezar en el pasado. (P)
  - S1c. La moneda es `BOB` en la subasta y en el producto; `precio_reserva` va vacío.
  - S1d. Un producto nuevo entra solo como `borrador` o `en_subasta`. Un cliente tampoco puede cambiar la moneda a otra.
  - S1e. Siguen funcionando igual: `publicar_subasta`, `publicar_borrador`, reiniciar tras una pausa, `republicar_devuelto` y la carga de los lives. Una fila vieja con otra moneda se puede seguir actualizando y cerrando (nada de `CHECK` en la tabla).
- S2. «El reenvío de código dice "te enviamos un código" aunque se haya llegado al límite.»
  - S2a. Al ingresar con contraseña correcta y celular sin confirmar, si se llegó al límite no se dice que se envió un código: se dice que pidió muchos seguidos y que espere. No se afirma que haya un código anterior.
  - S2b. En el paso del código por SMS del ingreso, llegar al límite se dice con claridad, no como falla general.
  - S2c. Recuperar contraseña y `/auth/celular` siguen dando el mismo mensaje exista o no la cuenta y se haya llegado o no al límite. Se agrega para todos la misma frase fija: si no llega, esperar unos minutos antes de pedir otro. (P)
- S3. «Una subasta que falla al cerrarse se reintenta cada minuto, sin marca de error ni tope por vuelta.»
  - S3a. Cada falla queda anotada: subasta, código del error, restricción, intentos, última vez y próximo intento. Sin datos personales. Se borra sola cuando la subasta cierra.
  - S3b. Los reintentos se espacian: 1, 5, 15 y 60 minutos, y después cada hora. Nunca se abandona. Abrir la página respeta la misma espera. (P)
  - S3c. Cada vuelta procesa hasta 200 subastas. Las que fallan o están frenadas nunca dejan sin turno a las demás. (P)
  - S3d. Quien administra Remata las ve en `/admin`. Nadie más puede leerlas. Sin fallas no aparece nada que moleste.
- S4. «Un guardado de tags cortado por tiempo podría llegar después de uno más nuevo.»
  - S4a. Un guardado viejo que llega tarde se rechaza y no cambia nada. Queda siempre la última elección de quien vende.
  - S4b. La web ya publicada, que llama sin versión, sigue funcionando.
  - S4c. Con dos equipos a la vez queda el último que guardó. (P)
  - S4d. Si no se sabe si un guardado llegó (se cortó por tiempo), la pantalla conserva la lista elegida y ofrece reintentar. Sacar el primer tag después de un corte también se guarda, aunque lo último confirmado fuera una lista vacía. (P)
- S5. «Faltan pruebas de envío en los formularios de datos y de ingreso»: completar-perfil, completar-datos, crear-acceso, registro, verificar, celular, recuperar, los dos de código, nueva-contrasena, actualizar-contrasena e ingreso. Cada una comprueba qué se manda, qué se ve si la acción falla y que no se envía dos veces.

## Tasks

- [x] T1. S1, controles al crear. Commit propio. Hecho: b00955b.
- [x] T2. S2, mensaje del límite. Commit propio. Hecho: 94f400d.
- [x] T3. S3, cierres con falla. Commit propio. Hecho: b7b110f.
- [x] T4. S4, tags. Después de T3: la base de prueba es una sola. Commit propio. Hecho: 1ab734c.
- [x] T5. S5, pruebas de formularios. Commit propio. Hecho: 954e9a0.
- [x] T6. Controles completos, recorrido en el navegador, verificación independiente y mostrárselo al usuario.

## Log

- L1 (2026-12-31). El usuario: «Que es mejor? hacer push y merge al main o arreglar los 5 puntos y hacer el push.» Se le recomendó arreglar, mostrar y publicar una sola vez. Respondió: «si».
- L2 (2026-12-31). T2: al llegar al límite se sigue pasando a `/auth/verificar`, porque la persona puede tener un código anterior válido; esa pantalla lo dice con claridad (`envio=limite`). La frase fija de S2c va en las pantallas de código; en recuperar no se repite en el aviso de reenvío. 419 pruebas de ingreso bien.
- L3 (2026-12-31). T1: la prueba 09 creaba una subasta de 2 horas empezada una hora antes, que el formulario nunca permitió. Se corrige solo ese dato, sin tocar lo que comprueba.
- L4 (2026-12-31). T1 y T3: base completa, 66 archivos y 2976 pruebas bien; administración, 75 bien. Función de cierre leída contra la anterior: misma lógica de cierre.
- L5 (2026-12-31). T4, diseño: versión por live en una tabla interna; la web empieza en 0, y si la base responde que quedó vieja, reenvía la última lista con la versión actual. El reenvío vive en `tags-guardado.ts`, nunca dentro de la llamada, porque un pedido abandonado por tiempo no puede reenviar una lista vieja.
- L6 (2026-12-31). T4: base completa, 67 archivos y 2998 pruebas bien; lives, 618 bien. La migración va antes que la web: la web nueva con la base vieja no podría guardar tags.
- L7 (2026-12-31). Revisión independiente (`gentle-ai-verify`): nada por encima de gravedad baja. Corregido en `68e1c48`: un tag rechazado después de recargar ya no ofrece un reintento de más, y prueba de doble toque en `/auth/login-sms`. Queda anotado sin arreglar: dos guardados de tags colgados a la vez, con la página recargada, podrían dejar el más viejo.
- L8 (2026-12-31). Corrida completa: base 67 archivos y 2998 pruebas bien; web 203 archivos y 2002 pruebas bien; tipos, lint y build bien. Recorridos `cin`, `sm`, `cis` y `ver` bien; `fos` falló un paso porque la prueba armaba una subasta de una hora y un milisegundo (S1a la rechaza); corregido el dato de prueba, `fos` bien. Falta el permiso del usuario para publicar.
- L9 (2026-12-31). El usuario aprobó («si, publicalo»). Migraciones `20270128100000`, `20270128110000` y `20270128120000` aplicadas en la base real; `main` en `adb1f1a`; Vercel bien; páginas públicas sin errores ni desborde; el cierre automático sigue corriendo cada minuto, sin fallas ni vencidas sin cerrar.
