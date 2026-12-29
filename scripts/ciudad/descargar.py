"""Baja los datos abiertos con los que se arma el entorno real de Av. Fascio (edificios, calles, ríos, relieve, satélite).

Uso:  pip install pyarrow shapely requests numpy pillow rasterio scipy
      python3 scripts/ciudad/descargar.py /tmp/ciudad      (deja todo en esa carpeta)
      python3 scripts/ciudad/generar.py /tmp/ciudad        (escribe public/ciudad/)

Fuentes: Overture Maps (edificios de OpenStreetMap, Google Open Buildings y Microsoft; calles de OpenStreetMap; ODbL),
Terrain Tiles de AWS (relieve) y Copernicus Sentinel-2 (imagen satelital). Ver public/ciudad/LICENCIAS.md.
"""
import concurrent.futures as cf, io, json, math, re, sys
from pathlib import Path
import numpy as np, pyarrow.compute as pc, pyarrow.parquet as pq, rasterio, requests
from PIL import Image
from rasterio.windows import from_bounds
from shapely import wkb
from shapely.geometry import mapping

SALIDA = Path(sys.argv[1]); SALIDA.mkdir(parents=True, exist_ok=True)
OVERTURE, VERSION = 'https://overturemaps-us-west-2.s3.amazonaws.com/', '2026-12-16.0'
CAJA = (-65.325, -24.205, -65.285, -24.165)  # oeste, sur, este, norte
ESCENA = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/20/K/KU/2025/2/S2C_20KKU_20250203_0_L2A/TCI.tif'
s = requests.Session()
s.mount('https://', requests.adapters.HTTPAdapter(pool_maxsize=16, max_retries=4))


class Remoto(io.RawIOBase):
    """Archivo remoto leído por rangos (solo se baja lo necesario del Parquet)."""
    def __init__(self, clave, largo): self.u, self.n, self.p, self.cola = OVERTURE + clave, largo, 0, None
    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.p
    def seek(self, x, desde=0): self.p = {0: x, 1: self.p + x, 2: self.n + x}[desde]; return self.p
    def _rango(self, a, b):
        r = s.get(self.u, headers={'Range': f'bytes={a}-{b}'}); r.raise_for_status(); return r.content
    def read(self, n=-1):
        if n < 0: n = self.n - self.p
        if n <= 0: return b''
        ini = max(0, self.n - (1 << 20))
        if self.p >= ini:
            if self.cola is None: self.cola = self._rango(ini, self.n - 1)
            d = self.cola[self.p - ini:self.p - ini + n]
        else: d = self._rango(self.p, min(self.n, self.p + n) - 1)
        self.p += len(d); return d
    def readinto(self, b): d = self.read(len(b)); b[:len(d)] = d; return len(d)


def capa(tema, tipo, destino, columnas):
    W, S, E, N = CAJA
    claves, sig = [], ''
    while True:
        x = s.get(OVERTURE, params={'list-type': '2', 'prefix': f'release/{VERSION}/theme={tema}/type={tipo}/', **({'continuation-token': sig} if sig else {})}).text
        claves += [(k, int(z)) for k, z in re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>', x)]
        m = re.search(r'<NextContinuationToken>([^<]+)', x)
        if not m: break
        sig = m[1]
    def leer(a):
        f = pq.ParquetFile(Remoto(*a)); md = f.metadata
        ix = {md.schema.column(i).path: i for i in range(md.num_columns)}
        def toca(i):
            st = lambda c: md.row_group(i).column(ix['bbox.' + c]).statistics
            return st('xmin').min <= E and st('xmax').max >= W and st('ymin').min <= N and st('ymax').max >= S
        g = [i for i in range(md.num_row_groups) if toca(i)]
        if not g: return []
        t = f.read_row_groups(g, columns=[c for c in ['geometry', 'bbox', *columnas] if c in f.schema_arrow.names])
        b = {c: pc.struct_field(t['bbox'], c) for c in ('xmin', 'xmax', 'ymin', 'ymax')}
        return t.filter(pc.and_(pc.and_(pc.less_equal(b['xmin'], E), pc.greater_equal(b['xmax'], W)), pc.and_(pc.less_equal(b['ymin'], N), pc.greater_equal(b['ymax'], S)))).to_pylist()
    with cf.ThreadPoolExecutor(12) as ex: filas = [d for r in ex.map(leer, claves) for d in r]
    rasgos = []
    for d in filas:
        d.pop('bbox'); rasgos.append({'type': 'Feature', 'geometry': mapping(wkb.loads(d.pop('geometry'))), 'properties': d})
    (SALIDA / destino).write_text(json.dumps({'type': 'FeatureCollection', 'features': rasgos}, default=str))
    print(destino, len(rasgos))


def relieve(z, caja):
    W, S, E, N = caja; n = 2 ** z
    px = lambda lo, la: ((lo + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(la))) / math.pi) / 2 * n)
    (x0, y0), (x1, y1) = px(W, N), px(E, S)
    X, Y = range(int(x0), int(x1) + 1), range(int(y0), int(y1) + 1)
    def tesela(q):
        r = s.get(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{q[0]}/{q[1]}.png'); r.raise_for_status()
        a = np.asarray(Image.open(io.BytesIO(r.content)).convert('RGB')).astype(np.float32)
        return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    with cf.ThreadPoolExecutor(12) as ex: t = list(ex.map(tesela, [(x, y) for y in Y for x in X]))
    k = len(X)
    np.savez(SALIDA / f'relieve{z}.npz', a=np.vstack([np.hstack(t[i * k:(i + 1) * k]) for i in range(len(Y))]), ox=X[0] * 256, oy=Y[0] * 256)
    print('relieve', z)


capa('buildings', 'building', 'edificios.json', ['height', 'num_floors', 'class', 'names'])
capa('transportation', 'segment', 'calles.json', ['class', 'names'])
capa('base', 'water', 'agua.json', ['class', 'names'])
capa('base', 'land_use', 'uso.json', ['class', 'names'])
relieve(14, (-65.35, -24.23, -65.26, -24.14))
relieve(12, (-65.56, -24.42, -65.05, -23.95))
with rasterio.open(ESCENA) as f:
    x, y = 265640, 7323745  # Av. Fascio en UTM 20S
    a = f.read(window=from_bounds(x - 24000, y - 24000, x + 24000, y + 24000, f.transform), boundless=True, fill_value=0)
    Image.fromarray(np.moveaxis(a, 0, -1)).save(SALIDA / 'satelite.png')
    print('satelite', a.shape)
