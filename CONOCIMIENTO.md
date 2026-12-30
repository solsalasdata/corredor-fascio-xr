# Conocimiento del proyecto · Corredor Av. Fascio XR

Este documento sirve para que otro agente (Devin, Claude u otro) o una persona continúe el proyecto sin repetir preguntas.
Lo mantiene Lic. Sol Brenda Salas, autora del proyecto. Última actualización: 24-dic-2026.

---

## 1. Objetivo y contexto

- **Qué es**: una experiencia web en 3D, realidad virtual y realidad aumentada del tramo real de **Av. Gdor. José María Fascio entre Av. Senador Pérez y Balcarce**, en San Salvador de Jujuy.
  - La calle es de sentido único Este → Oeste.
  - El eje del tramo es el **Ascensor Urbano 2** (calle Gral. Lamadrid).
  - Las paradas están en la **vereda norte**, el balcón sobre la barranca que baja al río Grande (B° Belgrano; el Xibi Xibi corre unos 900 m al sur).
- **Para qué**: es la propuesta de un **Nodo de Transporte Educativo** que se usa en la campaña de **Adriano Morone**. Se muestra al equipo de campaña, a la **arquitecta** que diseñó la parada y a los vecinos.
  - Se ve en la computadora, en el celular (incluida una maqueta AR sobre la mesa) y en anteojos **Meta Quest 3/3S** (realidad mixta y VR).
- **Autoría**: la app se presenta como «Propuesta de Sol Brenda Salas» (`propuestaConfig.nombreProponente`).
- **Avatar de Adriano** (`src/three/escena/Guia.tsx`):
  - Criterio acordado: avatar **estilizado**, nunca fotorrealista ni deepfake. Lleva el cartel «Representación ilustrativa · Campaña».
  - Está **oculto por defecto**. Se muestra con `?guia=1`.
  - Pendiente: confirmar el texto del saludo con la campaña.
- **Idioma de trabajo**: español (Argentina).

## 2. Arquitectura

- **Stack**: Vite + React 19 + TypeScript + Three.js 0.187. Usa `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `@react-three/xr` y zustand.
- **Ediciones**:
  - **Comercial**: punto de entrada `src/main.tsx`, `LandingPage`. Los honorarios están ocultos con el flag `MOSTRAR_HONORARIOS`.
  - **Campaña** (pública, sin precios): punto de entrada `src/main-campana.tsx`, `LandingCampana`. `check:campana` verifica que no tenga contenido comercial.
- **Escena** (`src/three/`):
  - `Escena.tsx` monta los componentes:
    - `escena/`: Calle, Fachadas, AscensorUrbano, Tendido, Tráfico, Vehículos, Guía y Entorno (cielo y luces).
    - `estados/`: `EstadoActual` y `PropuestaRemodelada`.
    - `modulos/`: refugio, pantalla de arribos, dársena, canteros, accesibilidad y arbolado.
  - Medidas reales del tramo: `src/config/trazado.ts`. Contenido y módulos: `src/config/propuestaConfig.ts`.
  - Los materiales están en `src/three/util/materiales.ts`. Cada material lleva el nombre de su clave, lo que sirve para reconocerlos en Blender. Las texturas nacen pintadas en canvas (`util/texturas.ts`) y pasan a **fotografías** cuando terminan de bajar (`util/fotos.ts`): si una foto no carga, queda el dibujo.
  - Las fotos (Poly Haven, CC0) están en `public/tex/`, en 1024 px y en 512 px para celular. Las genera `scripts/texturas.mjs`, que también corrige el tono. Hay asfalto, hormigón, vereda nueva y vieja, madera, ladrillo, piedra bola, corteza, revoque, teja, pasto y ramilletes de hojas.
  - Siguen dibujados: lapachos en flor, paneles solares, podotáctil y pintura vial.
  - Los árboles son procedurales (`util/arboles.ts`): ramilletes de hojas con transparencia y color por vértice para la sombra interna de la copa.
- **Frentes** (`escena/Fachadas.tsx`): cada lote relevado se construye con volumen (vanos hundidos, marcos, persianas, rejas, cornisas, techos). `Obra` junta todo en una malla por material. Los anchos, pisos y colores salen de `CUADRA_900` y `CUADRA_1000`; la posición exacta de cada ventana es estimada.
- **Ciudad de alrededor** (`escena/Ciudad.tsx`, datos en `public/ciudad/`): plantas de edificios, calles, río y relieve reales; casi todas las alturas, los frentes de fondo y los árboles son estimados.
  - Regenerar: `python3 scripts/ciudad/descargar.py /tmp/ciudad && python3 scripts/ciudad/generar.py /tmp/ciudad`, y `node scripts/ciudad/copas.mjs` para los árboles lejanos.
  - Celulares y lentes cargan hasta 950 m a la redonda; las computadoras, 2.300 m. No se dibuja en realidad mixta, en modo mesa ni en las maquetas AR.
  - Las calles transversales modeladas a mano terminan en `hastaZ` (`trazado.ts`), donde cruza la calle siguiente del mapa.
- **AR en celular**: `public/ar/` usa model-viewer con dos GLB con Draco, `maqueta-propuesta.glb` y `maqueta-actual.glb`. Los genera `npm run exportar-ar` (`src/ar/ExportarAR.tsx`, `scripts/exportar-ar.mjs`), que recomprime las texturas con sharp. Tope de 1800 KiB por GLB.
- **Quest**: realidad mixta con passthrough (`immersive-ar`) y VR.
  - El modo AR arranca alineado al refugio existente (x=1, z=−10,35) y ofrece los botones «Alinear aquí» y giro de 5°.
  - En AR no se dibuja el Ascensor, porque ya existe en la calle.
  - **Entrada**: `/lentes` → `?view=lentes` (`src/ui/EntradaLentes.tsx`).
  - **Rendimiento** (`src/three/xr/fusion.ts`, `FusionXR.tsx`): con lentes, las unas 2.260 piezas de los dos estados se unen
    en unas 310 mallas antes de entrar; las originales quedan ocultas y vuelven al salir. Reglas para piezas nuevas:
    lo que se mueve lleva `userData.movil`, los vehículos `userData.vehiculo`, y un material propio que cambia de brillo
    en vivo `userData.cambia`. El mapa de sombras queda fijo en la sesión, sin postproceso ni focos de noche, a 72 Hz.
  - **Maqueta sobre la mesa** (`MaquetaMesa.tsx`): usa los mismos GLB de `/ar/`, así que se actualiza con `exportar-ar`.
  - Nada de esto se midió todavía en un visor físico: solo con el emulador.
  - Ver `src/three/xr/`.
- **Vista fotorrealista** (`?view=render`, `src/components/VistaRender.tsx`):
  - **Seis fotos 360° encadenadas** (`src/config/tomas360.ts`: posición, mirada inicial y vecinas) y dos fotos fijas, con trazado de rayos. Cada 360 tiene versión de día y de noche; la de noche se baja al mover el deslizador.
  - Se miran arrastrando, con las flechas, con el giroscopio del celular o en los anteojos (WebXR `immersive-vr`), donde las marcas se eligen apuntando.
  - El centro de cada foto es el Norte (−Z), como en el modelo: las marcas usan las mismas coordenadas de la escena.
  - Las imágenes están en `public/render/` y se generan como dice 8.1.
- **Lugares** (`src/config/lugares.ts`, `src/three/Lugares.tsx`, `src/ui/Lugares.tsx`): parada, Ascensor, las dos cuadras y cada casa se eligen tocándolos o desde el panel. Se ilumina el contorno y la cámara vuela. No está en VR ni en realidad mixta.
  - Los frentes de las casas se definen en `src/config/frentes.ts` (los usan el modelo, el panel y los contornos).
- **Día y noche** (`src/three/util/momento.ts`, `escena/CieloMezcla.tsx`): el deslizador va de 0 (mediodía) a 1 (noche) y mezcla cielos y luces entre los cuatro horarios fijos. En los lentes solo se usan los horarios fijos.
- **Portadas** (`src/components/PortadaDiaNoche.tsx`): un render de Blender a pantalla completa con su versión nocturna, compartido por las dos ediciones.

### Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Desarrollo en http://127.0.0.1:5173 |
| `npm run build` | Edición comercial → `dist/` |
| `npm run build:campana` | Edición de campaña → `dist-campana/` |
| `npm run check:campana` | Verifica que la campaña no tenga precios ni contenido comercial |
| `npm run lint` / `npm test` / `npm run test:ui` | oxlint, pruebas unitarias y pruebas de interfaz (Playwright; `tests/sin-intro.mjs`) |
| `npm run exportar-ar` | Regenera las maquetas AR del celular (`public/ar/*.glb`) |
| `node scripts/texturas.mjs` | Baja y prepara las texturas fotográficas (`public/tex/`) |
| `node scripts/imagenes-portada.mjs [archivo…]` | Vuelve a sacar las imágenes de las portadas y del comparador (después de `exportar-ar`) |
| `npm run qr-ar` | Genera el QR y el cartel que apuntan a `/ar/` |
| `npm run probar-casco` | Graba la prueba del Quest con el emulador IWER (capturas en `capturas/casco/`) |
| `node scripts/render/exportar-escena.mjs escena.glb [propuesta\|actual] [dia\|noche]` | Exporta la escena completa a GLB para Blender |
| `python scripts/render/render.py escena.glb tomas.json salida [muestras]` | Render Cycles de fotos y panoramas (requiere `pip install bpy`) |
| `node scripts/render/publicar.mjs dia [noche]` | Convierte esos renders a los WebP de `public/` (360, fotos y portadas) |

- **CI** (`.github/workflows/ci.yml`, job «verificar»): lint, test, build, build:campana, check:campana y test:ui.
  - test:ui corre en SwiftShader y es lento: los timeouts están en 60–90 s.

## 3. Despliegues y links

- **Campaña (link para compartir)**: https://corredor-fascio-campana.vercel.app/
  - Proyecto Vercel `senal-nativa/corredor-fascio-campana`, con build:campana → dist-campana y `CAMPANA_URL` configurada.
  - Se despliega solo desde `main`.
  - Parada directa: `?view=3d&vista=refugio`. AR en el celular: `/ar/`. Vista fotorrealista: `?view=render`.
- **Comercial**: https://corredor-fascio-xr.vercel.app/ (proyecto `senal-nativa/corredor-fascio-xr`).
  - El QR comercial apunta acá: la dirección vieja de GitHub Pages dejó de abrir y la cuenta de GitHub figura como `solsalasdata`.
- **Previews**: Vercel crea una por rama o PR.
- **Archivos de Sol en Drive**:
  - Videos: carpeta `1W38mRNx12u92SLQ6AMUY6l3qGYVpQhWE`.
  - Fotos reales de la parada y del Ascensor: carpeta `1CcGt0dzmukyg_GNwBaGnpti2Ewgl36k3`.
  - Desde entornos en la nube suele estar bloqueado bajar archivos de más de 25 MB.

## 4. Parámetros de URL

| Parámetro | Valores | Efecto |
|---|---|---|
| `view` | `3d`, `lentes`, `comparar`, `render` (+ solo en dev: `exportar-ar`, `taller`) | Visor 3D, comparación estática, vista fotorrealista |
| `vista` | `refugio`, `ascensor`, `corredor`, `nodo`, `lugar-parada`, `lugar-ascensor`, `cuadra-900`, `cuadra-1000`, `casa-1042` (o cualquier número modelado) | Toma o lugar inicial del visor |
| `luz` | `dia`, `dorada`, `tarde`, `noche`, `nublado` | Horario (inicial: `dia`, soleado) |
| `modo` | `stand` | Recorrido automático tipo stand |
| `estado` | `actual`, `propuesta` | Estado inicial |
| `toma` | `parada` (o `360`), `aire`, `ascensor`, `cuadra-900`, `cuadra-1000`, `balcarce`, `anden`, `calle` | Toma inicial de la vista fotorrealista |
| `guia` | `1`, `0`, `saluda`, `retrato` | Avatar de Adriano (oculto por defecto) |
| `intro` | `1`, `0` | Fuerza o apaga la intro «a través de anteojos AR» |
| `tema` | `claro`, `oscuro` | Tema de la landing de campaña (claro por defecto) |
| `escaneo`, `pos`, `rot`, `esc` | URL `.spz` y ajuste | Prueba un escaneo «Calle real» (Gaussian splats) |
| `emular` | `quest3` | Solo en dev: emula el Quest con IWER |

## 5. Decisiones de Sol (no revertir sin preguntarle)

- **Tótem de seguridad 24 h ELIMINADO** de todas las versiones: computadora, celular, AR, campaña y comercial. Lo pidió la arquitecta. El código del módulo se borró.
- **Ascensor Urbano a 10 m o menos** de la parada. El 3D actual del Ascensor es «lo más parecido» a la realidad; se rechazó una versión ajustada al video (PR #17).
- **Refugio** con la geometría real del `PARADA 3D.skp` de la arquitecta: 3 módulos, techo con paneles solares, pantalla de arribos y banco de madera. Hay que respetar ese diseño.
- **Cielo inicial**: día soleado.
- **Cantero facetado tipo Metrobús de Av. Corrientes** (pedido de la arquitecta). Es solo el cantero: no lleva gavión ni cambia el refugio.
- **Vereda con el ancho y la altura de hoy**: no hay ensanche. `cordonPropuesta = 9` (la línea de cordón actual) y cordón de **18 cm** con canto redondeado. La propuesta solo renueva el solado.
- **Adriano oculto por defecto** (`?guia=1` lo muestra).
- Sol quiere un aspecto **lo más realista posible**, «como un render de Lumion». Las referencias son:
  - renders de arquitectura (copas densas de hojas finas, sombra interna, texturas marcadas);
  - imágenes de la parada con techo solar, vidrio y banco de madera frente a los cerros.

## 6. Reglas de trabajo

1. **Todo cambio se aplica en TODOS los modelos**:
   - visor de computadora;
   - celular (render liviano);
   - **maquetas AR** (`npm run exportar-ar` después de cada cambio visual);
   - edición de campaña y comercial (imágenes de `public/img/`);
   - **Quest**;
   - vista fotorrealista: volver a renderizar si cambia la parada.
2. **El agente fusiona sus propios PRs** cuando la verificación (CI) pasa. No se le pide a Sol que fusione.
3. Sol autorizó mejoras y PRs sin pedir permiso. Las decisiones de diseño grandes, en cambio, se le consultan con un antes y después en imágenes.
4. Las ramas ya fusionadas no admiten force-push: para trabajo nuevo, usar una rama nueva.
5. Las fotos de personas (por ejemplo, las de Adriano) no se suben al repo.

## 7. Datos pendientes de verificar

- Documento de verificación: https://claude.ai/artifact/SETaFmq5k636xH9ZATMCHj (32 datos: 3 con fuente, 12 sin fuente y 6 contradicciones).
- Las empresas de las líneas 9, 4 y 18 en `propuestaConfig` no coinciden con la nota de Todo Jujuy, que dice: 9 El Urbano; 4 y 18 Santa Ana.
- Faltan las respuestas del equipo de Morone a las preguntas del documento.
- Falta el texto del saludo de Adriano.
- Faltan los escaneos `.spz` de Scaniverse (una cuadra por archivo, modo Splat).

## 8. Hoja de ruta de realismo (nivel Lumion que funcione en el celular)

**La idea central**: lo que se mira desde un punto fijo se **pre-renderiza** con trazado de rayos; lo que se recorre en vivo usa **luz horneada** y texturas comprimidas. Así queda fotorrealista y liviano.

### 8.1 Vistas pre-renderizadas con Blender/Cycles (HECHO, base lista)

El pipeline está en `scripts/render/`.

1. `node scripts/render/exportar-escena.mjs /tmp/escena.glb propuesta`
   - Levanta Vite en el puerto 5198 y exporta la escena tal como se ve en `?view=3d`, sin hotspots ni efectos.
   - Usa `src/dev/exportarRender.ts`.
2. `pip install bpy` (Blender 5.x como módulo de Python, unos 430 MB).
3. Render, con las tomas de `scripts/render/tomas.json` (coordenadas de three.js: `pos`, `mira`, `fov` vertical, `w`, `h`; `pano: true` hace un equirectangular):
   - Día: `CIELO_HDR=cielo.hdr EXPO=-0.6 python scripts/render/render.py escena.glb scripts/render/tomas.json dia 40`
   - Noche: exportar con `… noche.glb propuesta noche` y `NOCHE=1 EXPO=1.1 python scripts/render/render.py noche.glb scripts/render/tomas.json noche 56`
   - Estéreo de la parada para los lentes: igual que el día, con `tomas-estereo.json`.
   - `cielo.hdr` es `kloofendal_48d_partly_cloudy_puresky` (4K) de Poly Haven, CC0. Solo se ve de fondo y en los reflejos; la luz sale de un sol y un cielo físicos. `CIELO_GIRO` alinea el sol de la foto con el de la escena.
   - Para los panoramas alcanzan 18 muestras de día y 30 de noche, con denoise OIDN.
4. `node scripts/render/publicar.mjs dia noche` los convierte a WebP y los deja en `public/`.
- **Tiempos** en 4 núcleos de CPU: unos 4 min por foto 1920×1080, 8–15 min por panorama 4096×2048 y cerca de 40 min el estéreo.
- **Mejoras siguientes**:
  - Gente y autos de Blender Kit o Quaternius.
  - Árboles detallados en 3D (Sapling o ramas con hojas modeladas) solo para el render.
  - Niebla atmosférica y cerros con DEM real.

### 8.2 Panoramas 360 visibles en celular y Quest (HECHO: 6 puntos encadenados, día y noche)

- `VistaRender` es three.js puro, con esferas invertidas y textura equirectangular.
- **Siguiente**:
  - Versión «actual» de los mismos puntos para comparar.
  - Estéreo en los otros cinco puntos (hoy solo la parada).

### 8.3 Luz horneada (lightmaps) para el 3D en vivo

- En Blender, hornear «Diffuse / Combined» o solo AO + sombras en un segundo set de UV (`Smart UV Project`) de las piezas estáticas: calle, veredas, refugio, cantero y Ascensor.
- Exportar con `aoMap` o `lightMap` (en three: `material.lightMap` con `uv1`).
- Cargar ese GLB horneado en lugar de la geometría procedural solo para la zona de la parada (unos 60 m).
- Así se mantienen las sombras suaves y la luz indirecta sin costo en el celular ni en el Quest.
- Desactivar N8AO en celulares cuando haya lightmap.

### 8.4 Texturas PBR con KTX2

- **HECHO (24-dic)**: texturas fotográficas en WebP (ver sección 2). Lo que sigue es para bajar la memoria de GPU.
- Pasar las texturas a KTX2/Basis (`gltf-transform uastc`/`etc1s`, con `toktx` o `@gltf-transform/cli`) y cargarlas con `KTX2Loader` (decodificador en `public/basis/`).
- Ocupan 4–6 veces menos memoria de GPU que PNG/JPEG: hace falta para usar texturas fotográficas de 2K en el celular y el Quest.
- También sirve para las maquetas AR: model-viewer admite KTX2.

### 8.5 Árboles impostores

- Renderizar cada especie de árbol detallado desde 8–16 ángulos a un atlas (Blender o three con `OctahedralImpostor`).
- Dibujar los árboles lejanos como un solo quad que elige el ángulo según la cámara.
- En la parada (menos de 30 m) dejar los árboles de tarjetas actuales o un modelo de bajo polígono con hojas horneadas.

### 8.6 Calle real con Gaussian splats (Scaniverse)

- Ya está integrado: «Calle real», con Spark cargado bajo demanda (unos 950 KB comprimidos).
- Sol tiene que escanear con Scaniverse en modo Splat, una cuadra por archivo `.spz`.
- Registrarlos en `propuestaConfig.escaneo.tramos` y probarlos con `?escaneo=/splats/x.spz&pos=&rot=&esc=`.
- Sobre el escaneo se monta solo lo nuevo de la propuesta. Es lo más realista posible en el celular, porque el entorno es una foto 3D de la calle real.

### 8.7 Postproceso (ya activo)

- N8AO, bloom, tone mapping AgX, viñeta suave y grano.
- **Pendiente**: profundidad de campo solo en las capturas (`DepthOfField` de postprocessing con `modoRender`).

## 9. Trucos útiles

- **Capturar una toma exacta en dev**: usar `window.__orbita` para fijar cámara y target, y `useEscena.getState().setModoRender(true)` para ocultar los hotspots.
- **Imágenes de las landings**: `node scripts/imagenes-portada.mjs` (usa los waypoints de `propuestaConfig` y la maqueta AR para `comparar-*.webp`).
- **Tomas de la vista fotorrealista**: `scripts/render/tomas.json`.
- **Piezas coplanares**: dos superficies en el mismo plano se ven negras en Blender aunque en el visor no se note; separarlas unos 3 mm.
- **Desde la nube**: no se alcanzan kenney, quaternius ni poly.pizza. Las referencias visuales las sube Sol como imágenes.
