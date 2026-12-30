import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useProgress } from '@react-three/drei';
import { enlaceVista } from '../config/enlaceVista';
import { propuestaConfig, type ClaveModulo } from '../config/propuestaConfig';
import type { Horario } from '../store/useEscena';
import { useEscena, type Estado, type ModoNav } from '../store/useEscena';
import { solicitarXR, useSolicitudXR, xrListo } from '../three/xr/xrStore';
import { esTelefono } from '../three/util/dispositivo';
import './interfaz.css';
import { Minimapa } from './Minimapa';
import { DiaNoche, PanelLugares, TarjetaLugar } from './Lugares';
import { ignorarAtajo } from './atajos';
import { hayEscaneo } from '../three/escaneo/escaneo';
import { CALLES, NOMBRE_AVENIDA, RECORRIDO_PEATON, T } from '../config/trazado';

const C = propuestaConfig;
const P = C.paletaCampana;

const NOMBRES_MODULO: Record<ClaveModulo, string> = {
  refugioInteligenteLED: 'Refugio inteligente LED',
  pantallaArribosTiempoReal: 'Pantalla de arribos',
  panelesSolaresYUsb: 'Paneles solares y USB',
  darsenaExclusivaColectivos: 'Dársena exclusiva',
  accesibilidadUniversal: 'Accesibilidad universal',
  arboladoYVeredasNuevas: 'Arbolado y veredas',
};

const HORARIOS: { id: Horario; texto: string }[] = [
  { id: 'nublado', texto: 'Nublado' },
  { id: 'dia', texto: 'Día' },
  { id: 'dorada', texto: 'Hora dorada' },
  { id: 'tarde', texto: 'Atardecer' },
  { id: 'noche', texto: 'Noche' },
];

const MODOS: { id: ModoNav; titulo: string; sub: string }[] = [
  { id: 'peaton', titulo: 'Peatón 1:1', sub: 'Caminar en la parada' },
  { id: 'recorrido', titulo: 'Modo Stand', sub: 'Recorrido automático' },
  { id: 'orbital', titulo: 'Maqueta', sub: 'Vista orbital' },
];

/** Icono de colectivo para el interruptor Vehículos. */
const IconoBus = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ alignSelf: 'center' }}>
    <rect x="4" y="3.5" width="16" height="14" rx="2.5" /><path d="M4 11.5h16M8 17.5v2.5M16 17.5v2.5" /><circle cx="8" cy="14.6" r=".6" /><circle cx="16" cy="14.6" r=".6" />
  </svg>
);

/** Línea de corte del comparador sobre el visor 3D, con tirador arrastrable. */
function LineaCorte() {
  const divisor = useEscena((s) => s.divisor);
  const setDivisor = useEscena((s) => s.setDivisor);
  const mover = (e: React.PointerEvent) => setDivisor(Math.min(1, Math.max(0, e.clientX / window.innerWidth)));
  return (
    <div className="corte" style={{ left: `${divisor * 100}%` }}>
      <span className="corte-etq izq">PROPUESTA</span>
      <span className="corte-etq der">ESTADO ACTUAL</span>
      <button
        className="corte-tirador"
        aria-label="Arrastrar el corte del comparador"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); mover(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) mover(e); }}
      >‹ ›</button>
    </div>
  );
}

function Cargando() {
  const { progress, active } = useProgress();
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    // Con el cielo nublado procedural puede no haber descargas: si nada está cargando, se oculta igual.
    if (!active) {
      const t = setTimeout(() => setVisible(false), progress >= 100 ? 400 : 2500);
      return () => clearTimeout(t);
    }
  }, [active, progress]);
  if (!visible) return null;
  return (
    <div className="cargando">
      <div className="cargando-caja">
        <div className="cargando-sub2">{C.hud.firma}</div>
        <div className="cargando-cand">{C.hud.titulo}</div>
        <div className="cargando-titulo">{C.hud.lugar}</div>
        <div className="cargando-barra"><span style={{ transform: `scaleX(${Math.max(5, progress) / 100})` }} /></div>
        <div className="cargando-sub">Cargando <span className="mono">{Math.round(progress)}%</span></div>
      </div>
    </div>
  );
}

function Joystick() {
  const setJoystick = useEscena((s) => s.setJoystick);
  const base = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const mover = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    const R = r.width / 2;
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    setPos({ x: dx, y: dy });
    setJoystick(dx / R, -dy / R);
  };
  const soltar = () => { setPos({ x: 0, y: 0 }); setJoystick(0, 0); };
  return (
    <div
      ref={base}
      className="joystick"
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); mover(e); }}
      onPointerMove={(e) => e.buttons && mover(e)}
      onPointerUp={soltar}
      onPointerCancel={soltar}
    >
      <div className="joystick-pomo" style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }} />
    </div>
  );
}

/** Puntos de referencia de la Av. Fascio para la barra de recorrido (x en metros). */
const HITOS = [
  { x: CALLES[0].x, nombre: 'Sen. Pérez' },
  { x: CALLES[1].x, nombre: 'Lamadrid' },
  { x: T.paradaX, nombre: 'Parada', arriba: true },
  { x: CALLES[2].x, nombre: 'Balcarce' },
];
const [X_MIN, X_MAX] = RECORRIDO_PEATON;
const aPct = (x: number) => ((x - X_MIN) / (X_MAX - X_MIN)) * 100;

/** Barra de recorrido del modo Caminar: dónde está el peatón y saltos a cualquier punto de la avenida. */
function BarraRecorrido() {
  const x = useEscena((s) => s.posPeaton);
  const caminarHasta = useEscena((s) => s.caminarHasta);
  const trotar = useEscena((s) => s.trotar);
  const setTrotar = useEscena((s) => s.setTrotar);
  const pista = useRef<HTMLDivElement>(null);
  const saltar = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.recorrido-hito')) return;
    const r = pista.current!.getBoundingClientRect();
    const k = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    caminarHasta(X_MIN + k * (X_MAX - X_MIN));
  };
  // flechas: avanzar o retroceder media cuadra; Inicio/Fin: extremos de la avenida
  const teclado = (e: React.KeyboardEvent) => {
    const d = { ArrowRight: 50, ArrowUp: 50, ArrowLeft: -50, ArrowDown: -50 }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); caminarHasta(Math.max(X_MIN, Math.min(X_MAX, x + d))); }
    if (e.key === 'Home') { e.preventDefault(); caminarHasta(X_MIN); }
    if (e.key === 'End') { e.preventDefault(); caminarHasta(X_MAX); }
  };
  return (
    <div className="recorrido">
      <div className="recorrido-cab">
        <span className="micro">Caminar por {NOMBRE_AVENIDA.replace('AV. GDOR. JOSÉ MARÍA ', 'Av. ').replace('FASCIO', 'Fascio')}</span>
        <button className={trotar ? 'activo' : ''} onClick={() => setTrotar(!trotar)} aria-pressed={trotar} title="Paso de trote (Shift)">{trotar ? 'Trotando' : 'Trotar'}</button>
      </div>
      <div className="recorrido-pista" ref={pista} onPointerDown={saltar} tabIndex={0} onKeyDown={teclado} aria-valuetext={`${Math.round(x - X_MIN)} m desde Sen. Pérez`} role="slider" aria-label="Posición sobre la avenida" aria-valuemin={Math.round(X_MIN)} aria-valuemax={Math.round(X_MAX)} aria-valuenow={Math.round(x)}>
        <i className="recorrido-linea" />
        {HITOS.map((h) => (
          <button key={h.nombre} className={`recorrido-hito ${'arriba' in h ? 'arriba' : ''}`} style={{ left: `${aPct(h.x)}%` }} onClick={() => caminarHasta(h.x)}>
            <span>{h.nombre}</span>
          </button>
        ))}
        <b className="recorrido-yo" style={{ left: `${aPct(x)}%` }} aria-hidden="true" />
      </div>
      <div className="recorrido-ayuda micro">
        <span className="solo-escritorio">W A S D o flechas · arrastrá para mirar · Shift para trotar</span>
        <span className="solo-movil">Joystick para caminar · arrastrá para mirar · tocá la barra para ir</span>
      </div>
    </div>
  );
}

function TarjetaHotspot() {
  const h = useEscena((s) => s.hotspot);
  const set = useEscena((s) => s.setHotspot);
  const enXR = useEscena((s) => s.enXR);
  if (!h || enXR) return null;
  if (h.tipo === 'beneficio') {
    const b = C.beneficios.find((x) => x.id === h.id);
    if (!b) return null;
    return (
      <div className="tarjeta" style={{ '--tc': P.primario } as CSSProperties}>
        <button className="tarjeta-cerrar" onClick={() => set(null)} aria-label="Cerrar">×</button>
        <div className="tarjeta-etiqueta">{C.hud.firma}</div>
        <h3>{b.titulo}</h3>
        <p className="tarjeta-beneficio">{b.beneficio}</p>
        <ul>{b.detalles.map((d) => <li key={d}>{d}</li>)}</ul>
      </div>
    );
  }
  const p = C.problemasEstadoActual.find((x) => x.id === h.id);
  if (!p) return null;
  return (
    <div className="tarjeta" style={{ '--tc': P.alerta } as CSSProperties}>
      <button className="tarjeta-cerrar" onClick={() => set(null)} aria-label="Cerrar">×</button>
      <div className="tarjeta-etiqueta">ESTADO ACTUAL · PROBLEMA</div>
      <h3>{p.titulo}</h3>
      <p className="tarjeta-beneficio">{p.descripcion}</p>
    </div>
  );
}

function CompartirVista({ url }: { url: string }) {
  const campo = useRef<HTMLInputElement>(null);
  const [aviso, setAviso] = useState('');

  async function copiar() {
    setAviso('');
    try {
      await navigator.clipboard.writeText(url);
      setAviso('Enlace copiado.');
    } catch {
      campo.current?.focus();
      campo.current?.select();
      setAviso('No se pudo copiar automáticamente. Copiá el enlace seleccionado.');
    }
  }

  return (
    <div className="vista-compartir">
      <label>
        Enlace a la vista seleccionada
        <input ref={campo} type="text" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="mas-fila"><button type="button" onClick={() => void copiar()}>Copiar enlace</button></div>
      <div role="status">{aviso}</div>
    </div>
  );
}

/** Interfaz HTML superpuesta (web y tablet). */
export function Interfaz({ onVolver, onEnfocarVisor, onFoto360 }: { onVolver?: () => void; onFoto360?: (toma: string) => void; onEnfocarVisor: () => void }) {
  const s = useEscena();
  const [vrDisponible, setVrDisponible] = useState(false);
  const [arDisponible, setArDisponible] = useState(false);
  const [mas, setMas] = useState(false);
  const [planta, setPlanta] = useState(false);
  const [lugares, setLugares] = useState(false);
  // Al elegir un lugar (en el panel o tocándolo en la escena) su ficha ocupa el sitio del panel.
  useEffect(() => useEscena.subscribe((e, antes) => { if (e.lugar && e.lugar !== antes.lugar) setLugares(false); }), []);
  const [hora, setHora] = useState(false);
  const solicitud = useSolicitudXR((st) => st.solicitud);
  const urlVista = mas && s.waypoint ? new URL(enlaceVista(s.waypoint.id), window.location.href).href : null;

  useEffect(() => {
    void xrListo.then(() => {
      navigator.xr?.isSessionSupported('immersive-vr').then((hay) => {
        setVrDisponible(hay);
        // Un celular también puede decir que admite VR (visores de cartón): ahí no se duplica la escena en memoria.
        if (hay && !esTelefono()) useEscena.getState().setConLentes(true);
      }).catch(() => setVrDisponible(false));
      navigator.xr?.isSessionSupported('immersive-ar').then(setArDisponible).catch(() => setArDisponible(false));
    });
  }, []);

  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (ignorarAtajo(e)) return;
      const st = useEscena.getState();
      if (e.code === 'Space') { e.preventDefault(); st.alternarEstado(); }
      if (/^Digit[1-4]$/.test(e.code)) st.irAWaypoint(C.waypoints[Number(e.code.slice(5)) - 1].id, true);
      if (e.code === 'KeyC') st.setEstado('comparar');
      if (e.code === 'Escape') { st.setHotspot(null); st.setLugar(null); if (st.simVR) st.setSimVR(false); }
      if (e.code === 'KeyH') st.setModoRender(!st.modoRender);
      if (e.code === 'KeyV') st.setVehiculos(!st.vehiculos);
      if (e.code === 'KeyN') st.setHorario(st.horario === 'noche' ? propuestaConfig.escena.horarioInicial : 'noche');
    };
    window.addEventListener('keydown', kd);
    return () => window.removeEventListener('keydown', kd);
  }, []);

  const estados: { id: Estado; texto: string }[] = [
    { id: 'actual', texto: 'Actual' },
    { id: 'comparar', texto: 'Comparar' },
    { id: 'propuesta', texto: 'Propuesta' },
  ];
  const vars = { '--primario': P.primario, '--profundo': P.profundo, '--rojo': P.secundario, '--marino': P.oscuro, '--claro': P.claro } as CSSProperties;

  const avisoSolicitud = solicitud && (
    <div className="solicitud-xr">
      {solicitud.estado === 'pendiente' ? <p role="status">Abriendo {solicitud.modo}…</p> : <>
        <p role="alert">No se pudo iniciar {solicitud.modo}. Revisá los permisos y volvé a intentar, o seguí en el visor web.</p>
        <button className="pildora" onClick={() => void solicitarXR(solicitud.modo)}>Reintentar {solicitud.modo}</button>
      </>}
    </div>
  );

  if (s.modoRender && !s.enXR) {
    return (
      <div className="ui" style={vars}>
        <Cargando />
        {avisoSolicitud}
        <div className="render-barra">
          {HORARIOS.filter((h) => h.id !== 'tarde').map((h) => (
            <button key={h.id} className={s.horario === h.id ? 'activo' : ''} onClick={() => s.setHorario(h.id)}>{h.id === 'dia' ? 'Día despejado' : h.texto}</button>
          ))}
          <button className="render-captura" onClick={() => s.pedirCaptura()}>Capturar Render PNG</button>
          <button onClick={() => s.setModoRender(false)} title="Tecla H">Mostrar UI (H)</button>
        </div>
      </div>
    );
  }

  if (s.simVR && !s.enXR) {
    return (
      <div className="ui sim" style={vars}>
        <Cargando />
        {avisoSolicitud}
        <div className="sim-marco" aria-hidden="true" />
        <div className="sim-barra">
          <span className="sim-rotulo"><i />SIMULADOR WEBXR · VISTA DENTRO DEL CASCO META QUEST{s.simAR ? ' · PASSTHROUGH SIMULADO' : ''}</span>
          <button className="pildora sim-salir" onClick={() => s.setSimVR(false)} title="Tecla Esc">Salir de Simulación VR</button>
        </div>
        {s.simAR && <div className="sim-nota">La calle del Estado Actual representa el entorno real; la parada nueva se superpone donde iría en el visor.</div>}
        <Joystick />
      </div>
    );
  }

  if (s.enXR) return <div className="aviso-xr">Sesión {s.enAR ? 'de realidad mixta' : 'VR'} activa — quitate el casco para volver a la vista web.</div>;

  return (
    <div className="ui" style={vars}>
      <Cargando />
      {avisoSolicitud}

      <header className="barra">
        <div className="barra-izq">
          {onVolver && <button className="pildora volver" onClick={onVolver} title="Volver a la presentación de la propuesta">← Propuesta</button>}
          <div className="titulo">
            <span className="titulo-pral">{C.hud.titulo} <i>·</i> {C.hud.lugar}</span>
            <span className="titulo-firma">{C.hud.firma}</span>
          </div>
        </div>
        <div className="acciones">
          <div className="segmentado" role="tablist" aria-label="Estado">
            {estados.map((e) => (
              <button key={e.id} role="tab" aria-selected={s.estado === e.id} className={s.estado === e.id ? 'activo' : ''} onClick={() => s.setEstado(e.id)}>{e.texto}</button>
            ))}
          </div>
          <button className="pildora" onClick={() => s.setModoRender(true)} title="Ocultar la interfaz (tecla H)"><span className="solo-escritorio">Modo </span>Render <kbd>H</kbd></button>
          <button className={vrDisponible ? 'pildora' : 'pildora solo-escritorio'} disabled={!vrDisponible || solicitud?.estado === 'pendiente'} onClick={() => void solicitarXR('VR')} title={vrDisponible ? 'Entrar en VR' : 'Abrí este link desde el navegador del Meta Quest'}>VR</button>
          <button className="pildora" onClick={() => s.setSimVR(true)} title="Ver en este monitor lo que verá un pasajero con el visor puesto">Simular Visor VR</button>
          {arDisponible && <button className="pildora" disabled={solicitud?.estado === 'pendiente'} onClick={() => void solicitarXR('AR')} title="Realidad mixta (passthrough) en Meta Quest 3 / 3S">AR</button>}
        </div>
      </header>

      {s.estado !== 'actual' && (
        <div className="metricas metricas-flotantes">
          {C.hud.metricas.map((m) => (
            <div key={m.texto}><b className="mono">{m.valor}</b><span>{m.texto}</span></div>
          ))}
        </div>
      )}

      {planta && (
        <aside className="planta">
          <div className="micro">Planta CAD <button onClick={() => setPlanta(false)} aria-label="Cerrar planta">×</button></div>
          <Minimapa />
        </aside>
      )}

      {mas && (
        <aside className="mas">
          <div className="micro">Navegación</div>
          <div className="mas-fila">
            {MODOS.map((m) => (
              <button key={m.id} className={s.modoNav === m.id ? 'activo' : ''} onClick={() => {
                s.setModoNav(m.id);
                if (m.id === 'peaton') onEnfocarVisor();
              }} aria-pressed={s.modoNav === m.id} title={m.sub}>{m.titulo}</button>
            ))}
          </div>
          <div className="micro solo-movil">Cielo</div>
          <div className="mas-fila solo-movil">
            {HORARIOS.map((h) => (
              <button key={h.id} className={s.horario === h.id ? 'activo' : ''} onClick={() => s.setHorario(h.id)}>{h.id === 'dia' ? 'Sol' : h.texto}</button>
            ))}
          </div>
          <div className="mas-fila">
            <button className={s.vistaTecnica ? 'activo' : ''} onClick={() => s.setVistaTecnica(!s.vistaTecnica)}>Vista técnica BIM</button>
            <button className={`solo-escritorio ${s.horario === 'tarde' ? 'activo' : ''}`} onClick={() => s.setHorario(s.horario === 'tarde' ? 'dia' : 'tarde')}>Atardecer</button>
            <button className={s.vehiculos ? 'activo' : ''} onClick={() => s.setVehiculos(!s.vehiculos)} aria-pressed={s.vehiculos}>Vehículos</button>
            <button className={s.calidadReducida ? 'activo' : ''} onClick={() => s.setCalidadReducida(!s.calidadReducida)} aria-pressed={s.calidadReducida}>Calidad reducida</button>
          </div>
          {urlVista && <CompartirVista key={urlVista} url={urlVista} />}
          {C.permitirEditarModulosEnVivo && (
            <>
              <div className="micro">Módulos de la propuesta</div>
              {(Object.keys(NOMBRES_MODULO) as ClaveModulo[]).map((k) => (
                <label key={k} className="modulo">
                  <input type="checkbox" checked={s.modulos[k]} onChange={() => s.toggleModulo(k)} />
                  <span>{NOMBRES_MODULO[k]}</span>
                </label>
              ))}
            </>
          )}
          <p className="fuentes-mapa">Ciudad: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>, Overture, Google, Microsoft, Copernicus. Alturas estimadas.</p>
        </aside>
      )}

      {s.estado === 'comparar' && <LineaCorte />}
      <div className="pie">
        {s.estado !== 'actual' && (
          <div className="metricas metricas-pie">
            {C.hud.metricas.map((m) => (
              <div key={m.texto}><b className="mono">{m.valor}</b><span>{m.texto}</span></div>
            ))}
          </div>
        )}
        {s.estado === 'comparar' && (
          <div className="comparador">
            <span>Actual</span>
            <input type="range" min={0} max={1} step={0.001} value={s.divisor} onChange={(e) => s.setDivisor(Number(e.target.value))} aria-label="Comparador Antes / Después" />
            <span>Propuesta</span>
          </div>
        )}
        {hora && <DiaNoche />}
        <AvisoEscaneo />
        <nav className="dock">
          {C.waypoints.map((w, i) => (
            <button key={w.id} className={`vista ${s.waypoint?.id === w.id ? 'activo' : ''}`} onClick={() => s.irAWaypoint(w.id, true)} aria-pressed={s.waypoint?.id === w.id} title={w.titulo}>
              <em>{String(i + 1).padStart(2, '0')}</em><span>{w.corto}</span>
            </button>
          ))}
          <i className="sep" />
          <button className={`caminar ${s.modoNav === 'peaton' ? 'activo' : ''}`} onClick={() => s.setModoNav(s.modoNav === 'peaton' ? 'orbital' : 'peaton')} aria-pressed={s.modoNav === 'peaton'} title="Recorrer la avenida a pie, a la altura de una persona">Caminar</button>
          {hayEscaneo() && <button className={s.calleReal ? 'activo' : ''} onClick={() => s.setCalleReal(!s.calleReal)} aria-pressed={s.calleReal} title="Escaneo fotográfico de la avenida con la propuesta montada encima">Calle real</button>}
          <button className={lugares ? 'activo' : ''} onClick={() => { setLugares(!lugares); setMas(false); setPlanta(false); }} aria-expanded={lugares} title="Elegir la parada, una cuadra o una casa">Lugares</button>
          <button className={hora ? 'activo' : ''} onClick={() => setHora(!hora)} aria-expanded={hora} title="Mover la hora, de pleno día a la noche">Día y noche</button>
          <button className={planta ? 'activo' : ''} onClick={() => { setPlanta(!planta); setLugares(false); }}>Planta CAD</button>
          <button className={`solo-escritorio ${s.vehiculos ? 'activo' : ''}`} onClick={() => s.setVehiculos(!s.vehiculos)} aria-pressed={s.vehiculos} title="Mostrar u ocultar colectivos y autos (tecla V)" aria-label="Vehículos"><IconoBus /></button>
          <button className={`puntos ${mas ? 'activo' : ''}`} onClick={() => { setMas(!mas); setLugares(false); }} aria-label="Más opciones" title="Navegación y módulos">⋯</button>
        </nav>
      </div>

      {s.modoNav === 'peaton' && <Joystick />}
      {s.modoNav === 'peaton' && !s.simVR && !mas && !planta && !lugares && !s.lugar && <BarraRecorrido />}
      <TarjetaHotspot />
      {!mas && !planta && !lugares && <TarjetaLugar onFoto360={onFoto360} />}
      {lugares && <PanelLugares onCerrar={() => setLugares(false)} />}
    </div>
  );
}

/** Aviso de carga / error del escaneo de «Calle real». */
function AvisoEscaneo() {
  const estado = useEscena((s) => s.estadoEscaneo);
  const pide = useEscena((s) => s.calleReal);
  const setEstado = useEscena((s) => s.setEstadoEscaneo);
  useEffect(() => {
    if (estado !== 'error') return;
    const t = setTimeout(() => setEstado('inactivo'), 6000);
    return () => clearTimeout(t);
  }, [estado, setEstado]);
  if (estado === 'error') return <div className="aviso-escaneo error" role="alert">No se pudo cargar el escaneo de la calle. Seguís viendo el modelo 3D.</div>;
  if (pide && estado === 'cargando') return <div className="aviso-escaneo" role="status">Cargando la calle real…</div>;
  return null;
}
