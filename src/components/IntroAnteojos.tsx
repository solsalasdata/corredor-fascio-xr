import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { propuestaConfig as cfg } from '../config/propuestaConfig';
import './intro-anteojos.css';

/*
 * Intro de la landing de campaña: la escena de Av. Fascio se ve primero "a través" de unos anteojos de
 * realidad aumentada. Sobre el render se superponen etiquetas tipo HUD (ancladas a la imagen, así se mueven
 * con el "giro de cabeza") y, al final, el visor se agranda hasta desaparecer y deja la portada a la vista.
 *
 * Sin dependencias ni recursos nuevos: SVG + CSS, y reutiliza la misma imagen de la portada (ya precargada).
 * Se muestra una vez por sesión, se salta con clic / toque / Esc y no aparece con "reducir movimiento".
 * `?intro=1` la fuerza (para probarla) y `?intro=0` la desactiva.
 */

const CLAVE = 'fascio-intro-anteojos';
const DURACION_MS = 5200;
const SALIDA_MS = 900;

type Img = { src: string; w: number; h: number };
/** Puntos de interés en coordenadas de la imagen (0–1). */
type Punto = { x: number; y: number; texto: string; dato: string; rojo?: boolean; izq?: boolean };

const ESCRITORIO: { img: Img; puntos: Punto[] } = {
  img: { src: 'portada', w: 1920, h: 1080 },
  puntos: [
    { x: 0.5, y: 0.44, texto: 'Ascensor Urbano 2', dato: 'conexión peatonal' },
    { x: 0.84, y: 0.62, texto: 'Nueva parada', dato: 'refugio + dársena 18 m', rojo: true, izq: true },
    { x: 0.23, y: 0.6, texto: 'Veredas nuevas', dato: 'guía podotáctil' },
  ],
};
const MOVIL: { img: Img; puntos: Punto[] } = {
  img: { src: 'portada-movil', w: 900, h: 1057 },
  puntos: [
    { x: 0.45, y: 0.45, texto: 'Ascensor Urbano 2', dato: 'conexión peatonal' },
    { x: 0.63, y: 0.53, texto: 'Cruce seguro', dato: 'semáforo peatonal', rojo: true, izq: true },
  ],
};

/** Misma condición que el <source> de la portada en LandingCampana: celular o pantalla vertical (tableta). */
export const MEDIA_VERTICAL = '(max-width: 700px), (max-aspect-ratio: 4/5)';
const esVertical = (W: number, H: number) => W <= 700 || W / H <= 0.8;

export function debeMostrarse(): boolean {
  if (typeof window === 'undefined') return false;
  const q = new URLSearchParams(window.location.search).get('intro');
  if (q === '1') return true;
  if (q === '0') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  try { return !sessionStorage.getItem(CLAVE); } catch { return true; }
}

/** Mide la ventana y calcula visor e imagen "cover" (misma encuadre que la portada). */
function useMedidas() {
  const medir = () => {
    const W = window.innerWidth, H = window.innerHeight;
    const movil = esVertical(W, H);
    const { img, puntos } = movil ? MOVIL : ESCRITORIO;
    const k = Math.max(W / img.w, H / img.h);
    const iw = img.w * k, ih = img.h * k;
    // Visor: ancho y bajo en horizontal; en vertical ocupa casi todo el ancho y gana altura.
    const vw = movil ? W * 0.92 : Math.min(W * 0.78, H * 1.9);
    const vh = movil ? Math.min(vw * 0.8, H * 0.4) : Math.min(vw * 0.42, H * 0.56);
    return { W, H, img, puntos, iw, ih, ix: (W - iw) / 2, iy: (H - ih) / 2, vw, vh };
  };
  const [m, setM] = useState(medir);
  useLayoutEffect(() => {
    const r = () => setM(medir());
    window.addEventListener('resize', r);
    return () => window.removeEventListener('resize', r);
  }, []);
  return m;
}

/** Contorno del visor: rectángulo muy redondeado con muesca para la nariz abajo al centro. */
function caminoVisor(cx: number, cy: number, w: number, h: number) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  const r = Math.min(h * 0.46, w * 0.2);
  const nw = w * 0.085, nh = h * 0.3; // muesca de la nariz
  return [
    `M ${x0 + r} ${y0}`, `H ${x1 - r}`, `Q ${x1} ${y0} ${x1} ${y0 + r}`, `V ${y1 - r}`, `Q ${x1} ${y1} ${x1 - r} ${y1}`,
    `H ${cx + nw * 1.6}`,
    `C ${cx + nw * 1.05} ${y1} ${cx + nw * 0.9} ${y1 - nh} ${cx} ${y1 - nh}`,
    `C ${cx - nw * 0.9} ${y1 - nh} ${cx - nw * 1.05} ${y1} ${cx - nw * 1.6} ${y1}`,
    `H ${x0 + r}`, `Q ${x0} ${y1} ${x0} ${y1 - r}`, `V ${y0 + r}`, `Q ${x0} ${y0} ${x0 + r} ${y0}`, 'Z',
  ].join(' ');
}

export function IntroAnteojos({ alTerminar, claro = false }: { alTerminar: () => void; claro?: boolean }) {
  const [activa] = useState(debeMostrarse);
  const [fase, setFase] = useState<'viendo' | 'saliendo' | 'fin'>(activa ? 'viendo' : 'fin');
  const m = useMedidas();

  const salir = useCallback(() => setFase((f) => (f === 'viendo' ? 'saliendo' : f)), []);

  useEffect(() => {
    if (!activa) { alTerminar(); return; }
    try { sessionStorage.setItem(CLAVE, '1'); } catch { /* modo privado */ }
    const t = window.setTimeout(salir, DURACION_MS);
    // Enter y Espacio activan «Saltar intro» de forma nativa (tiene el foco); Esc cierra desde cualquier lado.
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') salir(); };
    window.addEventListener('keydown', tecla);
    return () => { window.clearTimeout(t); window.removeEventListener('keydown', tecla); };
  }, [activa, alTerminar, salir]);

  useEffect(() => {
    if (fase !== 'saliendo') return;
    alTerminar(); // la portada empieza a revelarse mientras el visor se abre
    const t = window.setTimeout(() => setFase('fin'), SALIDA_MS);
    return () => window.clearTimeout(t);
  }, [fase, alTerminar]);

  if (fase === 'fin') return null;

  const { W, H, img, puntos, iw, ih, ix, iy, vw, vh } = m;
  const cx = W / 2, cy = H / 2;
  const d = caminoVisor(cx, cy, vw, vh);
  const src = `${import.meta.env.BASE_URL}img/campana/${img.src}.webp`;

  return (
    <div className={`ia ia-${fase} ${claro ? 'ia-claro' : ''}`} onClick={salir} role="presentation"
      style={{ ['--vw' as string]: `${vw}px`, ['--vh' as string]: `${vh}px` }}>
      {/* La escena y sus etiquetas AR, ancladas a la imagen */}
      <div className="ia-escena" style={{ left: ix, top: iy, width: iw, height: ih }}>
        <img src={src} alt="" aria-hidden="true" />
        {puntos.map((p, i) => (
          <span key={p.texto} className={`ia-punto ${p.rojo ? 'ia-punto-rojo' : ''} ${p.izq ? 'ia-punto-izq' : ''}`}
            style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, ['--i' as string]: i }}>
            <i aria-hidden="true" />
            <b>{p.texto}</b>
            <small>{p.dato}</small>
          </span>
        ))}
      </div>

      {/* Todo lo que está fuera de los lentes queda a oscuras */}
      <svg className="ia-mascara" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs>
          <mask id="ia-lente" maskUnits="userSpaceOnUse" x={-W * 6} y={-H * 6} width={W * 13} height={H * 13}>
            <rect x={-W * 6} y={-H * 6} width={W * 13} height={H * 13} fill="#fff" />
            <path className="ia-zoom" d={d} fill="#000" />
          </mask>
          <radialGradient id="ia-azul" gradientUnits="userSpaceOnUse" cx={cx} cy={H * 0.42} r={Math.max(W, H) * 0.75}>
            <stop offset="0" stopColor="#1E66C2" />
            <stop offset=".55" stopColor="#0D3E8F" />
            <stop offset="1" stopColor="#0A2F6E" />
          </radialGradient>
          <radialGradient id="ia-vineta" cx="50%" cy="50%" r="50%">
            <stop offset="72%" className="ia-tinte" stopOpacity="0" />
            <stop offset="100%" className="ia-tinte" stopOpacity=".45" />
          </radialGradient>
          <linearGradient id="ia-reflejo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#9FDCFF" stopOpacity=".22" />
            <stop offset=".35" stopColor="#9FDCFF" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x={-W * 6} y={-H * 6} width={W * 13} height={H * 13} className="ia-afuera" mask="url(#ia-lente)" />
        <g className="ia-zoom">
          <path d={d} fill="url(#ia-vineta)" />
          <path d={d} fill="url(#ia-reflejo)" className="ia-reflejo" />
          <path d={d} fill="none" className="ia-marco" />
          <line x1={cx} y1={cy - vh / 2 + 6} x2={cx} y2={cy + vh / 2 - vh * 0.34} className="ia-puente" />
        </g>
      </svg>

      {/* HUD fijo del visor */}
      <div className="ia-hud" aria-hidden="true">
        <span className="ia-esquina ia-e1" /><span className="ia-esquina ia-e2" /><span className="ia-esquina ia-e3" /><span className="ia-esquina ia-e4" />
        <span className="ia-reticula" />
        <span className="ia-barrido" />
        <p className="ia-linea ia-l1"><i className="ia-rec" /> AR · enlace activo</p>
        <p className="ia-linea ia-l2">Av. Fascio · San Salvador de Jujuy</p>
        <p className="ia-linea ia-l3">escaneando la parada<span className="ia-puntos" /></p>
        <div className="ia-carga"><span /></div>
      </div>

      <p className="ia-titulo" aria-live="polite">Mirá la propuesta de <b>{cfg.nombreProponente}</b> en realidad aumentada</p>
      <button type="button" className="ia-saltar" autoFocus onClick={(e) => { e.stopPropagation(); salir(); }}>Saltar intro</button>
    </div>
  );
}
