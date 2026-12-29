import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { preview } from 'vite';

const servidores = [];
let browser;
const base = {};
const abrirNavegador = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

before(async () => {
  for (const [edicion, mode] of [['comercial', undefined], ['campana', 'campana']]) {
    const servidor = await preview({ mode, preview: { port: 0 } });
    servidores.push(servidor);
    base[edicion] = 'http://127.0.0.1:' + servidor.httpServer.address().port;
  }
  browser = await abrirNavegador();
});

after(async () => {
  try { await browser?.close(); } finally { await Promise.all(servidores.map((s) => s.close())); }
});

async function abrir(url, xr, opciones, navegador = browser) {
  const pagina = await navegador.newPage(opciones);
  await pagina.addInitScript((modos) => {
    Object.defineProperty(navigator, 'xr', { configurable: true, value: {
      isSessionSupported: async (modo) => modos.includes(modo), addEventListener() {}, removeEventListener() {},
      requestSession: async (modo) => { window.pedida = modo; throw new Error('sin visor'); },
    } });
  }, xr);
  await pagina.goto(url, { waitUntil: 'domcontentloaded' });
  return pagina;
}

for (const edicion of ['comercial', 'campana']) {
  test(`${edicion}: /lentes sin soporte inmersivo ofrece las alternativas del celular y no baja el 3D`, { timeout: 60000 }, async () => {
    const pagina = await abrir(`${base[edicion]}/lentes/`, []);
    try {
      await pagina.getByRole('link', { name: /Foto 360/ }).waitFor();
      assert.match(pagina.url(), /\/\?view=lentes$/);
      assert.match(await pagina.getByRole('link', { name: /Maqueta en tu mesa/ }).getAttribute('href'), /ar\/$/);
      assert.equal(await pagina.locator('canvas').count(), 0);
      assert.equal(await pagina.getByRole('button', { name: /Caminar por la parada/ }).count(), 0);
    } finally { await pagina.close(); }
  });
}

test('un teléfono que dice admitir VR recibe las alternativas del celular', { timeout: 60000 }, async () => {
  const pagina = await abrir(`${base.campana}/?view=lentes`, ['immersive-vr', 'immersive-ar'], {
    userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  });
  try {
    await pagina.getByRole('link', { name: /Foto 360/ }).waitFor();
    assert.equal(await pagina.locator('canvas').count(), 0);
  } finally { await pagina.close(); }
});

test('en los lentes se habilitan las entradas cuando la escena termina de prepararse', { timeout: 120000 }, async () => {
  const pagina = await abrir(`${base.campana}/?view=lentes`, ['immersive-vr', 'immersive-ar'], {
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/40.0 Chrome/138.0.0.0 Mobile VR Safari/537.36',
  });
  try {
    const caminar = pagina.getByRole('button', { name: /Caminar por la parada/ });
    await caminar.waitFor();
    assert.equal(await caminar.isDisabled(), true);
    await pagina.getByText('Todo listo').waitFor({ timeout: 100000 });
    for (const nombre of [/Caminar por la parada/, /Maqueta sobre la mesa/, /La parada en tu lugar/]) {
      assert.equal(await pagina.getByRole('button', { name: nombre }).isEnabled(), true);
    }
  } finally { await pagina.close(); }
});

// Navegador propio: en GitHub, el que dibujó la escena completa tarda unos 50 s en vaciar su cola gráfica (por software) y
// frena a la página siguiente; con uno nuevo la foto responde en 1 s.
test('la foto 360° pide la sesión inmersiva al tocar su botón', { timeout: 60000 }, async () => {
  const propio = await abrirNavegador();
  try {
    const pagina = await abrir(`${base.campana}/?view=render`, ['immersive-vr'], undefined, propio);
    await pagina.getByRole('button', { name: /Ver en los anteojos/ }).click();
    await pagina.waitForFunction(() => window.pedida === 'immersive-vr');
  } finally { await propio.close(); }
});
