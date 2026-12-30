import { useEffect, useRef, type ReactNode } from 'react';

/*
 * Piezas compartidas entre la landing comercial (LandingPage) y la landing pública de campaña
 * (LandingCampana). Este módulo NO debe importar nada con precios, honorarios ni cotizaciones:
 * la edición de campaña lo incluye en su bundle.
 */

/** Revelado vertical suave al entrar en pantalla (IntersectionObserver, sin dependencias). */
export function useRevelado() {
  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = raiz.current;
    if (!root) return;
    const els = root.querySelectorAll<HTMLElement>('.lp-rev');
    if (!('IntersectionObserver' in window)) return;
    const alto = window.innerHeight;
    els.forEach((el) => { const r = el.getBoundingClientRect(); if (r.top < alto && r.bottom > 0) el.classList.add('lp-visible'); });
    root.classList.add('lp-anim');
    const io = new IntersectionObserver(
      (entradas) => entradas.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('lp-visible'); io.unobserve(e.target); } }),
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return raiz;
}

export function Encabezado({ indice, titulo, children }: { indice: string; titulo: ReactNode; children?: ReactNode }) {
  const [n, resto] = indice.split(' / ');
  return (
    <header className="lp-grilla lp-encabezado lp-rev">
      <p className="lp-indice"><b className="lp-badge">{n} /</b> {resto}</p>
      <div>
        <h2>{titulo}</h2>
        {children}
      </div>
    </header>
  );
}

/** Misma condición que el <source> de la portada en LandingCampana: celular o pantalla vertical (tableta). */
export const MEDIA_VERTICAL = '(max-width: 700px), (max-aspect-ratio: 4/5)';

const IMG = (n: string) => `${import.meta.env.BASE_URL}img/${n}.webp`;
/** Ángulos clave del Modo Stand que se previsualizan en la portada (renders del propio modelo 3D). */
export const ANGULOS = [
  { id: 'nodo', n: '01', tab: 'Modo Stand · Nodo Educativo', titulo: 'Nodo de Transporte Educativo', cota: 'DÁRSENA 18.0 m · VEREDA NORTE', img: IMG('stand-nodo'), alt: 'Render: refugio inteligente y dársena del Nodo Educativo' },
  { id: 'ascensor', n: '02', tab: 'Ascensor Urbano 2', titulo: 'Explanada del Ascensor Urbano 2', cota: 'CONEXIÓN PEATONAL 10.0 m', img: IMG('stand-ascensor'), alt: 'Render: tótem y pórtico del Ascensor Urbano 2' },
  { id: 'corredor', n: '03', tab: 'Corredor Completo', titulo: 'Senador Pérez – Lamadrid – Balcarce', cota: '03 CARRILES · SENTIDO ESTE → OESTE', img: IMG('stand-corredor'), alt: 'Render aéreo del corredor completo de Av. Fascio' },
];

/** Marca gráfica (isotipo de planta) de la barra de navegación. */
export function Isotipo() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <rect x="2.5" y="2.5" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M2.5 15.5h19M8.5 2.5v19M8.5 9h13" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
