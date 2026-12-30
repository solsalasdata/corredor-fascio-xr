# Esqueleto Paramétrico de Remodelación Urbana — Corredor Av. Fascio

Experiencia WebXR / 3D interactiva del tramo real de **Av. Gdor. José María Fascio entre Av. Senador Pérez
y Balcarce** (sentido único Este → Oeste), con eje en el **Ascensor Urbano 2 (Gral. Lamadrid)** y las paradas en la vereda norte, San Salvador de Jujuy, con foco en **Transporte Educativo y Remodelación Urbana**.

Demo comercial: https://corredor-fascio-xr.vercel.app/

Autora: Lic. Sol Brenda Salas.

Stack: Vite + React + TypeScript + Three.js (`@react-three/fiber`, `drei`, `postprocessing`, `xr`).

## Uso rápido

```bash
# Node.js 24.22.3 (la misma versión que usa CI)
npm ci
npm run dev       # desarrollo  → http://127.0.0.1:5173
npm run build     # compila a dist/
npm run preview   # sirve dist/ → http://127.0.0.1:4173
```

`dist/` es estático (base relativa `./`): se puede subir tal cual a cualquier hosting
(Vercel, Netlify, GitHub Pages, un servidor propio). **WebXR exige HTTPS** para entrar en VR
desde el Meta Quest (abrir el link en el navegador del casco → "Entrar en VR").

Dev y preview escuchan solo en la propia máquina por defecto. Para una prueba en una LAN de confianza, pasá explícitamente `--host DIRECCION_IP_LOCAL` (por ejemplo, `npm run dev:campana -- --host 192.168.1.20`) y abrí esa IP desde el otro equipo. Vite admite direcciones IP; para un nombre de host propio y de confianza, usá `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS`. El HTTP de una IP de la LAN no habilita WebXR en el otro equipo: usá un origen HTTPS de confianza para validar VR/AR.

## AR en el celular (maqueta sobre la mesa, QR en la parada)

Página liviana en **`ar/`** dentro de cada edición (demo comercial: https://corredor-fascio-xr.vercel.app/ar/) que no carga la app 3D:
muestra la maqueta del tramo Senador Pérez → Lamadrid → parada principal a escala **1:200** (~70 cm) y la apoya
sobre una mesa, un banco o la vereda con la cámara del celular. Botones **Hoy / Propuesta**; `?estado=actual` abre "Hoy".

- **Android** (Chrome con ARCore): AR WebXR con etiquetas. **iPhone** (Safari): AR Quick Look. Sin instalar apps.
  Scene Viewer queda fuera a propósito: los GLB usan Draco y Scene Viewer no lo garantiza.
- Usa [`<model-viewer>`](https://modelviewer.dev) 4.4 y el decodificador Draco servidos desde `public/ar/vendor/` (sin CDN). Consultá el [inventario de versiones y licencias](public/ar/vendor/README.md).
- Modelos: `public/ar/maqueta-propuesta.glb` y `maqueta-actual.glb` (~1–1,5 MB c/u, Draco). Se generan desde la misma escena:

```bash
npx playwright install chromium
npm run exportar-ar   # Vite + Chromium sin interfaz → hornea y valida los dos GLB antes de reemplazarlos
npm run exportar-ar -- --verificar  # hace la misma exportación sin sobrescribir los GLB versionados
npm run qr-ar         # QR + cartel A5 para la demo comercial: public/ar/qr-ar-comercial.svg y public/ar/cartel-parada-comercial.svg
CAMPANA_URL=https://ejemplo.org/fascio/ npm run qr-ar -- --campana # material imprimible para campaña
```

Volver a correr `exportar-ar` después de cambiar la escena, para que la maqueta del celular quede al día.
El recorte, la escala y las coordenadas de las etiquetas se comparten mediante `src/ar/manifiesto.json`, que se publica en `ar/manifiesto.json`.
Los carteles de texto 3D (nombres de calles, pantalla de arribos) no viajan al GLB: en la página se reemplazan por etiquetas.

## Dos ediciones: comercial y pública de campaña

El mismo modelo 3D se publica con dos landings distintas, compiladas por separado:

| Edición | Para quién | Landing | Comandos | Salida |
|---|---|---|---|---|
| **Comercial** | Equipo de campaña / cliente | `src/components/LandingPage.tsx`: catálogo de visores, calculadora de inversión, honorarios en USD con cotización (dolarapi) | `npm run dev` · `npm run build` | `dist/` |
| **Pública de campaña** | Vecinos y prensa | `src/components/LandingCampana.tsx`: cómo está hoy, la propuesta y cómo recorrerla. **Sin precios, honorarios ni cotización** | `npm run dev:campana` · `npm run build:campana` · `npm run preview:campana` | `dist-campana/` |

Cada edición debe publicarse en su propia URL HTTPS. La variable `COMERCIAL_URL` tiene como valor predeterminado
la edición comercial en Vercel. Para campaña no hay una URL predeterminada: configurá `CAMPANA_URL` con la URL final,
incluida la subruta si corresponde. No publiques la edición comercial como si fuera la pública.

```bash
COMERCIAL_URL=https://comercial.ejemplo.org/fascio/ npm run build
CAMPANA_URL=https://ejemplo.org/fascio/ npm run build:campana
```

El build genera su propio QR y cartel bajo `ar/` usando la URL y el sufijo de esa edición:
`qr-ar-comercial.svg` y `cartel-parada-comercial.svg`, o `qr-ar-campana.svg` y `cartel-parada-campana.svg`.
Un build de campaña sin URL
conserva la maqueta y la navegación local, pero omite su QR y cartel; no reutiliza los de la demo comercial.
La landing usa esa misma URL para su enlace canónico y su tarjeta para redes. Sin URL pública de campaña,
conserva su título y descripción pero no anuncia una URL ni una imagen de otra edición.
El enlace de regreso de la maqueta abre el visor de la misma edición. Para preparar un cartel desde el código
fuente con un destino distinto podés pasar `AR_URL` a `npm run qr-ar`.
En `dev:campana`, `ar/` muestra solo el QR de campaña si lo generaste con `npm run qr-ar -- --campana`.

La edición de campaña arranca desde `src/main-campana.tsx` (modo `campana` en `vite.config.ts`), así que su bundle
no incluye el código de la landing comercial ni las fotos de los visores. Las piezas compartidas viven en
`src/components/landingComun.tsx`, que no debe importar nada con precios. Para chequear antes de publicar:

```bash
npm run build:campana && npm run check:campana
```

El chequeo de campaña, lint, las pruebas y ambos builds también corren en GitHub Actions.

## Pruebas y compatibilidad

Con Node.js 24.22.3 y las dependencias instaladas por `npm ci`:

```bash
npx playwright install chromium   # en Linux sin dependencias del navegador: --with-deps chromium
npm run lint
npm test
npm run build && npm run build:campana && npm run check:campana
npm run test:ui                     # requiere dist/ y dist-campana/ recién compilados
npm audit
```

| Superficie | Requisitos y comprobación |
|---|---|
| Comparación estática | Navegador moderno; no usa WebGL. Probá las dos vistas también con WebGL desactivado. |
| Visor en PC o móvil | WebGL 2; si el equipo se queda corto, probá Calidad reducida o la comparación estática. |
| VR inmersiva | Navegador del casco con WebXR y sitio HTTPS. En Meta Quest, probá iniciar sesión, caminar y alternar Hoy/Propuesta con los mandos. |
| AR en Android | Chrome, dispositivo compatible con ARCore/WebXR, HTTPS y permiso de cámara. Probá colocar la maqueta con etiquetas. |
| AR en iOS | Safari en un iPhone/iPad compatible con Quick Look. Probá la colocación de Hoy y Propuesta; las etiquetas WebXR no aparecen en Quick Look. |

La suite usa Chromium y simula el rechazo de WebXR o la ausencia de WebGL. No certifica compatibilidad ni rendimiento en dispositivos físicos.

## Fuentes y licencias de recursos

| Recurso | Fuente |
|---|---|
| Tipografía `public/fonts/` | [Inter](https://rsms.me/inter/), [SIL Open Font License 1.1](https://github.com/rsms/inter/blob/master/LICENSE.txt). |
| Tipografía web de la landing | Instrument Serif, Outfit, JetBrains Mono y Plus Jakarta Sans desde [Google Fonts](https://fonts.google.com/), SIL Open Font License 1.1. |
| Cielos `public/hdri/` | [Poly Haven](https://polyhaven.com/), [CC0](https://polyhaven.com/license). El cielo nocturno se dibuja por código. |
| Fotos 360 y portadas `public/render/`, `public/img/campana/portada*` | Renders propios del modelo; cielo de día de Poly Haven (kloofendal 48d partly cloudy puresky, CC0). |
| Ciudad de alrededor `public/ciudad/` | © colaboradores de OpenStreetMap (ODbL), Overture Maps, Google y Microsoft Open Buildings, Copernicus Sentinel-2 y Terrain Tiles. Detalle y método en [LICENCIAS.md](public/ciudad/LICENCIAS.md). La atribución debe quedar visible. |
| Renders, vistas comparativas, QR y maquetas GLB | Generados para este proyecto a partir de la escena o de los scripts del repositorio. |
| Fotos comerciales `public/headsets/` | Wikimedia Commons: Quest 2, M. Prandstätter (CC BY 2.0); Quest 3S, WiiBoi (CC BY 4.0); PICO 4 Ultra, Kachi-lan, y Quest 3, Kyu3a (ambas CC BY-SA 4.0). Vive XR Elite: imagen oficial de HTC; verificá sus permisos antes de redistribuirla. La edición pública no incluye estas fotos. |
| Visor AR y decodificadores | [Inventario de dependencias AR](public/ar/vendor/README.md). |

## Dónde se edita cada cosa

| Qué querés cambiar | Archivo |
|---|---|
| Encabezado institucional/campaña (`encabezado`), autora, colores | `src/config/propuestaConfig.ts` |
| Prender/apagar módulos 3D (`true`/`false`) | `propuestaConfig.modulosPropuesta` |
| Los 4 hotspots técnico-educativos y su posición | `propuestaConfig.beneficios` / `problemasEstadoActual` |
| Los 4 waypoints | `propuestaConfig.waypoints` |
| Líneas de la pantalla de arribos (frecuencia escolar, conexión Ascensor) | `propuestaConfig.lineasColectivo` |
| Nombres de calles y cartel del ascensor | `propuestaConfig.calles` / `nombreAscensor` |
| Tiempos del Modo Stand | `propuestaConfig.recorridoAutomatico` |
| Anchos de vereda, carriles, calle transversal | `src/config/trazado.ts` |
| Recorrido de la cámara cinemática | `src/three/navegacion/RecorridoAutomatico.tsx` |

## Estructura

```
src/
  config/           propuestaConfig.ts (central) · trazado.ts (geometría)
  store/            estado global (zustand): antes/después, modo, horario, módulos
  three/
    escena/         calle, fachadas, tránsito, iluminación/HDRI, elementos reutilizables
    estados/        EstadoActual.tsx · PropuestaRemodelada.tsx
    modulos/        RefugioInteligente · PantallaArribos · TotemSeguridad ·
                    DarsenaExclusiva · Accesibilidad · Arbolado
    navegacion/     peatón 1:1 · recorrido automático · orbital · waypoints
    xr/             origen VR (Meta Quest) y panel flotante
    Hotspots · Comparador · VistaTecnica (BIM) · PostEfectos (N8AO, bloom)
  ui/               interfaz HTML (conmutador, menús, tarjetas)
public/hdri         HDRI día, hora dorada y atardecer (Poly Haven, CC0)
public/fonts        Inter (OFL)
```

## Controles

- **Conmutador**: Estado Actual / Propuesta Remodelada / Comparar (barra para mover el corte). `Espacio` alterna.
- **Peatón 1:1**: arrastrar para mirar, WASD/flechas para caminar, Shift para correr; joystick en tablets.
- **Modo Stand**: cámara automática que alterna Antes/Después sola.
- **Maqueta**: órbita, zoom y desplazamiento. **Vista técnica BIM**: wireframe por fase y cotas.
- **Vistas rápidas**: teclas `1`–`4`.
- **Calidad reducida** (en Más opciones): baja la resolución de dibujo a 1× y desactiva sombras, oclusión ambiental y multisampling de postproceso. Conserva la geometría y la paleta. No cambia VR/AR ni el modo Render.
- **Modo Render (Ocultar UI)**: botón superior o tecla `H`. Deja solo la escena 3D, con selector Día despejado / Hora dorada y botón **Capturar Render PNG** (descarga en 3840 px de ancho, sin interfaz; ancho editable en `escena.anchoCapturaPx`).
- **Entrada para lentes** (`/lentes`): dirección corta para escribir en el navegador de los lentes. Prepara la escena y
  ofrece caminar por la parada (VR), la maqueta sobre la mesa y la parada a tamaño real (realidad mixta) y la foto 360°.
  Donde no hay versión inmersiva (un celular, por ejemplo) ofrece la foto 360°, la maqueta AR y el visor en pantalla.
- **VR (Meta Quest)**: señalar el piso y tocar para ir a ese lugar (también con las manos); joystick izquierdo camina, derecho gira; gatillo para tocar botones y hotspots.
  En VR el "Recorrido automático" salta entre waypoints y alterna Antes/Después.
- **Realidad mixta (Meta Quest 3 / 3S, botón AR)**: se ve la calle real por las cámaras del casco y encima solo lo nuevo
  de la propuesta (el Ascensor Urbano 2 ya existe, así que no se superpone). Para que calce: pararse en la parada real
  mirando hacia el Ascensor y tocar **Alinear aquí** en el menú; después **Girar 5° izq./der.** hasta que el cordón
  virtual coincida con el real. En este modo se camina de verdad (sin joystick ni saltos). El menú sigue a la cabeza
  y se achica con **Ocultar**. Los modelos de controles y manos se sirven desde `public/xr-perfiles/` (sin CDN).
- **Maqueta en la mesa** (menú de realidad mixta): la avenida en miniatura en cualquier ambiente. Se agarra con el
  gatillo o pellizcando; el menú cambia el tamaño, el giro y Hoy/Propuesta.
- **Probar sin casco**: `npm run dev` y abrir `/?view=3d&emular=quest3` o `/?view=lentes&emular=quest3` (Quest 3 emulado con IWER);
  `npm run probar-casco` graba un recorrido de la vista en el casco (ver `scripts/probar-casco.mjs`).

Los dos builds muestran y comprueban presupuestos: 100 KiB de JS gzip para la landing, 600 KiB de JS gzip adicional para el visor, 600 KiB para la página y motor AR (texto y JS gzip, WASM sin compresión) y 1800 KiB por GLB. Son límites de transferencia, no una medición de FPS; para comparar fluidez, medí la misma escena y horario con ambos ajustes en un teléfono Android y en un visor físico.

> Traza de 2 cuadras (Senador Pérez – Lamadrid en T – Balcarce) definida en `src/config/trazado.ts` (`CALLES`).
> Borde norte abierto sobre la barranca que baja al río Grande (B° Belgrano); el Ascensor Urbano 2 se modeló a partir de Street View
> (tótem grafito, explanada con bolardos, pórtico terracota y torre). Las medidas son aproximadas, no un relevamiento topográfico.
