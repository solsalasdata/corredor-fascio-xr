// Baja texturas fotográficas CC0 de Poly Haven y las deja listas en public/tex/ (WebP, 1024 px y 512 px para celular).
// Uso: node scripts/texturas.mjs   (detrás de un proxy: NODE_USE_ENV_PROXY=1 node scripts/texturas.mjs)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const CDN = 'https://dl.polyhaven.org/file/ph-assets';
const destino = resolve(import.meta.dirname, '../public/tex');
const temporal = join(tmpdir(), 'fascio-texturas');

/**
 * clave → foto de origen, lado real en metros y color medio buscado (la foto conserva su detalle; solo se corrige el tono
 * para respetar la paleta del proyecto). `sat`: saturación previa. `parejo`: radio (px) con el que se quitan manchas grandes que delatan la repetición.
 * `contraste`: exponente > 1 marca más las juntas.
 */
const SUPERFICIES = {
  asfalto: { foto: 'asphalt_04', metros: 4, media: [62, 63, 66], sat: 0.4, parejo: 70 },
  hormigon: { foto: 'granular_concrete', metros: 2.4, media: [158, 155, 149], sat: 0.4 },
  'vereda-nueva': { foto: 'concrete_pavement', metros: 1.8, media: [158, 153, 145], sat: 0.6, contraste: 2 },
  'vereda-vieja': { foto: 'square_tiles', metros: 2.4, media: [128, 123, 115], sat: 0.7, parejo: 34 },
  madera: { foto: 'oak_wood_planks', metros: 1.2, media: [150, 92, 54], sat: 1.1 },
  ladrillo: { foto: 'red_brick_03', metros: 1, media: [146, 88, 68] },
  piedra: { foto: 'stone_embedded_concrete', metros: 2, media: [146, 134, 118], sat: 0.45 },
  corteza: { foto: 'bark_platanus', metros: 1.5, media: [112, 99, 86], sat: 0.8 },
  revoque: { foto: 'plastered_wall_04', metros: 3.2, media: [214, 211, 205], sat: 0.3, parejo: 90 },
  teja: { foto: 'clay_roof_tiles_02', metros: 2, media: [138, 84, 62], sat: 0.8 },
  pasto: { foto: 'leafy_grass', metros: 2, media: [98, 112, 56] },
};

async function bajar(ruta) {
  const local = join(temporal, ruta.replaceAll('/', '_'));
  if (!existsSync(local)) {
    const r = await fetch(`${CDN}/${ruta}`);
    if (!r.ok) throw new Error(`${r.status} ${ruta}`);
    await writeFile(local, Buffer.from(await r.arrayBuffer()));
  }
  return readFile(local);
}

async function superficie(clave, { foto, media, sat = 1, parejo, contraste = 1 }) {
  const [difusa, normal] = await Promise.all(['diff', 'nor_gl'].map((t) => bajar(`Textures/jpg/1k/${foto}/${foto}_${t}_1k.jpg`)));
  const { data, info } = await sharp(difusa).modulate({ saturation: sat }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: w, height: h, channels: c } = info;
  // Versión muy borrosa (con los bordes en mosaico) para emparejar manchas grandes.
  let suave = null;
  if (parejo) {
    const mosaico = await sharp(data, { raw: info }).extend({ top: 256, bottom: 256, left: 256, right: 256, extendWith: 'repeat' }).png().toBuffer();
    suave = await sharp(mosaico).blur(parejo).extract({ left: 256, top: 256, width: w, height: h }).removeAlpha().raw().toBuffer();
  }
  const suma = [0, 0, 0];
  for (let i = 0; i < data.length; i += c) for (let k = 0; k < 3; k++) suma[k] += data[i + k];
  const prom = suma.map((s) => s / (w * h));
  const salida = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += c) for (let k = 0; k < 3; k++) {
    const base = suave ? prom[k] * 0.25 + suave[i + k] * 0.75 : prom[k];
    salida[i + k] = Math.min(255, Math.max(0, Math.round((data[i + k] / base) ** contraste * media[k])));
  }
  const color = sharp(salida, { raw: info });
  await Promise.all([
    color.clone().resize(1024).webp({ quality: 80 }).toFile(join(destino, `${clave}-color.webp`)),
    color.clone().resize(512).webp({ quality: 76 }).toFile(join(destino, `${clave}-color-512.webp`)),
    sharp(normal).resize(512).webp({ quality: 82 }).toFile(join(destino, `${clave}-normal.webp`)),
    sharp(normal).resize(256).webp({ quality: 80 }).toFile(join(destino, `${clave}-normal-512.webp`)),
  ]);
}

/** Recortes de cada hoja en el atlas de 1024 px de `island_tree_01`: x, y, ancho, alto. */
const HOJAS = [[14, 20, 138, 372], [160, 20, 188, 384], [358, 20, 140, 384], [520, 38, 146, 370], [694, 20, 146, 390], [10, 636, 180, 380], [208, 586, 158, 430], [424, 620, 158, 390]];

/** Ramillete para las copas: ramitas con cientos de hojas fotografiadas y fondo transparente (mismo formato que `texRamillete`). */
async function ramilletes() {
  const [difusa, alfa] = await Promise.all([
    bajar('Models/jpg/1k/island_tree_01/island_tree_01_leaves_diff_1k.jpg'),
    bajar('Models/png/1k/island_tree_01/island_tree_01_leaves_alpha_1k.png'),
  ]);
  const [rgb, mascara] = await Promise.all([difusa, alfa].map((f) => sharp(f).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true })));
  const rgba = Buffer.alloc(1024 * 1024 * 4);
  for (let i = 0; i < 1024 * 1024; i++) {
    for (let k = 0; k < 3; k++) rgba[i * 4 + k] = rgb.data[i * rgb.info.channels + k];
    rgba[i * 4 + 3] = mascara.data[i * mascara.info.channels];
  }
  const atlas = await sharp(rgba, { raw: { width: 1024, height: 1024, channels: 4 } }).png().toBuffer();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [clave, n, tono] of [['verde', 900, 'saturate(.9) brightness(1.55)'], ['seco', 260, 'sepia(.5) saturate(.8) brightness(1.5)']]) {
      const url = await page.evaluate(async ({ src, HOJAS, n, tono }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        let a = 1234;
        const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const c = document.createElement('canvas');
        c.width = c.height = 1024;
        const x = c.getContext('2d');
        const ramitas = Array.from({ length: 11 }, () => ({ x: 512 + (r() - 0.5) * 120, y: 1012, a: -Math.PI / 2 + (r() - 0.5) * 2.3, l: 420 + r() * 440 }));
        x.lineCap = 'round';
        x.strokeStyle = '#54452f';
        for (const t of ramitas) {
          x.lineWidth = 5;
          x.beginPath(); x.moveTo(t.x, t.y); x.lineTo(t.x + Math.cos(t.a) * t.l, t.y + Math.sin(t.a) * t.l); x.stroke();
        }
        const lista = Array.from({ length: n }, () => ({ t: ramitas[Math.floor(r() * ramitas.length)], s: 0.2 + r() * 0.8 })).sort((p, q) => p.s - q.s);
        for (const { t, s } of lista) {
          const px = t.x + Math.cos(t.a) * t.l * s + (r() - 0.5) * 130 * (0.4 + s), py = t.y + Math.sin(t.a) * t.l * s + (r() - 0.5) * 130 * (0.4 + s);
          const alto = 62 + r() * 34;
          if (px < 90 || px > 934 || py < 90 || py > 960) continue;
          const [hx, hy, hw, hh] = HOJAS[Math.floor(r() * HOJAS.length)];
          x.save();
          x.translate(px, py);
          x.rotate(t.a + Math.PI / 2 + (r() - 0.5) * 2.4);
          x.scale(0.65 + r() * 0.5, 1);
          // las de adentro del ramillete van en sombra
          x.filter = `${tono} brightness(${(0.6 + s * 0.4 + r() * 0.2).toFixed(2)})`;
          x.drawImage(img, hx, hy, hw, hh, -(alto * hw) / hh / 2, -alto, (alto * hw) / hh, alto);
          x.restore();
        }
        return c.toDataURL('image/png');
      }, { src: `data:image/png;base64,${atlas.toString('base64')}`, HOJAS, n, tono });
      const png = Buffer.from(url.split(',')[1], 'base64');
      await sharp(png).webp({ quality: 80, alphaQuality: 90 }).toFile(join(destino, `ramillete-${clave}-color.webp`));
      await sharp(png).resize(512).webp({ quality: 78, alphaQuality: 90 }).toFile(join(destino, `ramillete-${clave}-color-512.webp`));
    }
  } finally {
    await browser.close();
  }
}

await Promise.all([mkdir(destino, { recursive: true }), mkdir(temporal, { recursive: true })]);
await Promise.all(Object.entries(SUPERFICIES).map(([k, v]) => superficie(k, v)));
await ramilletes();
await writeFile(join(destino, 'LICENCIAS.md'), `# Texturas fotográficas

Todas son de [Poly Haven](https://polyhaven.com/license), licencia **CC0** (uso libre, sin atribución obligatoria).
Se generan con \`node scripts/texturas.mjs\`; el tono se corrigió para respetar la paleta del proyecto.

| Archivo | Original | Lado real |
|---|---|---|
${Object.entries(SUPERFICIES).map(([k, v]) => `| ${k} | [${v.foto}](https://polyhaven.com/a/${v.foto}) | ${v.metros} m |`).join('\n')}
| ramillete-verde, ramillete-seco | hojas de [island_tree_01](https://polyhaven.com/a/island_tree_01) | — |
`);
console.log('✓ public/tex/');
