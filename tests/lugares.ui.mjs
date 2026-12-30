import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

/** Lugares que se eligen, deslizador de día a noche y fotos 360° encadenadas. */
const servidores = [];
const base = {};
const abrirNavegador = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

before(async () => {
  for (const [edicion, mode] of [['comercial', undefined], ['campana', 'campana']]) {
    const servidor = await preview({ mode, preview: { port: 0 } });
    servidores.push(servidor);
    base[edicion] = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  }
});
after(() => Promise.all(servidores.map((s) => s.close())));

/** Navegador propio por prueba: por software, la cola gráfica de una página frena a la siguiente. */
async function conPagina(url, opciones, fn) {
  const navegador = await abrirNavegador();
  try {
    const pagina = await navegador.newPage(opciones);
    await pagina.route('https://fonts.googleapis.com/**', (ruta) => ruta.fulfill({ contentType: 'text/css', body: '' }));
    await pagina.goto(url, { waitUntil: 'domcontentloaded' });
    await fn(pagina);
  } finally { await navegador.close(); }
}

const fotoLista = (pagina) => pagina.locator('.vr360-marcas[data-lista="true"]').waitFor();

test('las fotos 360° se encadenan con sus marcas y el enlace sigue al punto', { timeout: 60000 }, () =>
  conPagina(`${base.campana}/?view=render&toma=360`, { viewport: { width: 1280, height: 720 } }, async (pagina) => {
    await fotoLista(pagina);
    assert.equal(new URL(pagina.url()).searchParams.get('toma'), 'parada'); // enlaces viejos
    await pagina.getByRole('button', { name: 'Ir a Ascensor Urbano 2' }).click();
    await pagina.waitForURL(/toma=ascensor/);
    await fotoLista(pagina);
    assert.equal(await pagina.getByRole('button', { name: 'Ascensor', exact: true }).getAttribute('aria-pressed'), 'true');
    await pagina.getByRole('button', { name: 'Cuadra 900', exact: true }).click();
    await pagina.waitForURL(/toma=cuadra-900/);
  }));

test('la versión nocturna de la foto se baja recién al mover el deslizador', { timeout: 60000 }, () =>
  conPagina(`${base.comercial}/?view=render`, { viewport: { width: 1280, height: 720 } }, async (pagina) => {
    const bajadas = [];
    pagina.on('request', (r) => bajadas.push(r.url()));
    await fotoLista(pagina);
    assert.equal(bajadas.some((u) => u.includes('-noche')), false);
    const noche = pagina.waitForResponse(/360-parada-noche\.webp$/);
    await pagina.getByLabel('De día a noche').fill('1');
    assert.equal((await noche).ok(), true);
  }));

for (const edicion of ['comercial', 'campana']) {
  test(`${edicion}: la portada pasa de día a noche`, { timeout: 30000 }, () =>
    conPagina(`${base[edicion]}/?intro=0`, { viewport: { width: 1440, height: 810 } }, async (pagina) => {
      assert.equal(await pagina.locator('.pdn-noche').count(), 0);
      await pagina.getByLabel('Ver la avenida de día o de noche').fill('1');
      await pagina.waitForFunction(() => { const i = document.querySelector('.pdn-noche img'); return i?.complete && i.naturalWidth > 0; });
      assert.equal(await pagina.locator('.pdn-noche').evaluate((e) => getComputedStyle(e).opacity), '1');
    }));
}

test('elegir una casa muestra su ficha, pasa a la vecina y abre la foto 360° cercana', { timeout: 150000 }, () =>
  conPagina(`${base.campana}/?view=3d&intro=0`, { viewport: { width: 900, height: 600 } }, async (pagina) => {
    pagina.setDefaultTimeout(100000);
    await pagina.getByRole('button', { name: 'Lugares', exact: true }).click();
    await pagina.getByRole('button', { name: '1042', exact: true }).click();
    await pagina.getByRole('region', { name: 'Av. Fascio 1042' }).waitFor();
    await pagina.getByRole('button', { name: '1054 →' }).click();
    const ficha = pagina.getByRole('region', { name: 'Av. Fascio 1054' });
    await ficha.waitFor();
    await ficha.getByRole('button', { name: 'Foto 360° cercana' }).click();
    await pagina.waitForURL(/view=render.*toma=cuadra-1000/);
  }));

test('el deslizador del visor cambia la hora y «Nublado» queda aparte', { timeout: 150000 }, () =>
  conPagina(`${base.comercial}/?view=3d&luz=noche`, { viewport: { width: 900, height: 600 } }, async (pagina) => {
    pagina.setDefaultTimeout(100000);
    await pagina.getByRole('button', { name: 'Día y noche' }).click();
    const hora = pagina.getByLabel('Hora del día');
    assert.equal(await hora.inputValue(), '1');
    await hora.fill('0');
    assert.equal(await hora.getAttribute('aria-valuetext'), '13:00 h');
    const nublado = pagina.getByRole('button', { name: 'Nublado' });
    await nublado.click();
    assert.equal(await nublado.getAttribute('aria-pressed'), 'true');
  }));
