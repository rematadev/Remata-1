# Remata · sistema visual observado

Sincronización de fuentes existentes; **no es un sistema inicial propuesto**. Solo documentación y muestrario: no modifica la aplicación. La paleta vigente es ámbar/crema, no la antigua paleta naranja de `CLAUDE.md`.

Fuentes leídas: `apps/web/app/globals.css` (tokens, fuentes, estilos base y componentes), `apps/web/app/layout.tsx` (idioma es-BO), `apps/web/components/subastas/subasta-card.tsx` (composición de tarjeta). Fuente de todas las propiedades de las tablas de tokens: `apps/web/app/globals.css`, bloque `@theme`.

## Colores · 10 tokens

| Token | Valor exacto | Uso observado / fuente |
| --- | --- | --- |
| `--color-remata-orange` | `#D4680A` | Acción primaria, acentos y precios; `apps/web/app/globals.css` |
| `--color-remata-ink` | `#1A1209` | Texto y contorno secundario; `apps/web/app/globals.css` |
| `--color-remata-canvas` | `#FDF7EE` | Fondo cálido; `apps/web/app/globals.css` |
| `--color-remata-stone` | `#6B5B44` | Texto secundario; `apps/web/app/globals.css` |
| `--color-remata-white` | `#FFFFFF` | Superficie y texto inverso; `apps/web/app/globals.css` |
| `--color-remata-sand` | `#F5E5C8` | Etiquetas, avatar y fondo de imagen; `apps/web/app/globals.css` |
| `--color-remata-peach` | `#FBEEDC` | Token de superficie disponible; `apps/web/app/globals.css` |
| `--color-remata-amber-dark` | `#7A3500` | Hover primario y texto de avatar; `apps/web/app/globals.css` |
| `--color-remata-red-live` | `#C13A1A` | Estado en vivo; `apps/web/app/globals.css` |
| `--color-remata-amber-soft` | `#FEF9F2` | Token de superficie disponible; `apps/web/app/globals.css` |

## Tipografía · 2 tokens

| Token | Valor exacto | Uso / fuente |
| --- | --- | --- |
| `--font-display` | `'Playfair Display', Georgia, serif` | Títulos h1–h4, precios, estadísticas y avatar; `apps/web/app/globals.css` |
| `--font-body` | `'DM Sans', system-ui, -apple-system, sans-serif` | Cuerpo, botones, formularios y etiquetas; `apps/web/app/globals.css` |

La app importa Playfair Display 700/900 (normal e italic) y DM Sans 300/400/500/600/700 desde Google Fonts en `apps/web/app/globals.css`. **El tablero no descarga fuentes**: simula display con `Georgia, serif` y cuerpo con `system-ui, -apple-system, sans-serif`. No confundir sus métricas con las fuentes reales.

Estilos base observados en `apps/web/app/globals.css`:

| Rol | Peso | Interletrado | Interlínea |
| --- | --- | --- | --- |
| h1 | `900` | `-0.025em` | `1.08` |
| h2 | `700` | `-0.02em` | `1.15` |
| h3 | `700` | `-0.015em` | `1.2` |
| h4 | `700` | `-0.01em` | Heredada |
| Cuerpo | `400` | Sin ajuste base | `1.6` |

No hay tokens propios de tamaños de texto. Tamaños explícitos observados en `apps/web/app/globals.css`: botón `0.9rem`, campo y feedback `0.875rem`, eyebrow y section-tag `0.72rem`, badge-live `0.68rem`. Los tamaños grandes del tablero son composición de muestra, no una escala nueva de tokens.

## Espaciado · 0 tokens propios

No hay `--spacing-*` en el `@theme` del proyecto. No se infiere una escala de Tailwind sin leer su fuente. Valores literales observados en `apps/web/app/globals.css`: container-shell tiene ancho máximo `72rem` y padding horizontal `1rem`, `1.5rem` desde `640px`, `2rem` desde `1024px`; botones tienen padding `0.75rem 1.5rem` y altura mínima `3rem`; field-shell `0.875rem 1rem`; surface-card `1.25rem`; eyebrow tiene gap `0.5rem`. El muestrario representa `0.5rem`, `0.75rem`, `1rem`, `1.25rem`, `1.5rem`, `2rem`: valores existentes, no tokens nuevos.

## Radios · 1 token

| Token | Valor exacto | Uso / fuente |
| --- | --- | --- |
| `--radius-4xl` | `2rem` | Radio ampliado; glass-panel también usa `2rem` literal; `apps/web/app/globals.css` |

Otros radios literales en `apps/web/app/globals.css`: auction-card y surface-card `1.25rem`; feedback `1.35rem`; field-shell `1.5rem`; auth-surface `1.6rem`; botones, eyebrow, badge y avatar `9999px`. No son tokens nombrados.

## Sombras · 3 tokens

| Token | Valor exacto | Uso / fuente |
| --- | --- | --- |
| `--shadow-soft` | `0 18px 60px rgba(26, 18, 9, 0.08)` | Glass-panel; `apps/web/app/globals.css` |
| `--shadow-card` | `0 8px 32px rgba(26, 18, 9, 0.09)` | Elevación disponible; `apps/web/app/globals.css` |
| `--shadow-amber` | `0 4px 20px rgba(212, 104, 10, 0.28)` | Botón primario; `apps/web/app/globals.css` |

## Movimiento · 2 tokens

| Token | Valor exacto | Uso / fuente |
| --- | --- | --- |
| `--ease-fluid` | `cubic-bezier(0.3, 0, 0, 1)` | Hover de tarjeta y fade-up; `apps/web/app/globals.css` |
| `--ease-snappy` | `cubic-bezier(0.2, 0, 0, 1)` | Disponible; `apps/web/app/globals.css` |

`apps/web/app/globals.css` declara floatCard, fadeUp y pulseDot. El tablero es estático, sin animaciones ni movimientos de hover. No se afirma que producción ya respete reduced-motion.

## Componentes observados y límites

Fuente de reglas CSS: `apps/web/app/globals.css`.

- **button-primary:** píldora ámbar, texto blanco, shadow-amber, mínimo 3rem, hover amber-dark. **Atención:** blanco sobre orange no alcanza AA para texto normal; no copiar esa combinación en las alternativas.
- **button-secondary:** píldora transparente con contorno ink de 1.5px y texto ink. Hover original usa orange; para las alternativas conservar ink o amber-dark en textos pequeños.
- **field-shell:** fondo blanco, radio 1.5rem, borde ink al 10%, texto ink; placeholder stone al 60%, focus ámbar translúcido. El borde/placeholder original no garantiza contraste suficiente. En el tablero el borde es stone y hay label persistente, ayuda y outline ink; adaptación de accesibilidad, no cambio en producción.
- **auction-card / surface-card:** blanco, radio 1.25rem y borde stone al 10%. La tarjeta real (`apps/web/components/subastas/subasta-card.tsx`) contiene imagen 4:3, timer, pujas, título, condición, precio y vendedor; el tablero usa ilustración SVG local y datos ficticios rotulados. No es una subasta real ni un timer funcional.
- **badge-live:** fondo red-live, texto blanco, píldora y punto blanco; añadir siempre el texto de estado. El punto del tablero no parpadea.
- **eyebrow / section-tag:** cuerpo 0.72rem, peso 500, tracking 0.14em, mayúsculas. Color orange original sobre sand insuficiente para texto pequeño; tablero usa amber-dark.
- **avatar-amber:** sand, texto amber-dark, display 700 y radio píldora.
- **feedback-success / error / warning:** radio 1.35rem, padding 1rem y texto 0.875rem. Colores literales (no tokens): success borde `rgb(167, 243, 208)`, fondo `rgba(236, 253, 245, 0.95)`, texto `rgb(6, 78, 59)`; error borde `rgb(254, 202, 202)`, fondo `rgba(254, 242, 242, 0.95)`, texto `rgb(153, 27, 27)`; warning borde `rgb(253, 230, 138)`, fondo `rgba(255, 251, 235, 0.95)`, texto `rgb(120, 53, 15)`. El tablero prioriza componentes de subasta y no añade una paleta de feedback nueva.

## Combinaciones accesibles para las próximas alternativas

Ratios WCAG de colores opacos sRGB, calculados desde los tokens existentes; no equivalen a una auditoría integral. Texto normal requiere 4.5:1; texto grande y límites necesarios de controles 3:1. No utilizar solo color para comunicar estados.

| Texto / fondo | Ratio aproximado | Uso seguro |
| --- | --- | --- |
| ink / canvas | 17.38:1 | Cuerpo, títulos y foco |
| stone / canvas | 6.15:1 | Metadatos y ayuda |
| amber-dark / white | 8.99:1 | Texto de acción en superficie clara |
| white / amber-dark | 8.99:1 | CTA de texto normal |
| ink / orange | 5.10:1 | CTA ámbar con texto oscuro |
| white / red-live | 5.40:1 | Badge con etiqueta explícita |
| amber-dark / sand | 7.24:1 | Eyebrow y avatar |
| white / orange | 3.63:1 | **No** para texto normal; solo texto grande o decoración |

Ratios comprobados con la fórmula de luminancia relativa sRGB, redondeados a dos decimales. Para CTA ámbar usar ink; para CTA inverso usar white sobre amber-dark. Foco ink con separación visible en superficies claras. Campos con borde stone sobre white. Son combinaciones de tokens existentes, no nuevos tokens ni correcciones aplicadas a la app.

## Inventario y self-check del tablero

Total: **18 propiedades @theme**: 10 colores, 2 familias, 0 espaciados, 1 radio, 3 sombras, 2 easings. No se cuentan los valores literales de componentes como tokens.

`design/system.html` contiene las 18 declaraciones exactas para comparación con la fuente. Los únicos colores opacos de su interfaz pertenecen a los 10 tokens; sombras y bordes translúcidos proceden del CSS observado. Familias renderizadas: Georgia/serif y system-ui/-apple-system/sans-serif, sustitución offline declarada de las dos familias originales. No hay fuentes, imágenes, CSS ni scripts externos. Ancho de referencia 1440px, reflujo para pantallas estrechas; controles de muestra explícitamente estáticos, foco visible, labels persistentes y ninguna animación. No se han creado alternativas ni se ha abierto el canvas.

## Paletas experimentales: solo subastas-color

**Propuestas autorizadas, no sincronización ni tokens de producción.** Alcance exclusivo: `design/subastas-color/`. La sección canónica anterior permanece intacta; todas sus reglas no sustituidas aquí siguen vigentes. No implica una recomendación de conversión ni modifica `design/system.html` o la app.

Los tres tableros conservan composición, contenido de subasta, ilustraciones (misma geometría), controles, posiciones y demostración de Puja directa. Las alternativas 1 y 2 comparten superficies neutras y los mismos roles de acento para comparar azul y ámbar sin el baño crema/naranja anterior. La alternativa 3 invierte únicamente cabeceras y resumen de puja; el CTA sigue en su lugar. Tipografía offline y medidas originales sin cambios.

| Token experimental | Valor exacto | Uso propuesto, solo este estudio |
| --- | --- | --- |
| `--color-study-canvas` | `#F4F6F7` | Fondo neutro frío; resumen claro y tapizado ilustrado |
| `--color-study-ink` | `#202B33` | Grafito: texto principal, foco claro y detalles ilustrados |
| `--color-study-muted` | `#53636E` | Metadatos y trazos ilustrados |
| `--color-study-line` | `#DCE3E7` | Separadores decorativos, avatar, fondos de ilustración; texto secundario inverso en opción 3 |
| `--color-study-soft` | `#E9EEF1` | Aviso de muestra y detalles ilustrados |
| `--color-study-petrol` | `#154B70` | Acción azul; cabeceras y resumen inversos en opción 3 |
| `--color-study-petrol-hover` | `#103B59` | Hover de acción azul |
| `--color-study-copper-hover` | `#5C2800` | Hover de acción ámbar |
| `--color-study-accent` | `var(--color-study-petrol)` | Opción 1: CTA, enlaces, marca e ilustración |
| `--color-study-accent` | `var(--color-remata-amber-dark)` | Opciones 2 y 3: mismos roles, cobre oscuro existente |
| `--color-study-accent-hover` | `var(--color-study-petrol-hover)` | Opción 1: hover |
| `--color-study-accent-hover` | `var(--color-study-copper-hover)` | Opciones 2 y 3: hover |

Se reutilizan `--color-remata-white: #FFFFFF`, `--color-remata-amber-dark: #7A3500` y `--color-remata-red-live: #C13A1A`, sin redefinir sus valores. Rojo reservado exclusivamente al badge explícito «Cierra pronto»; tiempos de muestra en grafito. La cámara no adquiere estado urgente. No se añaden sombras ni colores translúcidos de interfaz; las opacidades decorativas SVG originales permanecen.

CTA siempre blanco sobre acento oscuro, también en hover. Secundario blanco con texto/borde de acento. Opción 3: cabeceras blancas sobre petróleo, ciudad y metadatos del resumen en line; precio y valores en blanco. CTA cobre en resumen petróleo con delineación blanca de 2px y separación de 2px (no se depende del contraste cobre/petróleo); foco blanco de 3px, separado 4px. Feedback claro con texto grafito y borde muted. Resto de focos grafito. Separadores line son decorativos, no límites únicos de controles.


## Paletas experimentales: solo subastas-sin-naranja

**Hipótesis autorizadas para comparar, no evidencia de ventas ni tokens de producción.** Alcance exclusivo: `design/subastas-sin-naranja/`. No sustituye secciones anteriores, direcciones históricas ni el muestrario canónico. Base: `design/subastas-color/01-azul-petroleo.html`; misma geometría Puja directa, catálogo, detalle, ilustraciones, cifras tabulares, fuentes offline y JS de demostración. Solo cambia la paleta y el rótulo del estudio.

Los siguientes tokens son propuestas aisladas de este slug, no nuevas reglas de la app. Se declaran solo los utilizados en cada tablero; no se arrastran declaraciones cálidas sin uso. Las opciones 1 y 2 conservan cabeceras claras con marca petróleo; la 3 invierte cabeceras y resumen. El color crítico se usa **solo** en los dos badges textuales «Cierra pronto» del mismo lote ficticio de 00:48; no indica un evento real ni colorea el precio o el contador.

| Token propuesto | Valor exacto | Rol / tablero |
| --- | --- | --- |
| `--color-study-canvas` | `#F4F6F7` | Fondo y resumen claros, opciones 1 y 3; tapizado SVG |
| `--color-study-canvas` | `#F3F7F5` | Fondo y resumen claros con tinte verde frío, opción 2; tapizado SVG |
| `--color-study-ink` | `#202B33` | Texto principal, foco en superficies claras y detalles SVG; todos |
| `--color-study-muted` | `#53636E` | Metadatos, ayuda, separadores destacados y trazos SVG; todos |
| `--color-study-line` | `#DCE3E7` | Separadores decorativos, fondos SVG y avatar; texto secundario inverso en opción 3 |
| `--color-study-soft` | `#E9EEF1` | Aviso de muestra y detalles SVG, opciones 1 y 3 |
| `--color-study-soft` | `#E8F0ED` | Aviso y detalles SVG fríos verdosos, opción 2 |
| `--color-study-petrol` | `#154B70` | Marca, todos; cabeceras y resumen inversos, opción 3 |
| `--color-study-accent` | `var(--color-study-petrol)` | CTA, enlaces, eyebrow, avatar y detalles SVG, opción 1 |
| `--color-study-accent` | `#0D5B4F` | Mismos roles en esmeralda profundo, opción 2 |
| `--color-study-accent` | `#533680` | Mismos roles en violeta, opción 3 |
| `--color-study-accent-hover` | `#103B59` | Hover del CTA y enlace secundario, opción 1 |
| `--color-study-accent-hover` | `#09463D` | Hover del CTA y enlace secundario, opción 2 |
| `--color-study-accent-hover` | `#402762` | Hover del CTA y enlace secundario, opción 3 |
| `--color-study-critical` | `#A31D48` | Frambuesa/burdeos: únicamente fondo del badge textual «Cierra pronto», todos |

Se reutiliza `--color-remata-white: #FFFFFF` como superficie y texto inverso. Se conservan `--font-display: Georgia,serif` y `--font-body: system-ui,-apple-system,sans-serif`, sustituciones offline ya documentadas. No se agregan sombras, fuentes remotas ni animación; las opacidades SVG decorativas permanecen. No hay naranja, ámbar, cobre ni rojo cálido en los colores declarados, incluso sin uso.

Roles seguros: CTA blanco sobre acento (9.24:1 / 8.00:1 / 9.51:1); hover blanco (11.72:1 / 10.74:1 / 12.47:1). Badges blancos sobre crítico: 7.43:1. Texto secundario inverso line sobre petróleo: 7.12:1. Metadatos muted sobre soft: 5.32:1 neutro / 5.36:1 verde. Feedback ink sobre line: 11.13:1. Cálculo sRGB WCAG, no auditoría visual ni prueba de conversión.

Los enlaces secundarios son blancos con texto y borde de acento; en hover se invierten a blanco sobre acento-hover. Foco grafito de 3px separado 4px sobre superficies claras. En opción 3, CTA violeta dentro de resumen petróleo lleva outline blanco de 2px separado 2px para no depender del contraste violeta/petróleo; foco blanco de 3px separado 4px sobre petróleo (9.24:1). Feedback claro con texto ink y borde muted. Los bordes line son decorativos, nunca la única señal de un control.


## Paletas experimentales: solo subasta-web

**Opt-in canónico para este estudio, no tokens de producción.** Alcance exclusivo: `design/subasta-web/`. No sustituye ninguna sección anterior, ni modifica `design/system.html`. Dos páginas de producto de escritorio (1440 × 1100), no teléfonos enmarcados. La única variable visual independiente es `--web-panel`; también cambia el título del documento para identificar cada alternativa. Misma geometría, texto, ilustraciones, CTA, comportamiento y tiempo fijo en ambas.

| Token de alcance local | Valor exacto | Reutilización / rol |
| --- | --- | --- |
| `--web-canvas` | `#F4F6F7` | Neutro de estudios anteriores: fondo y tapizado |
| `--web-ink` | `#202B33` | Grafito existente: cuerpo, CTA y foco exterior; patas SVG |
| `--web-muted` | `#53636E` | Metadatos y trazos SVG existentes |
| `--web-line` | `#DCE3E7` | Separadores decorativos, avatar y suelo SVG existentes |
| `--web-soft` | `#E9EEF1` | Superficie fría existente para ilustraciones |
| `--web-petrol` | `#154B70` | Petróleo existente: marca, avatar y cojín SVG; idéntico en ambas |
| `--web-critical` | `#A31D48` | Frambuesa existente: solo aviso textual «Cierra pronto» fuera del panel |
| `--web-panel` | `#761B36` | Nuevo borgoña, solo fondo del panel en 01 |
| `--web-panel` | `#154B70` | Petróleo existente, solo fondo del panel en 02 |
| `--color-remata-white` | `#FFFFFF` | Token existente: cabecera, texto inverso, CTA y foco interior |
| `--font-display` | `Georgia,serif` | Sustitución offline existente, solo marca |
| `--font-body` | `system-ui,-apple-system,sans-serif` | Sustitución offline existente: todo el resto de la interfaz |

No hay naranja, ámbar, cobre, fuentes remotas, activos externos, sombras ni animación. Las transparencias SVG (.12, .2, .28, .45) solo decoran la ilustración y nunca alojan texto. Radios locales: 20px panel/galería, 12px detalles/feedback, píldoras 9999px y avatar circular; composición espaciada con 32px de separación, panel 30px y cuerpo 16px/1.6. Son valores de esta propuesta, no una escala de producción.

Texto blanco opaco en el panel; blanco también para separadores y contorno de feedback. CTA siempre blanco con texto grafito, sin cambiar su fondo en hover (subrayado). Foco de 3px separado 5px: grafito en claro, blanco dentro del panel. Cifras tabulares. Sin badges anidados ni urgencia cromática en el contador. En móvil se conserva el orden DOM: título, galería, puja, descripción y vendedora; se omiten únicamente dos recortes ilustrados redundantes, nunca el contenido de decisión. Controles con mínimo 44px, CTA de 56px con altura flexible y texto envolvente. No se bloquea el zoom.

El botón revela un estado local accesible e idempotente: no cambia precio, número de pujas ni tiempo; no usa almacenamiento ni red. Navegación únicamente a secciones reales de esta misma página. Se identifica explícitamente la muestra y la naturaleza ficticia del producto/perfil. Evaluación visual de escritorio/móvil a cargo del canvas, no una auditoría integral ni evidencia de conversión.

## Opt-in de lectura: solo subasta-web-alto-contraste

**Propuesta aislada, no tokens de producción ni sustitución de lo anterior.** Alcance exclusivo: `design/subasta-web-alto-contraste/01-blanco-y-tinta.html` («Blanco y tinta»). No cambia la app, tableros anteriores ni `design/system.html`. Aplica la guía UI/UX Pro Max de contraste, lectura y tamaño táctil, junto con composición y adaptación de gentle-ui-design.

| Token local | Valor exacto | Rol exclusivo de esta propuesta |
| --- | --- | --- |
| `--contrast-white` | `#FFFFFF` | Fondo general de lectura y texto del único botón |
| `--contrast-panel` | `#E1EBF5` | Fondo azul hielo exclusivo del recuadro de puja |
| `--contrast-ink` | `#0F172A` | Títulos, cuerpo, precio, navegación, avatar, feedback y foco |
| `--contrast-secondary` | `#334155` | Solo texto realmente secundario, metadatos, captions y ayuda; borde del panel y avatar; trazos SVG |
| `--contrast-action` | `#761B36` | Borgoña del estudio anterior: único CTA y aviso textual «Cierra pronto» con tiempo de muestra |
| `--art-canvas` | `#F4F6F7` | Solo ilustración SVG heredada, nunca fondo de texto |
| `--art-line` | `#DCE3E7` | Ilustración y separadores decorativos; no límite único de controles |
| `--art-soft` | `#E9EEF1` | Solo fondo de ilustración, sin texto superpuesto |
| `--art-petrol` | `#154B70` | Solo cojín, maceta y libro SVG heredados |
| `--font-display` | `Georgia,serif` | Marca offline, reutilizada |
| `--font-body` | `system-ui,-apple-system,sans-serif` | Toda la interfaz offline, reutilizada |

Contrastes opacos sRGB calculados: ink/blanco **17.85:1**, secondary/blanco **10.35:1** y blanco/borgoña **10.60:1**. Sobre el fondo azul hielo: ink **14.79:1**, secondary **8.58:1** y borgoña **8.79:1**. Hover y active conservan colores y añaden subrayado. Ningún texto usa opacidad ni se superpone a la ilustración. Objetivo local de texto >=7:1; no es una declaración de auditoría integral. Foco de 3px ink separado 5px sobre blanco o azul hielo. El borde secondary y la superficie azul hielo delimitan el recuadro; el CTA conserva su fondo borgoña y texto blanco.

Escala local: raíz `100%`, mínimo visible `1rem` (16px con raíz estándar), cuerpo `1.125rem` (18px) y 1.6 de interlínea, títulos de sección `1.5rem`, título de panel `1.25rem`, h1 fluido de `2rem` a `2.75rem`, precio de `2.5rem` a `3.5rem`, tiempo `2rem`. Pesos 400/650/700/750 y marca 900; sin etiquetas pequeñas ni mayúsculas forzadas. Lectura larga limitada a 50–60ch y nota final 75ch. No se reduce texto en móvil. Cifras tabulares; botones de altura flexible >=56px, enlaces >=44px. Espaciado local 8/12/16/20/24/28/32/40/48px; panel 28px, 24px y 20px en anchos menores, radio 16px; galería 12px, CTA 8px.

Orden DOM: título, puja, galería, descripción, vendedora. En escritorio el panel ocupa la columna derecha y la ilustración la izquierda bajo el título; la única acción del contenido conserva su posición relativa de teclado. Desde 760px todo fluye en ese mismo orden, priorizando precio, cierre y siguiente puja antes de la imagen. Sin ordenación CSS de controles, alturas fijas de texto, recortes, overflow oculto, fuentes externas ni animación. El enlace de salto está visible y el main es destino enfocable. Se omiten dos recortes SVG redundantes, conservando la marca posterior descrita en texto. La geometría de la ilustración principal no cambia.

Demo local idempotente en una región status preexistente: informa Bs 500 sin cambiar Bs 480, 8 pujas o 00:48, ni enviar o persistir datos. Toda navegación es a IDs existentes. Comprobación estática y de lógica local; la inspección visual a 1440px, móvil y 320px equivalentes queda a cargo del padre/canvas. No implica evidencia de conversión.
