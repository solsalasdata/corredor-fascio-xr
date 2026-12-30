import { casasDe, casaVecina, lugarPorId, type Lugar } from '../config/lugares';
import { segunMomento } from '../three/util/momento';
import { useEscena } from '../store/useEscena';

/** Botón que elige un lugar; al pasar por encima (o con el foco del teclado) su contorno se ilumina en la escena. */
function Boton({ lugar, onElegir }: { lugar: Lugar; onElegir?: () => void }) {
  const elegido = useEscena((s) => s.lugar === lugar.id);
  const { irAWaypoint, setResaltado } = useEscena.getState();
  return (
    <button
      type="button"
      className={elegido ? 'activo' : ''}
      aria-pressed={elegido}
      aria-label={lugar.titulo}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setResaltado(lugar.id); }}
      onPointerLeave={() => setResaltado(null)}
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setResaltado(lugar.id); }}
      onBlur={() => setResaltado(null)}
      onClick={() => { setResaltado(null); irAWaypoint(lugar.id); onElegir?.(); }}
    >{lugar.corto}</button>
  );
}

const GENERALES = ['lugar-parada', 'lugar-ascensor'].map((id) => lugarPorId(id)!);
const CUADRAS = ([1000, 900] as const).map((n) => ({ cuadra: lugarPorId(`cuadra-${n}`)!, casas: casasDe(n) }));

/** Panel «Lugares»: la parada, el Ascensor, las dos cuadras y cada casa por su número. */
export function PanelLugares({ onCerrar }: { onCerrar: () => void }) {
  // en el celular el panel taparía la escena: se cierra al elegir
  const alElegir = () => { if (matchMedia('(max-width: 900px), (max-height: 500px)').matches) onCerrar(); };
  return (
    <aside className="mas lugares" aria-label="Lugares de la avenida">
      <div className="micro">Volar hasta <button type="button" onClick={onCerrar} aria-label="Cerrar lugares">×</button></div>
      <div className="mas-fila">{GENERALES.map((l) => <Boton key={l.id} lugar={l} onElegir={alElegir} />)}</div>
      {CUADRAS.map(({ cuadra, casas }) => (
        <div key={cuadra.id} className="lugares-cuadra">
          <div className="mas-fila"><Boton lugar={cuadra} onElegir={alElegir} /></div>
          <div className="mas-fila lugares-casas">{casas.map((c) => <Boton key={c.id} lugar={c} onElegir={alElegir} />)}</div>
        </div>
      ))}
      <p className="fuentes-mapa">También podés tocar la parada o una casa directamente en la escena.</p>
    </aside>
  );
}

/** Tarjeta del lugar elegido. */
export function TarjetaLugar({ onFoto360 }: { onFoto360?: (toma: string) => void }) {
  const lugar = lugarPorId(useEscena((s) => s.lugar));
  const peaton = useEscena((s) => s.modoNav === 'peaton');
  const { irAWaypoint, setLugar, setModoNav } = useEscena.getState();
  if (!lugar) return null;
  const vecinas = lugar.tipo === 'casa' ? ([-1, 1] as const).map((p) => casaVecina(lugar.id, p)) : [];
  const caminar = () => { setModoNav(peaton ? 'orbital' : 'peaton'); irAWaypoint(lugar.id); };
  return (
    <div className="tarjeta tarjeta-lugar" role="region" aria-label={lugar.titulo}>
      <button type="button" className="tarjeta-cerrar" onClick={() => setLugar(null)} aria-label="Cerrar">×</button>
      <h3>{lugar.titulo}</h3>
      <p className="tarjeta-beneficio">{lugar.datos.join(' · ')}</p>
      <div className="mas-fila">
        <button type="button" onClick={caminar}>{peaton ? 'Ver desde el aire' : 'Verlo a pie'}</button>
        {onFoto360 && <button type="button" onClick={() => onFoto360(lugar.foto360)}>Foto 360° cercana</button>}
      </div>
      {vecinas.length > 0 && (
        <div className="mas-fila lugar-vecinas">
          {vecinas.map((v, i) => <button key={i} type="button" disabled={!v} onClick={() => v && irAWaypoint(v.id)}>{i ? `${v?.corto ?? 'Fin'} →` : `← ${v?.corto ?? 'Fin'}`}</button>)}
        </div>
      )}
      {lugar.tipo === 'casa' && <p className="fuentes-mapa">Frente modelado a partir de Street View: medidas y aberturas aproximadas.</p>}
    </div>
  );
}

/** Hora aproximada de cada punto del deslizador (13 h, 18.30, 19.40 y 21.30 h: verano en Jujuy). */
const hora = (t: number) => {
  const m = Math.round(segunMomento(t, 780, 1110, 1180, 1290) / 5) * 5;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};

/** Deslizador de día a noche. «Nublado» queda aparte: es otro cielo, no otra hora. */
export function DiaNoche() {
  const momento = useEscena((s) => s.momento);
  const nublado = useEscena((s) => s.horario === 'nublado');
  const { setMomento, setHorario } = useEscena.getState();
  return (
    <div className="comparador dia-noche">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
      <input type="range" min={0} max={1} step={0.005} value={momento} onChange={(e) => setMomento(Number(e.target.value))} aria-label="Hora del día" aria-valuetext={`${hora(momento)} h`} />
      <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="currentColor" /></svg>
      <b className="mono">{hora(momento)}</b>
      <button type="button" className={nublado ? 'activo' : ''} aria-pressed={nublado} onClick={() => setHorario(nublado ? 'dia' : 'nublado')}>Nublado</button>
    </div>
  );
}
