import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { generarQR } from '../scripts/generar-qr.mjs';
import { urlEdicion } from '../scripts/publicacion.mjs';

test('campaña no hereda la URL comercial', () => {
  assert.equal(urlEdicion('campana', {}), null);
  assert.equal(urlEdicion('comercial', {}).href, 'https://corredor-fascio-xr.vercel.app/');
});

test('cada edición resuelve AR bajo su propia subruta', () => {
  const env = {
    CAMPANA_URL: 'https://ejemplo.test/publica/fascio',
    COMERCIAL_URL: 'https://ejemplo.test/comercial/fascio/',
  };
  assert.equal(new URL('ar/', urlEdicion('campana', env)).href, 'https://ejemplo.test/publica/fascio/ar/');
  assert.equal(new URL('ar/', urlEdicion('comercial', env)).href, 'https://ejemplo.test/comercial/fascio/ar/');
});

test('rechaza URLs incompatibles con la publicación de AR', () => {
  for (const CAMPANA_URL of ['http://ejemplo.test/', 'https://a:b@ejemplo.test/', 'https://ejemplo.test/?x=1']) {
    assert.throws(() => urlEdicion('campana', { CAMPANA_URL }), /HTTPS/);
  }
});

test('los metadatos sociales corresponden a la edición y no heredan su URL', async () => {
  const plantilla = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const [modo, edicion, contenido] of [
    ['development', 'comercial', /Corredor Av\. Fascio/],
    ['campana', 'campana', /Una nueva Av\. Fascio/],
  ]) {
    const server = await createServer({ mode: modo, server: { middlewareMode: true, ws: false }, logLevel: 'silent' });
    try {
      const html = await server.transformIndexHtml('/index.html', plantilla);
      const og = (clave) => html.match(new RegExp(`property="og:${clave}" content="([^"]+)"`))?.[1];
      const url = urlEdicion(edicion);
      assert.match(og('title'), contenido);
      assert.equal(og('description'), html.match(/name="description" content="([^"]+)"/)?.[1]);
      assert.match(html, /name="author" content="Sol Brenda Salas"/);
      assert.equal(og('url'), url?.href);
      assert.equal(og('image'), url ? new URL('img/campana/portada.webp', url).href : undefined);
      assert.equal(html.match(/rel="canonical" href="([^"]+)"/)?.[1], url?.href);
    } finally { await server.close(); }
  }
});

test('generar el QR de campaña no sobrescribe los archivos comerciales', async () => {
  const carpeta = await mkdtemp(join(tmpdir(), 'fascio-qr-'));
  try {
    await generarQR('https://comercial.example/ar/', carpeta, 'comercial');
    const comercial = await readFile(join(carpeta, 'qr-ar-comercial.svg'), 'utf8');
    assert.match(await readFile(join(carpeta, 'cartel-parada-comercial.svg'), 'utf8'), /PROPUESTA DE SOL BRENDA SALAS/);
    await generarQR('https://campana.example/ar/', carpeta, 'campana');
    assert.deepEqual((await readdir(carpeta)).sort(), [
      'cartel-parada-campana.svg', 'cartel-parada-comercial.svg', 'qr-ar-campana.svg', 'qr-ar-comercial.svg',
    ]);
    assert.equal(await readFile(join(carpeta, 'qr-ar-comercial.svg'), 'utf8'), comercial);
    assert.notEqual(await readFile(join(carpeta, 'qr-ar-campana.svg'), 'utf8'), comercial);
  } finally { await rm(carpeta, { recursive: true, force: true }); }
});

test('dev:campana muestra solo el QR de campaña cuando existe', async () => {
  const root = await mkdtemp(join(tmpdir(), 'fascio-vite-'));
  const publicAR = join(root, 'public', 'ar');
  const configFile = fileURLToPath(new URL('../vite.config.ts', import.meta.url));
  let server;
  try {
    await mkdir(publicAR, { recursive: true });
    await copyFile(new URL('../public/ar/index.html', import.meta.url), join(publicAR, 'index.html'));
    await generarQR('https://comercial.example/ar/', publicAR, 'comercial');
    server = await createServer({ root, configFile, mode: 'campana', logLevel: 'silent', server: { port: 0 } });
    await server.listen();
    assert.equal(server.httpServer.address().address, '127.0.0.1');
    const base = `http://127.0.0.1:${server.httpServer.address().port}`;
    const manifiesto = await readFile(new URL('../src/ar/manifiesto.json', import.meta.url), 'utf8');
    const respuestaAR = await fetch(base + '/ar/manifiesto.json');
    assert.equal(respuestaAR.status, 200);
    assert.equal(await respuestaAR.text(), manifiesto);
    const cargar = async (ruta) => {
      const respuesta = await fetch(base + ruta);
      assert.equal(respuesta.status, 200);
      return respuesta.text();
    };
    assert.doesNotMatch(await cargar('/ar/?estado=actual'), /qr-ar-(?:campana|comercial)\.svg/);
    await generarQR('https://campana.example/ar/', publicAR, 'campana');
    const html = await cargar('/ar/index.html');
    assert.match(html, /src="\.\/qr-ar-campana\.svg"/);
    assert.doesNotMatch(html, /qr-ar-comercial\.svg/);
  } finally {
    await server?.close();
    await rm(root, { recursive: true, force: true });
  }
});
