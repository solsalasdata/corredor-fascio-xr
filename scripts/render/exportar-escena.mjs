// Exporta la escena 3D completa (propuesta o actual) a GLB para renderizarla en Blender.
// Uso: node scripts/render/exportar-escena.mjs <salida.glb> [propuesta|actual] [dia|noche]
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const [salida = 'escena.glb', estado = 'propuesta', horario = 'dia'] = process.argv.slice(2);
const root = resolve(import.meta.dirname, '../..');
const host = '127.0.0.1', port = 5198;
const server = await createServer({ root, server: { host, port, strictPort: true }, logLevel: 'warn' });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.on('pageerror', (e) => console.error('[página]', e.message));
  await page.addInitScript(() => { try { sessionStorage.setItem('fascio-intro-anteojos', '1'); } catch { /* sin storage */ } });
  await page.goto(`http://${host}:${port}/?view=3d&vista=refugio&luz=dia`);
  await page.waitForFunction(() => window.__escenaXR, null, { timeout: 180_000 });
  await page.waitForTimeout(20_000);
  await page.evaluate(async ({ estado, horario }) => {
    await (await import('/src/three/escena/Ciudad.tsx')).ciudadLista();
    const { useEscena } = await import('/src/store/useEscena.ts');
    const s = useEscena.getState();
    s.setModoRender(true); s.setVehiculos(false); s.setEstado(estado); s.setHorario(horario);
  }, { estado, horario });
  await page.waitForTimeout(8_000);
  const n = await page.evaluate(async () => {
    const { exportarEscenaRender } = await import('/src/dev/exportarRender.ts');
    window.__partes = await exportarEscenaRender(window.__escenaXR);
    return window.__partes.length;
  });
  const bufs = [];
  for (let i = 0; i < n; i++) bufs.push(Buffer.from(await page.evaluate((k) => window.__partes[k], i), 'base64'));
  const glb = Buffer.concat(bufs);
  await writeFile(salida, glb);
  console.log(`✓ ${estado}: ${(glb.byteLength / 1e6).toFixed(1)} MB → ${salida}`);
} finally {
  await browser?.close();
  await server.close();
}
