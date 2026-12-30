import { useState } from 'react';
import { MEDIA_VERTICAL } from './landingComun';
import './portadaDiaNoche.css';

const IMG = (n: string) => `${import.meta.env.BASE_URL}img/campana/${n}.webp`;

/** Render de la avenida que llena la portada, con su versión de noche encima (se baja al tocar el deslizador). */
export function usePortadaDiaNoche() {
  const [hora, setHora] = useState(0);
  const [pedida, setPedida] = useState(false);
  const pedir = () => setPedida(true);

  const imagen = (
    <div className="pdn">
      <picture>
        <source media={MEDIA_VERTICAL} srcSet={IMG('portada-movil')} />
        <img src={IMG('portada')} alt="Render del modelo 3D: explanada del Ascensor Urbano 2 y la nueva parada sobre Av. Fascio, con la ciudad de fondo" fetchPriority="high" />
      </picture>
      {pedida && (
        <picture className="pdn-noche" style={{ opacity: hora }}>
          <source media={MEDIA_VERTICAL} srcSet={IMG('portada-movil-noche')} />
          <img src={IMG('portada-noche')} alt="" />
        </picture>
      )}
    </div>
  );
  const control = (
    <label className="pdn-control">
      <span aria-hidden="true">Día</span>
      <input type="range" min={0} max={1} step={0.01} value={hora} aria-label="Ver la avenida de día o de noche" aria-valuetext={hora < 0.3 ? 'Día' : hora < 0.7 ? 'Atardecer' : 'Noche'}
        onPointerEnter={pedir} onPointerDown={pedir} onFocus={pedir} onChange={(e) => { pedir(); setHora(Number(e.target.value)); }} />
      <span aria-hidden="true">Noche</span>
    </label>
  );
  return { imagen, control };
}
