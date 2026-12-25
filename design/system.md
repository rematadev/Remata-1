# Remata · sistema visual «Blanco y tinta»

Referencia vigente, sincronizada con la fuente de la app; no es un sistema inicial propuesto. El fondo es blanco, el texto es tinta y la acción principal es borgoña. Los nombres antiguos no describen el color que representan hoy.

Fuente de verdad: `apps/web/app/globals.css` (`@theme`, base y componentes). `apps/web/app/layout.tsx` establece `es-BO`. Las reglas de componentes que vienen de otros archivos indican su fuente junto a la regla.

## Colores · 18 tokens

### Roles vigentes · 12

| Token | Valor exacto | Uso observado / fuente |
| --- | --- | --- |
| `--color-remata-ink` | `#0F172A` | Texto principal y foco; fondo del escenario de lives. `apps/web/app/globals.css` |
| `--color-remata-secondary` | `#334155` | Texto secundario y metadatos; valor del contorno de controles. `apps/web/app/globals.css` |
| `--color-remata-canvas` | `#FFFFFF` | Fondo general blanco. `apps/web/app/globals.css` |
| `--color-remata-white` | `#FFFFFF` | Superficies blancas y texto inverso. `apps/web/app/globals.css` |
| `--color-remata-accent` | `#761B36` | Borgoña: acción primaria, etiquetas y precios destacados. `apps/web/app/globals.css` |
| `--color-remata-accent-hover` | `#59142A` | Borgoña oscuro: hover de la acción primaria. `apps/web/app/globals.css` |
| `--color-remata-surface-ice` | `#E1EBF5` | Azul hielo: selección de texto, recuadro de precio de subasta y avisos en lives. `apps/web/app/globals.css` |
| `--color-remata-surface-muted` | `#F4F6F7` | Fondo neutro: hover secundario y campos de solo lectura en el estudio. `apps/web/app/globals.css` |
| `--color-remata-surface-soft` | `#E9EEF1` | Fondo neutro: etiquetas, avatares, miniaturas y botones deshabilitados. `apps/web/app/globals.css` |
| `--color-remata-line` | `#DCE3E7` | Solo separadores y contornos decorativos; no usar como único borde de un control. `apps/web/app/globals.css` |
| `--color-remata-control-outline` | `var(--color-remata-secondary)` | Contorno semántico de campos y borde hover de tarjetas; resuelve a `--color-remata-secondary`. No es un alias legado. `apps/web/app/globals.css` |
| `--color-remata-red-live` | `#A31D48` | Frambuesa: distintivo textual en vivo; también errores y avisos urgentes en lives. `apps/web/app/globals.css` |

### Alias legados · 6

Solo por compatibilidad. En trabajo nuevo, usar el token de destino de la tabla, no el alias.

| Token | Valor exacto | Uso observado / fuente |
| --- | --- | --- |
| `--color-remata-orange` | `var(--color-remata-accent)` | Alias legado de `--color-remata-accent`. `apps/web/app/globals.css` |
| `--color-remata-stone` | `var(--color-remata-secondary)` | Alias legado de `--color-remata-secondary`. `apps/web/app/globals.css` |
| `--color-remata-sand` | `var(--color-remata-surface-soft)` | Alias legado de `--color-remata-surface-soft`. `apps/web/app/globals.css` |
| `--color-remata-peach` | `var(--color-remata-surface-ice)` | Alias legado de `--color-remata-surface-ice`. `apps/web/app/globals.css` |
| `--color-remata-amber-dark` | `var(--color-remata-accent-hover)` | Alias legado de `--color-remata-accent-hover`. `apps/web/app/globals.css` |
| `--color-remata-amber-soft` | `var(--color-remata-surface-muted)` | Alias legado de `--color-remata-surface-muted`. `apps/web/app/globals.css` |

## Tipografía · 2 tokens

| Token | Valor exacto | Uso observado / fuente |
| --- | --- | --- |
| `--font-display` | `'Playfair Display', Georgia, serif` | Familia serif disponible para la marca; también la usa el avatar compartido. No se declara una carga de Playfair Display en la hoja global. `apps/web/app/globals.css` |
| `--font-body` | `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` | Familia de sistema para cuerpo, títulos, acciones, campos y cifras de los estilos compartidos. `apps/web/app/globals.css` |

En `apps/web/app/globals.css`, el cuerpo usa peso `400` e interlínea `1.6`. Los títulos h1–h4 usan `--font-body`, peso `700` e interlínea `1.2`; su interletrado es, respectivamente, `-0.025em`, `-0.02em`, `-0.015em` y `-0.01em`. `.price-display` y `.stat-number` usan esa misma familia, peso `700` y cifras `tabular-nums lining-nums`. No se declara una escala de tamaños propia en `@theme`.

En los **lives**, títulos y precios siguen la familia de cuerpo sin asignación a display. En el estudio los títulos usan peso `700` y `.precio` usa `1.3rem`, peso `700` y borgoña; `.cuenta` usa cifras tabulares (`apps/web/components/lives/estudio/estudio.module.css`). En el feed, `.precio` y `.precioGrande` usan peso `750` y cifras tabulares; el precio de tarjeta usa `1.3rem` (con `max-width: 359px` baja a `1.15rem`) y el precio grande, `1.75rem` (`apps/web/components/lives/feed/lives-feed.module.css`).

Excepciones observadas: el logotipo en `apps/web/components/ui/navbar.tsx`, `.avatar-amber` en `apps/web/app/globals.css` y el precio de `apps/web/components/subastas/subasta-card.tsx` usan `--font-display`. La excepción de esa tarjeta de subasta no es la convención de precios en lives. El tablero, sin fuentes externas, muestra la familia de sistema y usa `Georgia, serif` como fallback de display.

## Espaciado · 0 tokens propios

Medidas literales, no una escala añadida. Fuente: `apps/web/app/globals.css`.

| Componente | Medidas |
| --- | --- |
| `.container-shell` | Ancho máximo `72rem`; padding horizontal `1rem`, `1.5rem` desde `640px` y `2rem` desde `1024px`. |
| Botones compartidos | Padding `0.75rem 1.5rem`, altura mínima `3rem`. |
| `.field-shell` | Padding `0.875rem 1rem`. |
| `.surface-card` / `.eyebrow` | Padding `1.25rem` para la tarjeta; gap `0.5rem` para la etiqueta. |

## Radios · 1 token

| Token | Valor exacto | Uso observado / fuente |
| --- | --- | --- |
| `--radius-4xl` | `2rem` | Radio extendido; el panel de vidrio usa la misma medida como valor literal. `apps/web/app/globals.css` |

Radios literales en `apps/web/app/globals.css`: tarjetas `1.25rem`, feedback `1.35rem`, campo `1.5rem`, superficie de auth `1.6rem` y píldoras `9999px`.

## Sombras · 4 tokens

| Token | Valor exacto | Uso observado / fuente |
| --- | --- | --- |
| `--shadow-soft` | `0 18px 60px rgba(15, 23, 42, 0.08)` | Panel de vidrio. `apps/web/app/globals.css` |
| `--shadow-card` | `0 8px 32px rgba(15, 23, 42, 0.09)` | Elevación disponible para tarjetas. `apps/web/app/globals.css` |
| `--shadow-accent` | `0 4px 20px rgba(118, 27, 54, 0.18)` | Acción primaria. `apps/web/app/globals.css` |
| `--shadow-amber` | `var(--shadow-accent)` | Alias legado de `--shadow-accent`; usar `--shadow-accent` en trabajo nuevo. `apps/web/app/globals.css` |

## Movimiento · 2 tokens

| Token | Valor exacto | Uso observado / fuente |
| --- | --- | --- |
| `--ease-fluid` | `cubic-bezier(0.3, 0, 0, 1)` | Elevación de tarjeta, entrada escalonada y apertura de hoja del feed de lives. `apps/web/app/globals.css` |
| `--ease-snappy` | `cubic-bezier(0.2, 0, 0, 1)` | Disponible en el tema; sin uso observado en las reglas leídas. `apps/web/app/globals.css` |

- `apps/web/app/globals.css`: `fadeUp` dura `0.7s` con `--ease-fluid` y desplazamiento inicial de `28px`; retrasos escalonados `0.10s`, `0.22s`, `0.34s` y `0.46s`. `floatCard` dura `4s` con `ease-in-out` en bucle; variante con retraso `0.6s`. `pulseDot` dura `1.2s` con `ease-in-out` en bucle. El hover de tarjeta desplaza `-4px` en `0.25s` con `--ease-fluid`; el botón primario transiciona fondo y sombra en `0.2s`, y desplazamiento en `0.15s`.
- `apps/web/components/lives/feed/lives-feed.module.css`: la hoja abre en `0.28s` con `--ease-fluid`; el indicador de carga gira en `0.9s` lineal. Este módulo y `apps/web/components/lives/estudio/estudio.module.css` desactivan animaciones/transiciones y usan scroll automático en sus selectores bajo `prefers-reduced-motion: reduce`. `globals.css` no declara una regla global de movimiento reducido. El tablero muestra tiempos sin animarlos.

## Componentes observados

- **Acción primaria y secundaria** (`apps/web/app/globals.css`): la primaria es una píldora borgoña con texto blanco, usa la sombra de acento y oscurece en hover. La secundaria es transparente con texto y contorno tinta de `1.5px`; en hover usa acento sobre fondo neutro. El foco base es tinta de `3px`, separado `4px`.
- **Campo** (`apps/web/app/globals.css`): superficie blanca, texto tinta y placeholder secundario opaco. Contorno `control-outline`; en foco, borde borgoña y anillo tinta de `3px` separado `3px`. Usar una etiqueta persistente.
- **Tarjetas de subasta y superficie** (`apps/web/app/globals.css` y `apps/web/components/subastas/subasta-card.tsx`): superficie blanca de radio `1.25rem`, con borde decorativo. La tarjeta de subasta enlaza a su detalle: imagen de aspecto `4 / 3`, temporizador o estado, contador de pujas, título, condición y precio con vendedor en una superficie hielo.
- **Etiquetas y avatar** (`apps/web/app/globals.css`): `.eyebrow` y `.section-tag` usan cuerpo `0.72rem`, peso `500`, interletrado `0.14em` y acento. `.avatar-amber` resuelve a superficie suave y acento oscuro, con display a peso `700`.
- **Estado en vivo y feedback** (`apps/web/app/globals.css`): `.badge-live` usa blanco sobre `red-live`, texto explícito y un punto; no comunicar el estado solo por color. `.feedback-success`, `.feedback-error` y `.feedback-warning` usan colores literales de estado (no son tokens), radio `1.35rem`, padding `1rem` y texto `0.875rem`.
- **Acciones de lives** (`apps/web/components/lives/estudio/estudio.module.css` y `apps/web/components/lives/feed/lives-feed.module.css`): `.pri` es blanco sobre borgoña con hover más oscuro; `.sec` usa tinta sobre blanco con contorno secundario. En video hay foco blanco con halo tinta; en superficies claras se usa foco tinta. El tablero demuestra el acento con «Comprar» y un distintivo rotulado; no simula pagos ni reservas.

## Contraste del tablero

Ratios sRGB WCAG redondeados; no son una auditoría integral de la app ni del texto sobre video. Para AA: `4.5:1` en texto normal y `3:1` en texto grande o límites necesarios de controles. `line` es decorativo.

| Texto o contorno / fondo | Ratio |
| --- | --- |
| ink / canvas | 17,85:1 |
| ink / surface-ice | 14,79:1 |
| secondary / canvas | 10,35:1 |
| secondary / surface-soft | 8,86:1 |
| secondary / surface-ice | 8,58:1 |
| white / accent | 10,60:1 |
| white / accent-hover | 13,48:1 |
| white / red-live | 7,43:1 |
| accent / surface-muted | 9,78:1 |
| accent / surface-ice | 8,79:1 |
| accent / surface-soft | 9,07:1 |
| accent-hover / surface-soft | 11,53:1 |
| control-outline / white | 10,35:1 |

`design/system.html` declara las **27 propiedades** de `@theme`: 18 colores (6 alias legados), 2 familias, 0 espaciados, 1 radio, 4 sombras (1 alias legado) y 2 curvas. Solo usa los colores de la fuente; el lienzo de referencia es de 1440 px, con reflujo en pantallas estrechas. Las muestras son locales, no usan recursos externos ni animaciones.

## Estudios históricos · no son tokens del proyecto

Las variables locales de los estudios anteriores se conservan solo en sus respectivos diseños: [Subastas color](subastas-color/), [Subastas sin naranja](subastas-sin-naranja/), [Subasta web](subasta-web/) y [Subasta web alto contraste](subasta-web-alto-contraste/). No usar sus valores ni sus variables como referencia actual.
