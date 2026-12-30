import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { sinIntro } from './sin-intro.mjs';

const servidores = [];
let browser;
let base;

before(async () => {
  base = {};
  for (const [edicion, mode] of [['comercial', undefined], ['campana', 'campana']]) {
    const servidor = await preview({ mode, preview: { port: 0 } });
    servidores.push(servidor);
    base[edicion] = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  }
  browser = sinIntro(await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }));
});

after(async () => {
  try { await browser?.close(); } finally { await Promise.all(servidores.map((servidor) => servidor.close())); }
});

async function abrir(edicion, opciones = {}) {
  const pagina = await browser.newPage(opciones);
  await pagina.route('https://fonts.googleapis.com/**', (ruta) => ruta.fulfill({ contentType: 'text/css', body: '' }));
  await pagina.route('https://dolarapi.com/**', (ruta) => ruta.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { venta: 1500 } }));
  await pagina.goto(base[edicion], { waitUntil: 'domcontentloaded' });
  return pagina;
}

const botonVisor = (pagina, edicion) => pagina.getByRole('button', {
  name: edicion === 'campana' ? 'Ver en 3D' : /Explorar gemelo 3D/i,
  exact: edicion === 'campana',
}).first();

test('la portada comercial carga los ángulos alternativos al elegirlos', { timeout: 30000 }, async () => {
  const pagina = await abrir('comercial', { viewport: { width: 1440, height: 850 } });
  try {
    const marco = pagina.locator('.lp-stand-marco');
    const activa = marco.locator('img.lp-activo');
    const ascensor = pagina.getByRole('tab', { name: /Ascensor Urbano/ });
    await activa.waitFor();
    assert.equal(await marco.locator('img[src]').count(), 1);
    const fondos = pagina.locator('.pdn img[src]');
    assert.equal(await fondos.count(), 1);
    assert.equal(await fondos.getAttribute('fetchpriority'), 'high');
    const galeria = pagina.locator('.lp-gal-grilla');
    assert.equal(await galeria.locator('img[src]').count(), 0);

    await ascensor.press('Enter');
    await pagina.getByRole('tab', { name: /Ascensor Urbano/, selected: true }).waitFor();
    assert.match(await activa.getAttribute('src'), /stand-ascensor\.webp$/);
    assert.equal(await marco.getByRole('img').count(), 1);
    assert.equal(await marco.locator('img[src*="stand-corredor"]').count(), 0);

    await galeria.locator('a').first().scrollIntoViewIfNeeded();
    await galeria.locator('img[src*="stand-ascensor"]').waitFor();
  } finally { await pagina.close(); }
});

for (const edicion of ['comercial', 'campana']) {
  test(`${edicion}: las fuentes lentas no provocan un CLS de 0,1`, { timeout: 30000 }, async () => {
    for (const width of [375, 768, 1440]) {
      const pagina = await browser.newPage({ viewport: { width, height: 900 } });
      try {
        await pagina.addInitScript(() => {
          let inicio = 0;
          let ultimo = 0;
          let ventana = 0;
          window.cls = 0;
          new PerformanceObserver((lista) => {
            for (const entrada of lista.getEntries()) {
              if (entrada.hadRecentInput) continue;
              const t = entrada.startTime;
              if (t - ultimo >= 1000 || t - inicio >= 5000) {
                inicio = t;
                ventana = 0;
              }
              ultimo = t;
              ventana += entrada.value;
              window.cls = Math.max(window.cls, ventana);
            }
          }).observe({ type: 'layout-shift', buffered: true });
        });
        await pagina.route('https://fonts.googleapis.com/**', (ruta) => {
          const display = new URL(ruta.request().url()).searchParams.get('display');
          const css = ['Instrument Serif', 'Plus Jakarta Sans', 'Outfit'].map((familia) =>
            `@font-face { font-family: '${familia}'; font-display: ${display}; font-weight: 100 900;
              src: url('https://fonts.gstatic.com/qa.woff') format('woff'); size-adjust: 135%; }`).join('\n');
          return ruta.fulfill({ contentType: 'text/css', body: css });
        });
        await pagina.route('https://fonts.gstatic.com/qa.woff', async (ruta) => {
          await new Promise((resolver) => setTimeout(resolver, 700));
          await ruta.fulfill({
            path: new URL('../public/fonts/Inter-Regular.woff', import.meta.url).pathname,
            headers: { 'access-control-allow-origin': '*' },
          });
        });
        await pagina.route('https://dolarapi.com/**', (ruta) => ruta.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { venta: 1500 } }));
        const fuente = pagina.waitForResponse('https://fonts.gstatic.com/qa.woff');
        await pagina.goto(base[edicion], { waitUntil: 'domcontentloaded' });
        await pagina.getByRole('heading', { level: 1 }).waitFor();
        await fuente;
        const cls = await pagina.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((resolver) => requestAnimationFrame(() => requestAnimationFrame(resolver)));
          return window.cls;
        });
        assert.ok(cls < 0.1, `${edicion} a ${width} px: CLS ${cls.toFixed(3)}`);
      } finally { await pagina.close(); }
    }
  });
}

function contrasteTexto(el, selectorFondo) {
  const color = (valor) => valor.match(/[\d.]+/g).map(Number);
  const mezclar = (frente, fondo, alfa) => fondo.map((canal, i) => alfa * frente[i] + (1 - alfa) * canal);
  const luminancia = (rgb) => rgb.reduce((luz, canal, i) => {
    const s = canal / 255;
    return luz + [0.2126, 0.7152, 0.0722][i] * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  }, 0);
  const fondoCSS = color(getComputedStyle(el.closest(selectorFondo)).backgroundColor);
  const fondo = mezclar(fondoCSS, [255, 255, 255], fondoCSS[3] ?? 1);
  const estilo = getComputedStyle(el);
  const luces = [luminancia(mezclar(color(estilo.color), fondo, Number(estilo.opacity))), luminancia(fondo)];
  return (Math.max(...luces) + 0.05) / (Math.min(...luces) + 0.05);
}

test('la marca comercial sigue identificada aunque solo se vea el icono', { timeout: 30000 }, async () => {
  const pagina = await abrir('comercial', { viewport: { width: 375, height: 812 } });
  try {
    assert.equal(await pagina.getByRole('link', { name: /Corredor Av\. Fascio/i }).count(), 1);
    await pagina.setViewportSize({ width: 768, height: 900 });
    assert.equal(await pagina.getByRole('link', { name: /Corredor Av\. Fascio · XR/i }).count(), 1);
  } finally { await pagina.close(); }
});

test('los enlaces de campaña se leen sobre la parte clara del render', { timeout: 30000 }, async () => {
  const pagina = await abrir('campana', { viewport: { width: 375, height: 812 } });
  try {
    const enlace = pagina.getByRole('link', { name: 'Propuesta', exact: true }).first();
    await enlace.waitFor();
    const contraste = await enlace.evaluate(contrasteTexto, 'nav');
    assert.ok(contraste >= 4.5, `contraste: ${contraste.toFixed(2)}:1`);
  } finally { await pagina.close(); }
});

test('el estado seleccionado del visor conserva contraste de lectura', { timeout: 30000 }, async () => {
  const pagina = await abrir('campana', { viewport: { width: 375, height: 812 } });
  try {
    await botonVisor(pagina, 'campana').press('Enter');
    const contraste = await pagina.getByRole('tab', { selected: true }).evaluate(contrasteTexto, 'button');
    assert.ok(contraste >= 4.5, `contraste: ${contraste.toFixed(2)}:1`);
  } finally { await pagina.close(); }
});

test('las acciones del visor se leen también sobre un fondo 3D claro', { timeout: 30000 }, async () => {
  const pagina = await abrir('campana', { viewport: { width: 768, height: 680 } });
  try {
    await botonVisor(pagina, 'campana').press('Enter');
    for (const nombre of [/Volver|← Propuesta/, /Modo Render/, /Simular Visor VR/]) {
      const contraste = await pagina.getByRole('button', { name: nombre }).evaluate(contrasteTexto, 'button');
      assert.ok(contraste >= 4.5, `${nombre}: contraste ${contraste.toFixed(2)}:1`);
    }
  } finally { await pagina.close(); }
});

for (const edicion of ['campana', 'comercial']) {
  test(`${edicion}: en móvil el HUD cabe entero y permite abrir el simulador`, { timeout: 60000 }, async () => {
    const pagina = await abrir(edicion, { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
    try {
      await botonVisor(pagina, edicion).tap();
      const simular = pagina.getByRole('button', { name: 'Simular Visor VR' });
      await simular.waitFor();
      const cabeTitulo = await pagina.locator('.titulo').evaluate((titulo) => titulo.getBoundingClientRect().right <= innerWidth);
      assert.ok(cabeTitulo, 'el título cabe en la barra superior');
      // Los botones que no aplican al celular (p. ej. VR sin visor) se ocultan: solo cuentan los visibles.
      const controles = await pagina.locator('.acciones button').evaluateAll((botones) => botones.filter((boton) => boton.getClientRects().length > 0).map((boton) => {
        const { left, right, height } = boton.getBoundingClientRect();
        return { texto: boton.textContent, cabe: left >= 0 && right <= innerWidth && height >= 40 };
      }));
      assert.deepEqual(controles.filter(({ cabe }) => !cabe), []);
      await simular.tap();
      await pagina.getByRole('button', { name: 'Salir de Simulación VR' }).waitFor();
    } finally { await pagina.close(); }
  });
}

test('abrir el visor normal después del Stand no vuelve a iniciar el recorrido', { timeout: 90000 }, async () => {
  const pagina = await abrir('campana', { viewport: { width: 640, height: 480 } });
  try {
    await pagina.getByRole('button', { name: 'Recorrido automático', exact: true }).press('Enter');
    const mas = pagina.getByRole('button', { name: 'Más opciones' });
    await mas.press('Enter');
    await pagina.getByRole('button', { name: 'Modo Stand', pressed: true }).waitFor();
    await pagina.getByRole('button', { name: '← Propuesta', exact: true }).press('Enter');
    await botonVisor(pagina, 'campana').press('Enter');
    await mas.press('Enter');
    assert.equal(await pagina.getByRole('button', { name: 'Maqueta', pressed: true }).count(), 1);
  } finally { await pagina.close(); }
});

const marcadorCamara = (pagina) => pagina.locator('.planta svg g[transform^="translate("]:has(> circle)');

test('pasar de Stand a Maqueta conserva la posición del recorrido', { timeout: 60000 }, async () => {
  const pagina = await abrir('campana', { viewport: { width: 640, height: 480 } });
  try {
    const planta = pagina.getByRole('button', { name: 'Planta CAD', exact: true });
    const mas = pagina.getByRole('button', { name: 'Más opciones' });
    await botonVisor(pagina, 'campana').press('Enter');
    await planta.press('Enter');
    await marcadorCamara(pagina).waitFor();
    await pagina.getByRole('button', { name: '← Propuesta', exact: true }).press('Enter');
    await pagina.getByRole('button', { name: 'Recorrido automático', exact: true }).press('Enter');
    await planta.press('Enter');
    await mas.press('Enter');
    await pagina.getByRole('button', { name: 'Modo Stand', pressed: true }).waitFor();
    await pagina.getByRole('button', { name: 'Calidad reducida' }).press('Enter');
    const antes = await marcadorCamara(pagina).evaluate(async (el) => {
      const xInicial = el.transform.baseVal.getItem(0).matrix.e;
      let x, z;
      do {
        await new Promise(requestAnimationFrame);
        ({ e: x, f: z } = el.transform.baseVal.getItem(0).matrix);
      } while (Math.abs(x - xInicial) < 0.1 || Math.hypot(x - 20, z - 6.5) < 8);
      document.querySelector('.mas button[title="Vista orbital"]').click();
      return [x, z];
    });
    await pagina.getByRole('button', { name: 'Maqueta', exact: true, pressed: true }).waitFor();
    const despues = await marcadorCamara(pagina).evaluate(async (el) => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      const { e, f } = el.transform.baseVal.getItem(0).matrix;
      return [e, f];
    });
    assert.ok(Math.hypot(despues[0] - antes[0], despues[1] - antes[1]) < 6,
      `La cámara saltó de ${antes} a ${despues}`);
  } finally { await pagina.close(); }
});

test('reabrir el visor normal no comparte la parada de la visita anterior', { timeout: 60000 }, async () => {
  const pagina = await abrir('campana', { viewport: { width: 640, height: 480 } });
  try {
    const nodo = pagina.getByRole('button', { name: /Nodo Educativo/ });
    const mas = pagina.getByRole('button', { name: 'Más opciones' });
    const planta = pagina.getByRole('button', { name: 'Planta CAD', exact: true });
    const enlace = pagina.getByRole('textbox', { name: 'Enlace a la vista seleccionada' });
    await botonVisor(pagina, 'campana').press('Enter');
    await mas.press('Enter');
    await pagina.getByRole('button', { name: 'Calidad reducida' }).press('Enter');
    await nodo.press('Enter');
    await pagina.getByRole('button', { name: 'Peatón 1:1', pressed: true }).waitFor();
    assert.equal(new URL(await enlace.inputValue()).searchParams.get('vista'), 'refugio');

    await pagina.getByRole('button', { name: '← Propuesta', exact: true }).press('Enter');
    await botonVisor(pagina, 'campana').press('Enter');
    await mas.press('Enter');
    await pagina.getByRole('button', { name: 'Maqueta', pressed: true }).waitFor();
    assert.equal(await nodo.getAttribute('aria-pressed'), 'false');
    assert.equal(await enlace.count(), 0);

    await planta.press('Enter');
    await marcadorCamara(pagina).evaluate(async (el) => {
      while (true) {
        const { e, f } = el.transform.baseVal.getItem(0).matrix;
        if (Math.hypot(e - 20, f - 6.5) < 0.1) return;
        await new Promise(requestAnimationFrame);
      }
    });
    await pagina.getByRole('button', { name: /Vista Aérea/ }).press('Enter');
    assert.equal(new URL(await enlace.inputValue()).searchParams.get('vista'), 'nodo');
  } finally { await pagina.close(); }
});

test('los paneles del visor respetan la preferencia de movimiento reducido', { timeout: 60000 }, async () => {
  const pagina = await abrir('campana', { reducedMotion: 'reduce', viewport: { width: 640, height: 480 } });
  try {
    await botonVisor(pagina, 'campana').press('Enter');
    await pagina.getByRole('button', { name: 'Más opciones' }).press('Enter');
    const panel = pagina.locator('.mas');
    assert.equal(await panel.evaluate((el) => getComputedStyle(el).animationName), 'none');
  } finally { await pagina.close(); }
});
