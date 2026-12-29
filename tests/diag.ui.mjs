// TEMPORAL: mide en GitHub dónde se va el tiempo de la foto 360.
import { test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';
test('diagnóstico foto 360', { timeout: 200000 }, async () => {
  const s = await preview({ mode: 'campana', preview: { port: 0 } });
  const base = 'http://127.0.0.1:' + s.httpServer.address().port;
  for (const caso of ['normal', 'sin estereo', 'sin nada']) {
    const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const t0 = Date.now(), log = (...a) => console.log('DIAG', caso, Date.now() - t0, ...a);
    const p = await b.newPage();
    p.on('request', (r) => log('pide', r.url().slice(0, 90)));
    p.on('requestfinished', (r) => log('listo', r.url().slice(0, 90)));
    p.on('requestfailed', (r) => log('fallo', r.url().slice(0, 90)));
    p.on('console', (m) => log('consola', m.text().slice(0, 200)));
    if (caso !== 'normal') await p.route('**/parada-360-{izq,der}.webp', (r) => r.abort());
    if (caso === 'sin nada') await p.route('**/parada-360.webp', (r) => r.abort());
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'xr', { configurable: true, value: { isSessionSupported: async () => true, addEventListener() {}, removeEventListener() {}, requestSession: async () => { window.pedida = 1; throw new Error('x'); } } });
      new PerformanceObserver((l) => l.getEntries().forEach((e) => console.log('tarea larga', Math.round(e.startTime), Math.round(e.duration)))).observe({ entryTypes: ['longtask'] });
      let n = 0; const f = () => { n++; requestAnimationFrame(f); }; f(); setInterval(() => { console.log('cuadros', n); n = 0; }, 2000);
    });
    await p.goto(base + '/?view=render', { waitUntil: 'domcontentloaded' }); log('goto');
    const boton = p.getByRole('button', { name: /Ver en los anteojos/ });
    await boton.waitFor(); log('botón');
    await boton.click({ timeout: 60000 }).then(() => log('clic'), (e) => log('sin clic', e.message.slice(0, 600)));
    await p.waitForFunction(() => window.pedida, null, { timeout: 5000 }).then(() => log('pedida'), () => log('no pedida'));
    await b.close(); log('cerrado');
  }
  await s.close();
});
