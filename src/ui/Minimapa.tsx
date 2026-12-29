import { useEffect, useRef, useState } from 'react';
import { T, CALLES, bordes, MEDIO_LARGO, NOMBRE_AVENIDA, LINEA_BUS, LINEA_GENERAL, tramos } from '../config/trazado';
import { PLAZA_ASCENSOR } from '../three/escena/AscensorUrbano';
import { CRUCES_FASCIO } from '../three/modulos/Accesibilidad';
import { poseCamara } from '../three/PoseCamara';

const Z0 = -34, Z1 = 40;
/** 'AV. SENADOR PÉREZ' → 'Av. Senador Pérez' (sin mayúsculas sostenidas en la planta). */
const titulo = (t: string) => t.toLowerCase().replace(/(^|[\s.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

/** Planta CAD del tramo real: Av. Senador Pérez – Gral. Lamadrid – Balcarce (norte arriba). */
export function Minimapa() {
  const dialogo = useRef<HTMLDialogElement>(null);
  const [grande, setGrande] = useState(false);
  return (
    <>
      <button className="minimapa-abrir" type="button" aria-label="Ampliar planta del tramo" onClick={() => { dialogo.current?.showModal(); setGrande(true); }}>
        <Plano />
      </button>
      <dialog ref={dialogo} className="minimapa-dialogo" aria-label="Planta ampliada del tramo" onClose={() => setGrande(false)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <form method="dialog"><button type="submit" autoFocus>Cerrar planta ampliada</button></form>
        {grande && <Plano grande />}
      </dialog>
    </>
  );
}

function Plano({ grande = false }: { grande?: boolean }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 150);
    return () => clearInterval(id);
  }, []);
  const H = T.medioAnchoCalzada, F = T.lineaFachada, L = MEDIO_LARGO;
  const P = PLAZA_ASCENSOR;
  const cx = Math.max(-L, Math.min(L, poseCamara.x)), cz = Math.max(Z0, Math.min(Z1, poseCamara.z));
  return (
    <svg className="minimapa" role="img" viewBox={`${-L} ${Z0} ${2 * L} ${Z1 - Z0}`} preserveAspectRatio="xMidYMid meet" aria-label="Planta del tramo de Av. Fascio, con el ascensor y las paradas">
      <rect x={-L} y={Z0} width={2 * L} height={Z1 - Z0} fill="#0a1f3a" />
      <rect x={-L} y={Z0} width={2 * L} height={-F - Z0} fill="#17324a" />
      <text x={-L + 4} y={Z0 + 7} className="mm-zona">Barranca · B° Belgrano</text>
      <rect x={-L} y={F} width={2 * L} height={Z1 - F} fill="#12294a" />
      <rect x={-L} y={-H} width={2 * L} height={2 * H} fill="#081a33" />
      <rect x={-L} y={-F} width={2 * L} height={F - H} fill="#27456b" />
      <rect x={-L} y={H} width={2 * L} height={F - H} fill="#27456b" />
      {CALLES.map((c) => {
        const [a] = bordes(c);
        return (
          <g key={c.id}>
            <rect x={a} y={c.cruza ? Z0 : H} width={c.ancho} height={c.cruza ? Z1 - Z0 : Z1 - H} fill="#081a33" />
            <text className="mm-calle" transform={`translate(${c.x + 1.6} ${Z1 - 3}) rotate(-90)`}>{titulo(c.nombre)}</text>
          </g>
        );
      })}
      {/* Sección vial: carril exclusivo bus (norte) + 2 carriles generales, separados por 2 líneas discontinuas */}
      {tramos('norte').map(([a, b]) => (
        <rect key={'bus' + a} x={a} y={-T.cordonPropuesta} width={b - a} height={T.cordonPropuesta + LINEA_BUS} fill="#8a3b2a" opacity={0.85} />
      ))}
      {[LINEA_BUS, LINEA_GENERAL].map((z) => (
        <line key={z} x1={-L} x2={L} y1={z} y2={z} stroke="#e8eef4" strokeWidth={0.35} strokeDasharray="3 5" />
      ))}
      <text x={-50} y={(LINEA_BUS - T.cordonPropuesta) / 2 + 1.2} className="mm-bus">SOLO BUS</text>
      {CRUCES_FASCIO.map((c) => (
        <rect key={c.calle} x={c.x0} y={-H} width={c.x1 - c.x0} height={2 * H} fill={grande ? 'url(#cebra-g)' : 'url(#cebra)'} />
      ))}
      <defs>
        <pattern id={grande ? 'cebra-g' : 'cebra'} width="4" height="1.6" patternUnits="userSpaceOnUse">
          <rect width="4" height="0.8" fill="#e8eef4" />
        </pattern>
      </defs>
      <rect x={P.x0} y={P.z0} width={P.x1 - P.x0} height={P.z1 - P.z0} fill="#5d7696" />
      <rect x={P.x0 + 13} y={P.z0 - 10} width={4.6} height={4.2} fill="#9fb4cc" />
      <text x={P.x1 + 2} y={P.z0 + 5} className="mm-hito">Ascensor Urbano 2</text>
      <text x={-L + 30} y={(LINEA_BUS + LINEA_GENERAL) / 2 + 1.4} className="mm-av">← {titulo(NOMBRE_AVENIDA)} · sentido único</text>
      {[T.paradaX, T.paradaSecundariaX].map((x, i) => (
        <rect key={x} x={x - 3.6} y={-F + 0.4} width={7.2} height={2.6} fill={i ? '#008FD5aa' : '#008FD5'} />
      ))}
      {[T.paradaX + 6.5 - 9, T.paradaSecundariaX + 6.5 - 9].map((x) => <rect key={'d' + x} x={x} y={-T.cordonPropuesta + 0.2} width={18} height={T.cordonPropuesta + LINEA_BUS - 0.4} fill="none" stroke="#D62828" strokeWidth={0.5} />)}
      <text x={T.paradaX - 4} y={-F - 2} className="mm-hito">Nodo educativo</text>
      <text x={T.paradaSecundariaX - 4} y={-F - 2} className="mm-hito">Parada apoyo</text>
      <g transform={`translate(${cx} ${cz})`}>
        <line x1={0} y1={0} x2={poseCamara.dx * 9} y2={poseCamara.dz * 9} stroke="#ffffff" strokeWidth={1.2} />
        <circle r={2.4} fill="#008FD5" stroke="#fff" strokeWidth={0.6} />
      </g>
      <text x={L - 8} y={Z0 + 7} className="mm-norte">N ▲</text>
    </svg>
  );
}
