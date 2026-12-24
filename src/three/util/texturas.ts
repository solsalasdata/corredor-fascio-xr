import * as THREE from 'three';
import { aleatorio } from './geometria';

type Dibujo = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

export function lienzo(w: number, h: number, dibujo: Dibujo): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  dibujo(c.getContext('2d')!, w, h);
  return c;
}

export function textura(c: HTMLCanvasElement, color = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function granos(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, semilla: number, tono: (r: () => number) => string, tam = 2) {
  const r = aleatorio(semilla);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = tono(r);
    const s = 0.5 + r() * tam;
    ctx.fillRect(r() * w, r() * h, s, s);
  }
}

const gris = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

// ───────────────────────────── Asfalto ─────────────────────────────
export function texAsfalto(rojizo = false) {
  const base = rojizo ? '#7a3a33' : '#2E3238';
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    granos(ctx, w, h, 30000, rojizo ? 7 : 3, (r) => (rojizo ? `rgba(${120 + r() * 60},${50 + r() * 30},${45 + r() * 25},0.55)` : `rgba(${30 + r() * 70},${34 + r() * 70},${40 + r() * 72},0.5)`));
    // huellas de rodadura: dos bandas apenas pulidas a lo largo del carril (eje X de la textura)
    for (const y of [0.3, 0.7]) {
      const g = ctx.createLinearGradient(0, (y - 0.11) * h, 0, (y + 0.11) * h);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, 'rgba(10,12,14,0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, (y - 0.11) * h, w, 0.22 * h);
    }
    const r = aleatorio(11);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = gris(rojizo ? 0 : 20, 0.08);
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, 30 + r() * 80, 20 + r() * 50, r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const bump = lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = gris(128);
    ctx.fillRect(0, 0, w, h);
    granos(ctx, w, h, 9000, 5, (r) => gris(60 + r() * 160));
  });
  return { map: textura(color), bumpMap: textura(bump, false) };
}

// ───────────────────────────── Hormigón ─────────────────────────────
export function texHormigon(tono = 168) {
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = gris(tono);
    ctx.fillRect(0, 0, w, h);
    const r = aleatorio(21);
    // manchas de humedad y desgaste
    for (let i = 0; i < 40; i++) {
      const x = r() * w, y = r() * h, rad = 30 + r() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, r() < 0.6 ? 'rgba(40,38,34,0.16)' : 'rgba(255,250,240,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    granos(ctx, w, h, 22000, 21, (rr) => gris(tono - 34 + rr() * 68, 0.35));
    // fisuras finas
    ctx.strokeStyle = 'rgba(35,33,30,0.35)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      let x = r() * w, y = r() * h;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 9; k++) { x += (r() - 0.5) * 46; y += (r() - 0.3) * 30; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
  const bump = lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = gris(128);
    ctx.fillRect(0, 0, w, h);
    granos(ctx, w, h, 14000, 22, (rr) => gris(70 + rr() * 120, 0.5), 2);
  });
  return { map: textura(color), bumpMap: textura(bump, false) };
}

/** Revoque: relieve de grano fino y fisuras para muros y medianeras (se tiñe con el color del frente). */
export function texRevoque() {
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#f2f0ec';
    ctx.fillRect(0, 0, w, h);
    const r = aleatorio(77);
    for (let i = 0; i < 50; i++) {
      const x = r() * w, y = r() * h, rad = 40 + r() * 100;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, r() < 0.7 ? 'rgba(70,60,48,0.13)' : 'rgba(255,255,255,0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // chorreaduras verticales
    for (let i = 0; i < 26; i++) {
      const x = r() * w, y = r() * h * 0.6, l = 60 + r() * 200;
      const g = ctx.createLinearGradient(0, y, 0, y + l);
      g.addColorStop(0, 'rgba(50,45,38,0.16)');
      g.addColorStop(1, 'rgba(50,45,38,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, 3 + r() * 9, l);
    }
    granos(ctx, w, h, 16000, 78, (rr) => `rgba(${rr() < 0.5 ? 40 : 255},${rr() < 0.5 ? 38 : 255},${rr() < 0.5 ? 34 : 250},${rr() * 0.1})`);
  });
  const bump = lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = gris(128);
    ctx.fillRect(0, 0, w, h);
    granos(ctx, w, h, 16000, 79, (rr) => gris(60 + rr() * 140, 0.45), 2);
  });
  return { map: textura(color), bumpMap: textura(bump, false) };
}

// ───────────────────────────── Veredas ─────────────────────────────
/** Vereda existente: baldosa calcárea 40×40 gastada con roturas (textura = 1.2 m). */
export function texVeredaVieja() {
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#9d988f';
    ctx.fillRect(0, 0, w, h);
    const r = aleatorio(31);
    const n = 3;
    const s = w / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = 135 + r() * 30;
        ctx.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
        ctx.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
        // vainillas típicas de baldosa
        ctx.fillStyle = 'rgba(80,75,70,0.18)';
        for (let k = 1; k < 6; k++) ctx.fillRect(i * s + 3, j * s + (k * s) / 6, s - 6, 4);
        if (r() < 0.35) {
          ctx.strokeStyle = 'rgba(40,38,35,0.7)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          let x = i * s + r() * s, y = j * s;
          ctx.moveTo(x, y);
          for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += s / 6; ctx.lineTo(x, y); }
          ctx.stroke();
        }
        if (r() < 0.15) {
          ctx.fillStyle = '#6f6a62';
          ctx.fillRect(i * s + 10 + r() * 40, j * s + 10 + r() * 40, 50 + r() * 60, 40 + r() * 60);
        }
      }
    granos(ctx, w, h, 9000, 33, (rr) => `rgba(60,55,50,${rr() * 0.25})`);
  });
  const bump = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = gris(165);
    ctx.fillRect(0, 0, w, h);
    const r = aleatorio(35);
    const s = w / 3;
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        // baldosas levemente desniveladas entre sí
        ctx.fillStyle = gris(140 + r() * 50);
        ctx.fillRect(i * s, j * s, s, s);
        ctx.fillStyle = gris(105);
        for (let k = 1; k < 6; k++) ctx.fillRect(i * s + 3, j * s + (k * s) / 6, s - 6, 4);
      }
    granos(ctx, w, h, 12000, 36, (rr) => gris(80 + rr() * 120, 0.35), 2);
    ctx.fillStyle = gris(25);
    for (let i = 0; i <= 3; i++) { ctx.fillRect((i * w) / 3 - 3, 0, 6, h); ctx.fillRect(0, (i * h) / 3 - 3, w, 6); }
  });
  return { map: textura(color), bumpMap: textura(bump, false) };
}

/** Vereda nueva: adoquín de granito claro 60×30 en traba (textura = 1.2 m). */
export function texVeredaNueva() {
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#8e8a84';
    ctx.fillRect(0, 0, w, h);
    const r = aleatorio(41);
    const fil = 4, col = 2;
    const fh = h / fil, cw = w / col;
    for (let j = 0; j < fil; j++)
      for (let i = -1; i <= col; i++) {
        const off = j % 2 ? cw / 2 : 0;
        const v = 196 + r() * 22;
        ctx.fillStyle = `rgb(${v},${v - 5},${v - 12})`;
        ctx.fillRect(i * cw + off + 2, j * fh + 2, cw - 4, fh - 4);
      }
    granos(ctx, w, h, 16000, 43, (rr) => gris(150 + rr() * 80, 0.35), 1.5);
  });
  const bump = lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = gris(170);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = gris(60);
    const fh = h / 4, cw = w / 2;
    for (let j = 0; j < 4; j++) {
      ctx.fillRect(0, j * fh - 1, w, 2);
      const off = j % 2 ? cw / 2 : 0;
      for (let i = -1; i <= 2; i++) ctx.fillRect(i * cw + off - 1, j * fh, 2, fh);
    }
  });
  return { map: textura(color), bumpMap: textura(bump, false) };
}

/** Baldosa podotáctil: 'guia' (barras) o 'alerta' (botones). Textura = 0.4 m. */
export function texPodotactil(tipo: 'guia' | 'alerta') {
  const dibujar = (ctx: CanvasRenderingContext2D, w: number, h: number, relieve: boolean) => {
    ctx.fillStyle = relieve ? gris(60) : '#d9a90f';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = relieve ? gris(230) : '#f0bf1c';
    if (tipo === 'guia') {
      for (let i = 0; i < 4; i++) ctx.fillRect(6, i * (h / 4) + h / 16, w - 12, h / 8);
    } else {
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < 5; j++) {
          ctx.beginPath();
          ctx.arc((i + 0.5) * (w / 5), (j + 0.5) * (h / 5), w / 16, 0, Math.PI * 2);
          ctx.fill();
        }
    }
    ctx.strokeStyle = relieve ? gris(20) : 'rgba(90,70,0,0.6)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, w, h);
  };
  return {
    map: textura(lienzo(128, 128, (c, w, h) => dibujar(c, w, h, false))),
    bumpMap: textura(lienzo(128, 128, (c, w, h) => dibujar(c, w, h, true)), false),
  };
}

// ───────────────────────────── Otros ─────────────────────────────
export function texPanelSolar() {
  const color = lienzo(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#23262d';
    ctx.fillRect(0, 0, w, h);
    const cx = 6, cy = 12;
    const cw = (w - 8) / cx, ch = (h - 8) / cy;
    for (let i = 0; i < cx; i++)
      for (let j = 0; j < cy; j++) {
        ctx.fillStyle = '#0f1a36';
        ctx.fillRect(4 + i * cw + 1, 4 + j * ch + 1, cw - 2, ch - 2);
        ctx.fillStyle = 'rgba(150,170,210,0.18)';
        ctx.fillRect(4 + i * cw + cw / 2 - 0.5, 4 + j * ch + 1, 1, ch - 2);
      }
  });
  return { map: textura(color) };
}

export function texMadera() {
  const color = lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8a5a35';
    ctx.fillRect(0, 0, w, h);
    const r = aleatorio(51);
    for (let y = 0; y < h; y += 2) {
      ctx.fillStyle = `rgba(${60 + r() * 50},${35 + r() * 25},${20 + r() * 10},${0.25 + r() * 0.3})`;
      ctx.fillRect(0, y + Math.sin(y * 0.15) * 2, w, 1 + r() * 2);
    }
  });
  return { map: textura(color) };
}

export function texFollaje(base: string, semilla: number) {
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    const c = new THREE.Color(base);
    const r = aleatorio(semilla);
    // manchas amplias de luz y sombra entre ramas
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = r() * h, rad = 30 + r() * 70, osc = r() < 0.55;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, osc ? 'rgba(8,22,6,0.3)' : 'rgba(190,215,120,0.14)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // hojas: pequeñas elipses orientadas al azar
    for (let i = 0; i < 9000; i++) {
      const k = 0.72 + r() * 0.5;
      ctx.fillStyle = `rgba(${Math.min(255, c.r * 255 * k)},${Math.min(255, c.g * 255 * k * 1.05)},${Math.min(255, c.b * 255 * k * 0.9)},0.8)`;
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, 2 + r() * 3.5, 1 + r() * 1.6, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const map = textura(color);
  map.repeat.set(7, 4);
  return { map };
}

/** Textura con texto pintado sobre el asfalto (ej. "SOLO BUS"). */
export function texTextoVial(texto: string, color = '#f4f1e8') {
  const c = lienzo(512, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = color;
    ctx.font = 'bold 150px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(0.62, 1.25);
    ctx.fillText(texto, 0, 0);
    ctx.restore();
  });
  const t = textura(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Nombre de calle pintado sobre el asfalto (blanco vial con desgaste). Devuelve textura y relación ancho/alto. */
export function texNombreVial(texto: string) {
  const h = 128;
  const med = document.createElement('canvas').getContext('2d')!;
  med.font = 'bold 96px Inter, Arial, sans-serif';
  const w = Math.ceil(med.measureText(texto).width * 0.8 + 40);
  const c = lienzo(w, h, (ctx) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#eeebe2';
    ctx.font = 'bold 96px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.save();
    ctx.translate(w / 2, h / 2 + 4);
    ctx.scale(0.8, 1.15);
    ctx.fillText(texto, 0, 0);
    ctx.restore();
    // Desgaste: picado fino y huellas de rodadura que borran parte de la pintura.
    const r = aleatorio(texto.length * 7 + 3);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < w * 3; i++) {
      ctx.fillStyle = `rgba(0,0,0,${0.25 + r() * 0.6})`;
      ctx.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 2);
    }
    for (const y of [h * 0.3, h * 0.7]) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(0, y - 9, w, 18);
    }
    ctx.globalCompositeOperation = 'source-over';
  });
  const t = textura(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8;
  return { t, aspecto: w / h };
}

/** Explanada de hormigón peinado (la del Ascensor Urbano). */
export function texHormigonPeinado() {
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#c6c2ba';
    ctx.fillRect(0, 0, w, h);
    granos(ctx, w, h, 14000, 55, (r) => `rgba(${120 + r() * 80},${118 + r() * 78},${112 + r() * 72},0.4)`, 2);
    ctx.strokeStyle = 'rgba(90,88,82,0.25)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath(); ctx.moveTo((i * w) / 8 + (aleatorio(i)() - 0.5) * 14, 0); ctx.lineTo((i * w) / 8, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (i * h) / 8); ctx.lineTo(w, (i * h) / 8 + (aleatorio(i + 9)() - 0.5) * 14); ctx.stroke();
    }
  });
  const bump = lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = gris(150);
    ctx.fillRect(0, 0, w, h);
    granos(ctx, w, h, 5000, 56, (r) => gris(90 + r() * 120), 3);
  });
  return { map: textura(color), bumpMap: textura(bump, false) };
}

/** Murete de piedra bola rústica con juntas (textura = 2 m). */
export function texPiedraBola() {
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#a89c8b';
    ctx.fillRect(0, 0, w, h);
    const r = aleatorio(63);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const cx = x * 64 + 32 + (r() - 0.5) * 10, cy = y * 64 + 32;
        const v = 140 + r() * 70;
        ctx.fillStyle = `rgb(${v},${v * 0.93},${v * 0.82})`;
        ctx.beginPath(); ctx.arc(cx, cy, 26 + r() * 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,250,240,0.15)';
        ctx.beginPath(); ctx.arc(cx - 6, cy - 8, 10, 0, Math.PI * 2); ctx.fill();
      }
    granos(ctx, w, h, 12000, 65, (r) => gris(90 + r() * 90, 0.35), 2);
  });
  const bump = lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = gris(120);
    ctx.fillRect(0, 0, w, h);
    const r = aleatorio(66);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const cx = x * 32 + 16, cy = y * 32 + 16;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, 15);
        g.addColorStop(0, gris(210));
        g.addColorStop(1, gris(80));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.fill();
      }
    void r;
  });
  return { map: textura(color), bumpMap: textura(bump, false) };
}

/** Ladrillo visto con juntas (textura = 1 m). */
export function texLadrilloVisto() {
  // Ladrillo visto de render de arquitectura: piezas rojizas con variación, bordes gastados y junta clara rehundida.
  const r = aleatorio(71);
  const filas = 8, cols = 4;
  const piezas: { x: number; y: number; w: number; h: number; v: number }[] = [];
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#b9ada0'; // mortero
    ctx.fillRect(0, 0, w, h);
    granos(ctx, w, h, 9000, 72, (rr) => gris(140 + rr() * 70, 0.5), 1.5);
    const bh = h / filas, bw = w / cols, j0 = 5;
    for (let j = 0; j < filas; j++)
      for (let i = -1; i <= cols; i++) {
        const off = j % 2 ? bw / 2 : 0;
        const x = i * bw + off + j0, y = j * bh + j0 * 0.8, pw = bw - j0 * 2, ph = bh - j0 * 1.6;
        const v = 0.78 + r() * 0.34;
        piezas.push({ x, y, w: pw, h: ph, v });
        ctx.fillStyle = `rgb(${Math.round(168 * v)},${Math.round(84 * v)},${Math.round(56 * v)})`;
        ctx.fillRect(x, y, pw, ph);
        // tostado desparejo de cada pieza
        const g = ctx.createLinearGradient(x, y, x + pw, y + ph);
        g.addColorStop(0, `rgba(60,20,10,${r() * 0.25})`);
        g.addColorStop(1, `rgba(230,150,110,${r() * 0.18})`);
        ctx.fillStyle = g;
        ctx.fillRect(x, y, pw, ph);
        // borde sombreado (canto)
        ctx.strokeStyle = 'rgba(50,20,12,0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, pw - 2, ph - 2);
      }
    granos(ctx, w, h, 16000, 73, (rr) => (rr() < 0.5 ? `rgba(70,30,18,${rr() * 0.35})` : `rgba(235,190,160,${rr() * 0.2})`), 2.2);
  });
  const bump = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = gris(60);
    ctx.fillRect(0, 0, w, h);
    for (const p of piezas) {
      ctx.fillStyle = gris(Math.round(170 + p.v * 40));
      ctx.fillRect(p.x, p.y, p.w, p.h);
    }
    granos(ctx, w, h, 12000, 74, (rr) => gris(rr() < 0.5 ? 90 : 230, 0.35), 2);
  });
  return { map: textura(color), bumpMap: textura(bump, false) };
}

/** Pasto ralo de talud (como el de la barranca): verdes desparejos, matas y tierra a la vista. Repite cada 6 m. */
export function texPasto(semilla = 51) {
  const r = aleatorio(semilla);
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#56732f';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = r() * w, y = r() * h, rad = 30 + r() * 90;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const k = r();
      g.addColorStop(0, k < 0.4 ? 'rgba(120,104,70,0.35)' : k < 0.7 ? 'rgba(40,58,26,0.35)' : 'rgba(130,140,80,0.3)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 42000; i++) {
      const x = r() * w, y = r() * h, l = 2 + r() * 7, a = -Math.PI / 2 + (r() - 0.5) * 1.2;
      const v = r();
      ctx.strokeStyle = v < 0.45 ? `rgba(${60 + r() * 30},${84 + r() * 30},${36 + r() * 16},0.8)` : v < 0.8 ? `rgba(${100 + r() * 40},${116 + r() * 30},${56 + r() * 20},0.7)` : `rgba(${140 + r() * 30},${128 + r() * 20},${84 + r() * 20},0.6)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
  });
  // relieve de matas: el mismo dibujo en gris marca las hojas de pasto con la luz rasante
  const bump = lienzo(256, 256, (ctx, w, h) => {
    ctx.fillStyle = gris(110);
    ctx.fillRect(0, 0, w, h);
    const rb = aleatorio(semilla + 1);
    for (let i = 0; i < 14000; i++) {
      const x = rb() * w, y = rb() * h, l = 1 + rb() * 4, a = -Math.PI / 2 + (rb() - 0.5) * 1.2;
      ctx.strokeStyle = gris(rb() < 0.6 ? 200 : 40, 0.7);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
  });
  const map = textura(color);
  return { map, bumpMap: textura(bump, false) };
}

/** Pintura vial termoplástica con uso: tono desparejo, manchas de neumático y polvo, saltaduras. */
export function texPinturaVial(semilla = 71) {
  const r = aleatorio(semilla);
  const color = lienzo(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {
      const x = r() * w, y = r() * h, rad = 12 + r() * 60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, `rgba(${90 + r() * 40},${88 + r() * 36},${80 + r() * 30},${0.12 + r() * 0.2})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // saltaduras que dejan ver el asfalto
    for (let i = 0; i < 350; i++) {
      ctx.fillStyle = `rgba(${50 + r() * 30},${50 + r() * 30},${52 + r() * 30},${0.5 + r() * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(r() * w, r() * h, 0.5 + r() * 1.8, 0.5 + r() * 1.4, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    granos(ctx, w, h, 14000, semilla + 1, (q) => gris(170 + q() * 80, 0.15), 2);
  });
  const map = textura(color);
  return { map };
}
