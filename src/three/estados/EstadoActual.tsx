import * as THREE from 'three';
import { T, CALLES, bordes, sobreCalle } from '../../config/trazado';
import { CRUCES_FASCIO, SENDA_TRANSVERSAL } from '../modulos/Accesibilidad';
import { GrupoContext, materiales } from '../util/materiales';
import { useEscena } from '../../store/useEscena';
import { Arbol, Bloque, Caja, Cartel, Cordon, Luminaria } from '../escena/Elementos';
import { Auto } from '../escena/Vehiculos';
import { Cebra, CebraX, TRAMOS_X, veredaNorte } from '../escena/Calle';
import { BusEnParada } from './BusEnParada';

/** Refugios existentes (~944 antes de Lamadrid y ~1026 pasando Lamadrid): son los que la propuesta transforma. */
export const REFUGIOS_EXISTENTES = [T.paradaX + 1, T.paradaSecundariaX];
/** Eje de los refugios existentes sobre la vereda norte (z). */
export const Z_REFUGIO_EXISTENTE = -10.35;

/** Chapa curva del refugio existente, vista por afuera y por adentro (la de adentro lleva las caras y las normales invertidas). */
const CHAPA_REFUGIO = [false, true].map((adentro) => {
  const g = new THREE.CylinderGeometry(1.25, 1.25, 4.6, 20, 1, true, Math.PI * 0.3, Math.PI * 0.7);
  if (adentro) {
    g.index!.array.reverse();
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  }
  return g;
});

/**
 * ESTADO ACTUAL: vereda angosta y gastada, parada mínima sin tecnología,
 * iluminación escasa de sodio y colectivo detenido sobre el carril general.
 */
export function EstadoActual({ sinNodo = false }: { sinNodo?: boolean }) {
  const m = materiales('actual');
  const ar = useEscena((s) => s.enAR);
  const H = T.medioAnchoCalzada, F = T.lineaFachada, hc = T.alturaCordon;
  return (
    <GrupoContext.Provider value="actual">
      <group name="estado-actual" userData={{ grupo: 'actual' }}>
        {!ar && <>
        {/* Vereda angosta existente */}
        {TRAMOS_X.map(([x0, x1], i) => (
          <group key={i}>
            <Bloque x={[x0, x1]} y={[0, hc]} z={[H + 0.15, F]} m={m.veredaVieja} esc={1.2} sombra={false} />
            <Cordon x={[x0, x1]} z={[H, H + 0.15]} alto={hc} calle={-1} m={m.hormigon} />
          </group>
        ))}
        {/* Vereda norte existente (balcón sobre la barranca) */}
        {veredaNorte(-H).map((r, i) => (
          <group key={'n' + i}>
            <Bloque x={[r.x0, r.x1]} y={[0, hc]} z={[-F, -H - 0.15]} m={m.veredaVieja} esc={1.2} sombra={false} />
            <Cordon x={[r.x0, r.x1]} z={[-H - 0.15, -H]} alto={hc} calle={1} m={m.hormigon} />
          </group>
        ))}
        {/* Demarcación gastada */}
        {CRUCES_FASCIO.map((c) => <Cebra key={c.calle} x0={c.x0} x1={c.x1} z0={-H} z1={H} m={m.pinturaGastada} />)}
        {CALLES.map((c) => <CebraX key={c.id} x0={bordes(c)[0]} x1={bordes(c)[1]} z0={SENDA_TRANSVERSAL.z0} z1={SENDA_TRANSVERSAL.z1} m={m.pinturaGastada} />)}
        {/* Bacheos */}
        {[[-14, 5.5, 2.4, 1.6], [8, 2.1, 1.8, 1.2], [-37, 7.4, 3, 1.4]].map(([x, z, w, d], i) => (
          <Caja key={i} p={[x, 0.004, z]} s={[w, 0.008, d]} m={m.hormigonOscuro} sombra={false} />
        ))}

        </>}
        {!ar && <>
        {/* Iluminación escasa (sodio) */}
        {[-118, -48, 12, 52, 92, 140].map((x) => (
          <Luminaria key={x} position={[x, hc, H + 0.45]} tipo="sodio" haciaZ={-1} />
        ))}
        {/* Arbolado escaso */}
        <Arbol position={[-30, hc, 9.8]} tipo="seco" escala={0.75} semilla={5} />
        <Arbol position={[19, hc, 9.8]} tipo="verde" escala={0.7} semilla={8} />
        <Arbol position={[-55, hc, 9.8]} tipo="seco" escala={0.8} semilla={9} />

        {/* Autos particulares estacionados en fila sobre la vereda SUR (relevamiento Street View) */}
        {[-162, -126, -104, -84, -58, -44, -31, 6.5, 14, 21, 48, 61, 76, 96, 126, 142].filter((x) => !sobreCalle(x - 2.5, x + 2.5) && !CRUCES_FASCIO.some((c) => x + 2.5 > c.x0 && x - 2.5 < c.x1)).map((x, i) => (
          <Auto key={x} position={[x, 0, 7.8]} pintura={i} haz={false} />
        ))}

        </>}
        {/* Refugios metálicos curvos existentes en la vereda norte: sin pantalla ni dársena.
            El cordón norte es de hormigón gris y solo está pintado de amarillo frente a cada parada. */}
        {REFUGIOS_EXISTENTES.slice(sinNodo ? 1 : 0, ar ? 1 : 2).map((x) => (
          <group key={x}>
            <group name="refugio-existente" position={[x, hc, Z_REFUGIO_EXISTENTE]}>
              {CHAPA_REFUGIO.map((geo, i) => (
                <mesh key={i} position={[0, 1.2, 0]} rotation={[0, 0, Math.PI / 2]} geometry={geo} material={m.aceroOscuro} castShadow />
              ))}
              {[-2.25, 0, 2.25].map((dx) => <Caja key={dx} p={[dx, 0.6, -1.22]} s={[0.07, 1.2, 0.07]} m={m.aceroOscuro} />)}
              {[-2.25, 2.25].map((dx) => <Caja key={dx} p={[dx, 1.2, 0.72]} s={[0.06, 2.4, 0.06]} m={m.aceroOscuro} />)}
              <Caja p={[0, 0.45, -0.75]} s={[3.6, 0.06, 0.38]} m={m.aceroOxidado} />
              {[-1.5, 1.5].map((dx) => <Caja key={dx} p={[dx, 0.22, -0.75]} s={[0.06, 0.44, 0.34]} m={m.aceroOxidado} />)}
              <Cartel texto="PARADA" ancho={0.5} alto={0.26} position={[2.25, 2.25, 0.76]} fondo="#2b4e86" />
            </group>
            <Caja p={[x, hc / 2, -H + 0.004]} s={[12, hc, 0.01]} m={m.pinturaAmarilla} esc={1.5} sombra={false} />
            <Caja p={[x, hc + 0.003, -H - 0.075]} s={[12, 0.008, 0.15]} m={m.pinturaAmarilla} esc={1.5} sombra={false} />
          </group>
        ))}
        {/* Colectivo detenido en el carril general con un auto trabado detrás */}
        {!sinNodo && <BusEnParada autoDetras />}
      </group>
    </GrupoContext.Provider>
  );
}
