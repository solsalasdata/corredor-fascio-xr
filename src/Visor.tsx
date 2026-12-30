import { useRef, useState } from 'react';
import { propuestaConfig } from './config/propuestaConfig';
import { Escena } from './three/Escena';
import { Interfaz } from './ui/Interfaz';
import { EntradaLentes } from './ui/EntradaLentes';
import { useEscena, type Horario } from './store/useEscena';

const HORARIOS: Horario[] = ['dia', 'dorada', 'tarde', 'noche', 'nublado'];

/** `lentes`: entrada simple para anteojos de VR o realidad mixta (`?view=lentes`) en lugar de la interfaz del visor. `luz`: horario inicial pedido por URL (`?luz=dorada`). `stand`: entra directo al Modo Stand (recorrido automático) en lugar del modo de navegación inicial. */
export default function Visor({ onVolver, stand = false, lentes = false, vista3D, luz, onFoto360 }: { onVolver: () => void; onFoto360?: (toma: string) => void; stand?: boolean; lentes?: boolean; vista3D?: string | null; luz?: string | null }) {
  const raiz = useRef<HTMLDivElement>(null);
  const conLentes = useEscena((s) => s.conLentes);
  useState(() => {
    useEscena.setState({ modoNav: stand ? 'recorrido' : propuestaConfig.escena.modoInicial, waypoint: null });
    if (lentes) useEscena.setState({ modoNav: 'orbital' });
    if (HORARIOS.includes(luz as Horario)) useEscena.getState().setHorario(luz as Horario);
    if (!stand && vista3D) useEscena.getState().irAWaypoint(vista3D, true);
  });
  return (
    <div className="app" ref={raiz}>
      {(!lentes || conLentes) && <Escena />}
      {lentes
        ? <EntradaLentes onVolver={onVolver} />
        : <Interfaz onVolver={onVolver} onFoto360={onFoto360} onEnfocarVisor={() => raiz.current?.querySelector('canvas')?.focus()} />}
    </div>
  );
}
