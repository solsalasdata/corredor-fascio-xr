// Vuelve a sacar las imágenes de las secciones (campaña y comercial) y del comparador a partir de la escena 3D.
// La imagen principal de las portadas (campana/portada*) no sale de acá: es un render de Blender (scripts/render/publicar.mjs).
// Uso: node scripts/imagenes-portada.mjs [archivo…]   p. ej. `campana/aerea comparar`; sin argumentos, todas
// (correr antes `npm run exportar-ar`: el comparador usa las maquetas AR)
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import sharp from 'sharp';

const root = resolve(import.meta.dirname, '..');
const img = resolve(root, 'public/img');
/** archivo, waypoint, ancho, alto, horario */
const TOMAS = [
  ['campana/ascensor', 'ascensor', 1200, 675, 'dia'],
  ['stand-ascensor', 'ascensor', 1600, 1000, 'dia'],
  ['campana/parada', 'refugio', 1600, 1122, 'dia'],
  ['stand-nodo', 'refugio', 1600, 1000, 'dia'],
  ['campana/aerea', 'nodo', 1200, 675, 'dia'],
  ['stand-corredor', 'corredor', 1600, 1000, 'dia'],
  ['campana/parada-dorada', 'refugio', 900, 631, 'dorada'],
];
const pedidas = process.argv.slice(2);
const quiere = (a) => !pedidas.length || pedidas.includes(a);
const host = '127.0.0.1';
const server = await createServer({ root, server: { host, port: 5190 }, logLevel: 'warn' });
let browser;
try {
  await server.listen();
  const { port } = server.httpServer.address();
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const tomas = TOMAS.filter(([a]) => quiere(a));
  if (tomas.length) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 675 } });
    page.setDefaultTimeout(90_000);
    page.on('pageerror', (e) => console.error('[página]', e.message));
    await page.goto(`http://${host}:${port}/?view=3d&vista=ascensor&luz=dia&intro=0`);
    await page.waitForFunction(() => window.__escenaXR?.environment && window.__escenaXR.getObjectByName('fachadas') && window.__escenaXR.getObjectByName('ciudad') && window.__orbita);
    await page.evaluate(async () => {
      const { useEscena } = await import('/src/store/useEscena.ts');
      const { fotosListas } = await import('/src/three/util/fotos.ts');
      const s = useEscena.getState();
      s.setModoRender(true); s.setVehiculos(false);
      await fotosListas();
    });
    await page.waitForTimeout(4000);
    await page.evaluate(() => { window.__st = window.__escenaXR.__r3f.root.getState(); window.__st.setFrameloop('never'); });
    let t = 100;
    for (const [archivo, vista, width, height, horario] of tomas) {
      await page.setViewportSize({ width, height });
      await page.evaluate(async (h) => (await import('/src/store/useEscena.ts')).useEscena.getState().setHorario(h), horario);
      await page.waitForTimeout(horario === 'dia' ? 600 : 5000);
      const url = await page.evaluate(async ({ vista, t }) => {
        const { propuestaConfig } = await import('/src/config/propuestaConfig.ts');
        const w = propuestaConfig.waypoints.find((x) => x.id === vista);
        const st = window.__escenaXR.__r3f.root.getState();
        st.camera.position.set(...w.posicion);
        window.__orbita.target.set(...w.objetivo);
        for (let i = 0; i < 3; i++) { window.__orbita.update(); st.advance(t + i * 0.1); }
        return st.gl.domElement.toDataURL('image/png');
      }, { vista, t: (t += 1) });
      await sharp(Buffer.from(url.split(',')[1], 'base64')).resize(width, height).webp({ quality: 68 }).toFile(resolve(img, `${archivo}.webp`));
      console.log('✓', archivo);
    }
    await page.close();
  }

  const ar = await browser.newPage({ viewport: { width: 800, height: 400 }, deviceScaleFactor: 1 });
  ar.setDefaultTimeout(90_000);
  for (const estado of quiere('comparar') ? ['actual', 'propuesta'] : []) {
    await ar.goto(`http://${host}:${port}/ar/index.html`);
    await ar.setContent(`<base href="http://${host}:${port}/ar/"><style>body{margin:0}model-viewer{width:800px;height:400px;background:linear-gradient(#edf1f5,#f8fafc)}</style>
      <script type="module" src="vendor/model-viewer.min.js"></script>
      <model-viewer src="maqueta-${estado}.glb" camera-orbit="-20deg 62deg 0.78m" field-of-view="32deg" exposure="1.05" tone-mapping="neutral" environment-image="neutral" shadow-intensity="1" interaction-prompt="none"></model-viewer>`);
    await ar.evaluate(async () => {
      await customElements.whenDefined('model-viewer');
      const M = customElements.get('model-viewer');
      M.dracoDecoderLocation = new URL('vendor/draco/', document.baseURI).href;
    });
    await ar.waitForFunction(() => document.querySelector('model-viewer').loaded);
    await ar.waitForTimeout(2500);
    await sharp(await ar.screenshot()).webp({ quality: 82 }).toFile(resolve(img, `campana/comparar-${estado}.webp`));
    console.log('✓ comparar', estado);
  }
} finally {
  await browser?.close();
  await server.close();
}
