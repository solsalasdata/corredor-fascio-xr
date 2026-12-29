import { useCallback, useEffect, useState } from 'react';
import { propuestaConfig as cfg } from '../config/propuestaConfig';
import './campana.css';
import { Isotipo, useRevelado } from './landingComun';
import { ComparacionEstatica } from './ComparacionEstatica';
import { RecorridoGuiado } from './RecorridoGuiado';
import { debeMostrarse, IntroAnteojos, MEDIA_VERTICAL } from './IntroAnteojos';

/*
 * Landing PÚBLICA de campaña (edición `campana`), estilo editorial:
 * tipografía enorme en minúscula sobre renders del propio modelo 3D, tarjetas de vidrio y paleta
 * de la propuesta (rojo, celeste/azul intenso y blanco).
 * Sin catálogo de visores con precios, sin calculadora de inversión, sin honorarios y sin cotización del dólar.
 * No importar nada de `LandingPage.tsx` (la landing comercial) desde acá.
 */

const IMG = (n: string) => `${import.meta.env.BASE_URL}img/campana/${n}.webp`;

/** Flecha diagonal de los botones circulares. */
function Flecha() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type Tema = 'claro' | 'oscuro';
const CLAVE_TEMA = 'fascio-tema';
/** Tema inicial: `?tema=claro|oscuro`, luego lo último elegido, y si no, claro (colores del afiche de campaña). */
function temaInicial(): Tema {
  const q = new URLSearchParams(window.location.search).get('tema');
  if (q === 'claro' || q === 'oscuro') return q;
  try { if (localStorage.getItem(CLAVE_TEMA) === 'oscuro') return 'oscuro'; } catch { /* modo privado */ }
  return 'claro';
}

/** Sol / luna del selector de tema. */
function IconoTema({ tema }: { tema: Tema }) {
  return tema === 'claro' ? (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

/** Etiqueta flotante sobre la maqueta (referencia: UI de maqueta urbana en el celular). */
function Etiqueta({ x, y, texto, rojo = false }: { x: string; y: string; texto: string; rojo?: boolean }) {
  return (
    <span className={`ed-etiqueta ${rojo ? 'ed-etiqueta-roja' : ''}`} style={{ left: x, top: y }}>
      <i aria-hidden="true" />{texto}
    </span>
  );
}

export function LandingCampana({ onAbrirVisor }: { onAbrirVisor: (stand?: boolean) => void }) {
  const raiz = useRevelado();
  const [arriba, setArriba] = useState(true);
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const alScroll = () => setArriba(el.scrollTop < 60);
    el.addEventListener('scroll', alScroll, { passive: true });
    return () => el.removeEventListener('scroll', alScroll);
  }, [raiz]);

  const nombre = cfg.nombreProponente.split(' ')[0].toLowerCase();
  const [tema, setTema] = useState<Tema>(temaInicial);
  const cambiarTema = () => {
    const nuevo: Tema = tema === 'claro' ? 'oscuro' : 'claro';
    try { localStorage.setItem(CLAVE_TEMA, nuevo); } catch { /* modo privado */ }
    // La elección manda sobre `?tema` del enlace: se quita de la URL para que al volver del visor 3D se respete.
    const url = new URL(window.location.href);
    if (url.searchParams.has('tema')) { url.searchParams.delete('tema'); window.history.replaceState(window.history.state, '', url); }
    setTema(nuevo);
  };
  // Mientras corre la intro de los anteojos AR, la portada espera; al cerrarse el visor, entra escalonada.
  // Si no hay intro (p. ej. al volver del visor 3D) arranca lista: si no, los botones quedan inertes un instante y se pierde el primer clic o Enter.
  const [introLista, setIntroLista] = useState(() => !debeMostrarse());
  const alTerminarIntro = useCallback(() => setIntroLista(true), []);
  // Mientras la intro cubre la página, el fondo no recibe foco ni clics (inert).
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const fondo = Array.from(el.children).filter((c) => !c.classList.contains('ia'));
    fondo.forEach((c) => c.toggleAttribute('inert', !introLista));
  }, [raiz, introLista]);

  return (
    <div className={`ed ed-${tema} ${introLista ? '' : 'ed-con-intro'}`} ref={raiz}>
      <IntroAnteojos alTerminar={alTerminarIntro} claro={tema === 'claro'} />
      <div className="ed-grano" aria-hidden="true" />
      <nav className={`ed-nav ${arriba ? '' : 'ed-nav-solida'}`} aria-label="Secciones">
        <a href="#propuesta">Propuesta</a>
        <a href="#antes-despues" className="ed-nav-ocultable">Antes y después</a>
        <a className="ed-nav-marca" href="#inicio" aria-label={`${cfg.nombreProponente} · inicio`}><Isotipo /></a>
        <a href="#por-que" className="ed-nav-ocultable">Por qué</a>
        <span className="ed-nav-acciones">
          <button type="button" className="ed-tema" onClick={cambiarTema}
            aria-label={tema === 'claro' ? 'Cambiar a versión oscura' : 'Cambiar a versión clara'} title={tema === 'claro' ? 'Versión oscura' : 'Versión clara'}>
            <IconoTema tema={tema} />
          </button>
          <button type="button" onClick={() => onAbrirVisor()}>Ver en 3D</button>
        </span>
      </nav>

      {/* ───────── Portada ───────── */}
      <header className="ed-hero" id="inicio">
        <picture>
          <source media={MEDIA_VERTICAL} srcSet={IMG('portada-movil')} />
          <img className="ed-hero-img" src={IMG('portada')} alt="Render del modelo 3D: explanada del Ascensor Urbano 2 y la nueva parada sobre Av. Fascio" fetchPriority="high" />
        </picture>
        <div className="ed-hero-velo" aria-hidden="true" />

        <p className="ed-hero-lema lp-rev">una parada a la altura<br />de quienes la usan</p>

        <h1 className="ed-gigante ed-hero-titulo lp-rev">
          <span className="ed-l1">una nueva</span>
          <small className="ed-nota-l1">avenida</small>
          <span className="ed-l2">fascio</span>
          <span className="ed-asterisco" aria-hidden="true">✱</span>
        </h1>

        <p className="ed-hero-bajada lp-rev">
          <b>{cfg.hud.firma}</b>
          un nodo de transporte educativo<br />junto al ascensor urbano 2
        </p>

        <div className="ed-hero-cifras lp-rev">
          <div className="ed-vidrio"><b>18 m</b><span>Dársena exclusiva</span></div>
          <div className="ed-vidrio"><b>10 m</b><span>Al Ascensor Urbano</span></div>
        </div>

        <div className="ed-muesca">
          <button type="button" className="ed-pastilla" onClick={() => onAbrirVisor(true)}>
            Recorrela en 3D <span className="ed-circulo"><Flecha /></span>
          </button>
        </div>
      </header>

      {/* ───────── Cinta en movimiento ───────── */}
      <div className="ed-cinta" aria-hidden="true">
        <div className="ed-cinta-pista">
          {[0, 1].map((k) => (
            <span key={k}>
              parada segura <i>✱</i> ascensor urbano 2 <i>✱</i> dársena exclusiva <i>✱</i> techo solar <i>✱</i> veredas accesibles <i>✱</i> transporte educativo <i>✱</i>{' '}
            </span>
          ))}
        </div>
      </div>

      {/* ───────── La propuesta ───────── */}
      <section className="ed-sec" id="propuesta">
        <div className="ed-titulo-recorte">
          <h2 className="ed-gigante ed-gris lp-rev">la propuesta</h2>
          <span className="ed-asterisco ed-asterisco-rojo" aria-hidden="true">✱</span>
        </div>
        <div className="ed-notas-titulo"><small>transporte educativo</small><small>remodelación urbana</small></div>

        <p className="ed-manifiesto lp-rev">
          <span className="ed-c">Proponemos</span> una parada digna sobre Av. Fascio, donde <span className="ed-foto" style={{ backgroundImage: `url(${IMG('parada-dorada')})` }} aria-hidden="true" />
          estudiantes y vecinos <span className="ed-c">esperen</span> el colectivo protegidos, <span className="ed-r">seguros</span>{' '}
          <span className="ed-foto ed-foto-ancha" style={{ backgroundImage: `url(${IMG('aerea')})` }} aria-hidden="true" /> y conectados con el
          Ascensor Urbano 2. <span className="ed-c">No es solo un refugio:</span> es una nueva forma de <span className="ed-r">moverse</span> por la ciudad <span className="ed-barras" aria-hidden="true">///</span>
        </p>

        <div className="ed-propuesta-pie">
          <figure className="ed-mini lp-rev"><img src={IMG('aerea')} alt="Vista aérea del nodo intermodal con la dársena y el refugio" loading="lazy" /></figure>
          <figure className="ed-mini lp-rev"><img src={IMG('ascensor')} alt="Explanada del Ascensor Urbano 2 con su tótem, el pórtico y la nueva parada" loading="lazy" /></figure>
          <p className="lp-rev">Refugio con cubierta solar, dársena exclusiva para colectivos y veredas nuevas con guía podotáctil. La propuesta prevé una pantalla de arribos en tiempo real; en la maqueta se muestran datos simulados, no horarios del servicio.</p>
          <p className="lp-rev">Todo pensado para el horario escolar: ascenso y descenso seguros, iluminación LED y veredas accesibles.</p>
        </div>
      </section>

      {/* ───────── Cómo está hoy ───────── */}
      <section className="ed-sec ed-hoy" id="hoy">
        <div className="ed-hoy-cabecera">
          <h2 className="ed-gigante lp-rev">cómo está <em>hoy</em></h2>
          <p className="lp-rev">Una parada que no está a la altura de quienes la usan todos los días.</p>
        </div>
        <ol className="ed-filas">
          {cfg.problemasEstadoActual.map((p, i) => (
            <li key={p.id} className="lp-rev">
              <span className="ed-num">{String(i + 1).padStart(2, '0')}</span>
              <h3>{p.titulo}</h3>
              <p>{p.descripcion}</p>
            </li>
          ))}
        </ol>
      </section>

      <ComparacionEstatica />
      <RecorridoGuiado />

      {/* ───────── Por qué ───────── */}
      <section className="ed-porque" id="por-que">
        <img className="ed-porque-img" src={IMG('parada')} alt="Render a la altura del peatón: refugio y dársena sobre la vereda norte" loading="lazy" />
        <div className="ed-porque-velo" aria-hidden="true" />
        <span className="ed-barras ed-barras-esquina" aria-hidden="true">///</span>
        <h2 className="ed-gigante ed-porque-titulo lp-rev">
          <span>por qué</span>
          <small>nodo educativo</small>
          <span className="ed-celeste">este</span>
          <span className="ed-celeste">nodo</span>
        </h2>
        <div className="ed-porque-tarjetas">
          {cfg.beneficios.map((b, i) => (
            <article key={b.id} className={`ed-vidrio ed-tarjeta lp-rev ${i === 2 ? 'ed-tarjeta-blanca' : ''}`}>
              <span className="ed-num">{String(i + 1).padStart(2, '0')}</span>
              <h3>{b.titulo}</h3>
              <p>{b.beneficio}</p>
            </article>
          ))}
        </div>
        <p className="ed-porque-pie">Renders del modelo 3D de la propuesta</p>
      </section>

      {/* ───────── Recorrela ───────── */}
      <section className="ed-sec ed-recorrer" id="recorrer">
        <div className="ed-recorrer-texto">
          <h2 className="ed-gigante lp-rev">recorrela <em>en 3D</em></h2>
          <p className="lp-rev">
            Caminá la propuesta antes de que exista. Compará cómo está hoy con cómo quedaría, desde el celular, la computadora
            o con un visor de realidad mixta en los puntos de encuentro sobre Av. Fascio.
          </p>
          <div className="ed-ctas lp-rev">
            <button type="button" className="ed-pastilla ed-pastilla-azul" onClick={() => onAbrirVisor()}>
              Abrir el modelo 3D <span className="ed-circulo"><Flecha /></span>
            </button>
            <a className="ed-boton-linea" href="?view=render">Vista fotorrealista 360°</a>
            <a className="ed-boton-linea" href="./ar/">Verla sobre tu mesa (AR)</a>
            <button type="button" className="ed-boton-linea" onClick={() => onAbrirVisor(true)}>Recorrido automático</button>
          </div>
        </div>

        <div className="ed-maqueta lp-rev">
          <img src={IMG('aerea')} alt="" aria-hidden="true" loading="lazy" />
          <Etiqueta x="51%" y="27%" texto="Ascensor Urbano 2" />
          <Etiqueta x="56%" y="46%" texto="Parada inteligente" rojo />
          <Etiqueta x="30%" y="18%" texto="Av. Fascio" />
          <div className="ed-maqueta-panel ed-vidrio-claro">
            <span className="ed-maqueta-icono" aria-hidden="true"><Isotipo /></span>
            <h3>Nodo de Transporte Educativo</h3>
            <p>Refugio, dársena y conexión peatonal con el Ascensor Urbano 2.</p>
            <button type="button" onClick={() => onAbrirVisor(true)}>Entrar a la maqueta</button>
          </div>
        </div>
      </section>

      {/* ───────── Pie ───────── */}
      <footer className="ed-pie" id="contacto">
        <div className="ed-pie-marca">
          <p className="ed-gigante ed-pie-nombre">{nombre}</p>
          <p className="ed-pie-lema">una nueva ciudad</p>
        </div>
        <div className="ed-pie-fila">
          <div>
            <p className="ed-pie-eslogan">{cfg.eslogan}</p>
            <p>{cfg.ubicacion}</p>
          </div>
          <button type="button" className="ed-pastilla" onClick={() => onAbrirVisor()}>
            Ver la propuesta en 3D <span className="ed-circulo"><Flecha /></span>
          </button>
        </div>
        <p className="ed-creditos">Modelo 3D y experiencia XR: {cfg.autor}. Las medidas son aproximadas y no reemplazan un relevamiento topográfico. Ciudad de alrededor: datos © colaboradores de <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, Overture Maps, Google, Microsoft y Copernicus Sentinel; alturas estimadas.</p>
      </footer>
    </div>
  );
}
