"""Convierte los datos de descargar.py en los archivos livianos de public/ciudad/ (ver src/three/escena/Ciudad.tsx).

El tramo modelado a mano (Av. Fascio entre Av. Senador Pérez y Balcarce) manda: la ciudad real se acomoda a sus ejes.
Coordenadas del modelo: X a lo largo de la avenida (+ = Este), Z transversal (+ = Sur), metros; X = -18 es Gral. Lamadrid.
"""
import json, math, struct, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from rasterio.warp import transform as proyectar
from scipy.ndimage import gaussian_filter, map_coordinates
from shapely import STRtree
from shapely.geometry import LineString, Point, Polygon, box, shape
from shapely.ops import transform, unary_union

DATOS, SALIDA = Path(sys.argv[1]), Path(__file__).resolve().parents[2] / 'public/ciudad'
SALIDA.mkdir(exist_ok=True)
azar = np.random.default_rng(7)

# ───────── Coordenadas reales → modelo ─────────
LON0, LAT0 = -65.3071663, -24.1809743  # Fascio y Gral. Lamadrid
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110850
metros = lambda lo, la: ((lo - LON0) * KX, (la - LAT0) * KY)
SP, BA = metros(-65.3085243, -24.1806597), metros(-65.3057618, -24.1813097)
ANG = math.atan2(BA[1] - SP[1], BA[0] - SP[0]); C, S = math.cos(ANG), math.sin(ANG)
# El modelo usa cuadras de 130 m entre ejes (las reales miden 142 y 147): se ajusta el largo entre esas esquinas y el resto se corre.
XR, XM = [-math.hypot(*SP), 0, math.hypot(*BA)], [-148, -18, 112]
XR, XM = [XR[0] - 9e4, *XR, XR[2] + 9e4], [XM[0] - 9e4, *XM, XM[2] + 9e4]
# Al sur la cuadrícula real llega a la avenida unos 17° torcida; las transversales del modelo salen a 90°. Se endereza de a poco.
def torcer(z):
    z = np.maximum(z, 0); t = np.clip((z - 130) / 200, 0, 1)
    return 0.31 * np.where(z < 130, z, 130 + 200 * (t - t * t / 2))
def a_modelo(lo, la, *_):
    lo, la = np.asarray(lo, float), np.asarray(la, float)
    e, n = (lo - LON0) * KX, (la - LAT0) * KY
    x, z = e * C + n * S, e * S - n * C
    return np.interp(x, XR, XM) - torcer(z), z
def a_real(x, z):
    xr = np.interp(x + torcer(z), XM, XR)
    return LON0 + (xr * C + z * S) / KX, LAT0 + (xr * S - z * C) / KY

# ───────── Relieve ─────────
def cota(z14, lo, la):
    d = REL[z14]; n = 256 * 2 ** z14
    px = (lo + 180) / 360 * n - d['ox']; py = (1 - np.arcsinh(np.tan(np.radians(la))) / np.pi) / 2 * n - d['oy']
    return map_coordinates(d['a'], [py - .5, px - .5], order=1, mode='nearest')
REL = {k: dict(np.load(DATOS / f'relieve{k}.npz')) for k in (14, 12)}
REL[14]['a'] = gaussian_filter(REL[14]['a'], 5)  # ~45 m: quita el ruido de techos y árboles
REL[12]['a'] = gaussian_filter(REL[12]['a'], 1)
BASE = float(cota(14, *a_real(np.array([-18.]), np.array([30.])))[0])
suave = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
def altura(x, z):
    """Cota del suelo en el modelo: plana en la avenida, barranca de 22 m al norte y relieve real alrededor."""
    k = suave((-11.7 - z) / 32); manual = -22 * k
    dx, dz = np.maximum(np.abs(x) - 330, 0), np.where(z > 0, np.maximum(z - 130, 0), np.maximum(-z - 60, 0))
    w = suave(np.hypot(dx, dz) / 260)
    return manual * (1 - w) + (cota(14, *a_real(x, z)) - BASE) * w

N, L = 257, 1600
eje = np.linspace(-L, L, N); gx, gz = np.meshgrid(eje, eje)
cerca = altura(gx, gz)
M, LL = 257, 20000
eje2 = np.linspace(-LL, LL, M); fx, fz = np.meshgrid(eje2, eje2)
lejos = cota(12, *a_real(fx, fz)) - BASE
dentro = np.maximum(np.abs(fx), np.abs(fz)) < L + 400
lejos = np.where(dentro, lejos - 6, lejos)
(SALIDA / 'relieve.bin').write_bytes(struct.pack('<4H', N, L, M, LL) + np.round(cerca * 10).astype('<i2').tobytes() + np.round(lejos * 2).astype('<i2').tobytes())
print('cerca', cerca.min(), cerca.max(), 'lejos', lejos.min(), lejos.max())

# ───────── Capas vectoriales ─────────
def leer(f):
    for r in json.loads((DATOS / f).read_text())['features']:
        yield transform(a_modelo, shape(r['geometry'])), r['properties']
MARCO = box(-L, -L, L, L)
ANCHOS = {'motorway': 16, 'trunk': 15, 'primary': 13, 'secondary': 11, 'tertiary': 10, 'residential': 8.5, 'unclassified': 8, 'living_street': 7, 'service': 4.5, 'pedestrian': 6}
PEATONAL = {'footway': 2, 'path': 1.6, 'steps': 2, 'cycleway': 2}
calles = [(g, p['class']) for g, p in leer('calles.json') if p.get('class') and g.intersects(MARCO)]
vias = [(g, ANCHOS[c]) for g, c in calles if c in ANCHOS]
verdes = [(g, p.get('class')) for g, p in leer('uso.json') if g.geom_type.endswith('Polygon') and g.intersects(MARCO) and p.get('class') in ('park', 'recreation_ground', 'grass', 'garden', 'pitch', 'playground', 'cemetery', 'nature_reserve', 'plaza')]
agua = [(g, p.get('class')) for g, p in leer('agua.json') if g.intersects(MARCO)]

# Lo que ya está modelado a mano: tramo de la avenida con sus frentes y barranca, y las transversales.
MANUAL = unary_union([box(-256, -47, 256, 26.5), box(-L, -10.5, L, 10.5)] + [box(c - a / 2 - 2.8, 0, c + a / 2 + 2.8, 124) for c, a in ((-148, 14), (-18, 10), (112, 10))])

# ───────── Edificios ─────────
CENTRO = a_modelo(-65.2995, -24.1857)  # Plaza Belgrano
edificios = []
for g, p in leer('edificios.json'):
    if g.geom_type == 'MultiPolygon': g = max(g.geoms, key=lambda q: q.area)
    c = g.centroid; d = math.hypot(c.x, c.y)
    if max(abs(c.x), abs(c.y)) > L - 20 or g.area < (12 if d < 500 else 28): continue
    if g.intersects(MANUAL):  # se recorta contra la línea municipal de lo modelado a mano
        g = g.buffer(0).difference(MANUAL)
        if g.geom_type == 'MultiPolygon': g = max(g.geoms, key=lambda q: q.area)
        if g.is_empty or g.area < 25 or g.buffer(-1.5).is_empty: continue
        g = Polygon(g.exterior)
    if d < 600: q = g.simplify(0.5)
    else:
        q = g.minimum_rotated_rectangle if g.area < 700 or d > 1100 else g.simplify(1.5)
    q = Polygon(q.exterior).buffer(0)
    if q.geom_type != 'Polygon' or q.is_empty: continue
    q = Polygon(q.exterior) if q.exterior.is_ccw else Polygon(list(q.exterior.coords)[::-1])
    pts = list(q.exterior.coords)[:-1]
    if len(pts) > 40: pts = list(q.simplify(2).exterior.coords)[:-1]
    # Altura: la real si está cargada; si no, estimada por tamaño y cercanía al centro.
    h = p.get('height') or (p.get('num_floors') or 0) * 3.1
    if not h:
        cen = math.exp(-(math.hypot(c.x - CENTRO[0], c.y - CENTRO[1]) / 550) ** 2); r = azar.random()
        if g.area < 45: pisos = 1
        elif 140 < g.area < 900 and r < .22 * cen: pisos = int(azar.integers(4, 12))
        elif r < .22 + .3 * cen: pisos = 2
        elif r < .27 + .45 * cen: pisos = 3
        else: pisos = 1
        h = pisos * 3.1 + (.6 if g.area > 45 else -.4)
    x, z = np.array(pts).T
    base = float(altura(x, z).min())
    edificios.append((d, base, h, int(azar.integers(256)), pts))
edificios.sort(key=lambda e: e[0])
partes = [struct.pack('<I', len(edificios))]
for _, b, h, s, pts in edificios:
    partes.append(struct.pack('<hBBBx', round(b * 10), min(255, round(h * 4)), s, len(pts)) + np.round(np.array(pts) * 10).astype('<i2').tobytes())
(SALIDA / 'edificios.bin').write_bytes(b''.join(partes))
print('edificios', len(edificios), 'vértices', sum(len(e[4]) for e in edificios))

# ───────── Árboles ─────────
huellas = [Polygon(e[4]) for e in edificios]; ind = STRtree(huellas)
asfalto = [g.buffer(w / 2 + .4) for g, w in vias]; indv = STRtree(asfalto)
libre = lambda p, r=2.0: not len(ind.query(p.buffer(r), 'intersects')) and not len(indv.query(p, 'intersects')) and not MANUAL.contains(p)
arboles = []
for g, w in vias:
    if w > 11 or g.length < 25: continue
    for lado in (-1, 1):
        s = 6 + azar.random() * 8
        while s < g.length - 5:
            a, b = g.interpolate(s), g.interpolate(s + 1)
            if azar.random() < .6:
                p = Point(a.x - lado * (b.y - a.y) * (w / 2 + 1.3), a.y + lado * (b.x - a.x) * (w / 2 + 1.3))
                if libre(p, .8): arboles.append((p.x, p.y, .55 + azar.random() * .4))
            s += 9 + azar.random() * 8
def sembrar(zona, metros2, e0, e1):
    x0, z0, x1, z1 = zona.bounds
    for _ in range(int((x1 - x0) * (z1 - z0) / metros2)):
        p = Point(x0 + azar.random() * (x1 - x0), z0 + azar.random() * (z1 - z0))
        if zona.contains(p) and libre(p): arboles.append((p.x, p.y, e0 + azar.random() * (e1 - e0)))
for g, c in verdes:
    if c not in ('pitch', 'cemetery', 'nature_reserve'): sembrar(g.intersection(MARCO), 130, .7, 1.4)
sembrar(box(-420, -46, -256, -14), 45, .9, 1.7); sembrar(box(256, -46, 480, -14), 45, .9, 1.7)
for g, c in agua:
    if g.geom_type == 'LineString' and c == 'river': sembrar(g.buffer(75).difference(g.buffer(38)).intersection(MARCO), 160, .8, 1.6)
# patios de las manzanas
sembrar(MARCO, 420, .45, 1.0); sembrar(box(-420, 26, 420, 420), 170, .4, .85); sembrar(box(-420, -420, 420, -48), 210, .4, .85)
arboles.sort(key=lambda a: math.hypot(a[0], a[1])); arboles = arboles[:14000]
A = np.array(arboles); y = altura(A[:, 0], A[:, 1])
reg = np.zeros((len(A), 4), '<i2'); reg[:, 0], reg[:, 1], reg[:, 2], reg[:, 3] = np.round(A[:, 0] * 10), np.round(y * 10), np.round(A[:, 1] * 10), np.round(A[:, 2] * 100)
(SALIDA / 'arboles.bin').write_bytes(reg.tobytes()); print('árboles', len(A))

huellas_h = [(Polygon(e[4]), e[2]) for e in edificios]

# ───────── Imágenes del suelo ─────────
sat = np.asarray(Image.open(DATOS / 'satelite.png').convert('RGB')).astype(np.float32)
def satelital(x, z):
    lo, la = a_real(x, z); e, n = proyectar('EPSG:4326', 'EPSG:32720', lo.ravel(), la.ravel())
    col = (np.array(e) - (265640 - 24000)) / 10 - .5; fil = ((7323745 + 24000) - np.array(n)) / 10 - .5
    return np.stack([map_coordinates(sat[..., k], [fil, col], order=1, mode='nearest').reshape(x.shape) for k in range(3)], -1)
P = 2048
def malla(l, n): e = (np.arange(n) + .5) / n * 2 * l - l; return np.meshgrid(e, e)
def tono(a):  # la imagen viene oscura y muy verde: se aclara y se baja la saturación
    a = 255 * (a / 255) ** .72; g = a.mean(-1, keepdims=True); return np.clip((g + (a - g) * .8) * [1.1, 1.02, .9], 0, 255)
Image.fromarray(tono(satelital(*malla(LL, P))).astype(np.uint8)).save(SALIDA / 'lejos.webp', quality=80)

K = 4096; e = K / (2 * L); aPx = lambda g: [((x + L) * e, (z + L) * e) for x, z in g.coords]
fondo = tono(satelital(*malla(L, 512))); fondo = np.asarray(Image.fromarray(fondo.astype(np.uint8)).resize((K, K), Image.BICUBIC)).astype(np.float32)
verdor = np.clip((fondo[..., 1] - (fondo[..., 0] + fondo[..., 2]) / 2) / 14, 0, 1)[..., None]
ruido = gaussian_filter(azar.standard_normal((K, K)).astype(np.float32), 1.2)[..., None] * 9 + gaussian_filter(azar.standard_normal((K, K)).astype(np.float32), 9, )[..., None] * 90
urbano = np.array([150, 144, 134]) * (1 - verdor) + np.array([88, 104, 62]) * verdor
img = Image.fromarray(np.clip(fondo * .45 + urbano * .55 + ruido, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(img)
def poligono(g, col):
    for q in getattr(g, 'geoms', [g]):
        if q.geom_type == 'Polygon' and not q.is_empty:
            d.polygon(aPx(q.exterior), fill=col)
def linea(g, w, col):
    for q in getattr(g, 'geoms', [g]):
        if q.geom_type != 'LineString': continue
        d.line(aPx(q), fill=col, width=max(1, round(w * e)), joint='curve')
        for x, y in (aPx(q)[0], aPx(q)[-1]): r = w * e / 2; d.ellipse([x - r, y - r, x + r, y + r], fill=col)
for g, c in verdes:
    if c != 'nature_reserve': poligono(g, {'pitch': (98, 118, 66), 'cemetery': (140, 140, 124)}.get(c, (92, 110, 60)))
for g, c in agua:
    if g.geom_type == 'LineString' and c == 'river': linea(g, 62, (150, 140, 122)); linea(g, 9, (112, 118, 112))
    elif g.geom_type.endswith('Polygon'): poligono(g, (84, 116, 122))
poligono(box(-256, -47, 256, -11), (88, 104, 58)); poligono(box(-420, -46, -256, -12), (86, 102, 58)); poligono(box(256, -46, 480, -12), (86, 102, 58))
for g, w in vias: linea(g, w + (5 if w > 5 else 1), (166, 160, 150))
for g, c in calles:
    if c in PEATONAL: linea(g, PEATONAL[c], (170, 163, 150))
for g, w in vias: linea(g, w, (84, 85, 88))
# Sombra de cada edificio con el sol de la escena (Entorno.tsx, horario de día): apoya la ciudad en el piso sin costo en el visor
sombra = Image.new('L', (K, K), 0); ds = ImageDraw.Draw(sombra)
for g, h in huellas_h:
    q = np.array(g.exterior.coords); punta = q + np.array([28, 42]) / 60 * h
    for i in range(len(q) - 1): ds.polygon([((x + L) * e, (z + L) * e) for x, z in (q[i], q[i + 1], punta[i + 1], punta[i])], fill=255)
    ds.polygon([((x + L) * e, (z + L) * e) for x, z in punta], fill=255)
sombra = np.asarray(sombra.filter(ImageFilter.GaussianBlur(.8))).astype(np.float32)[..., None] / 255
a = np.asarray(img).astype(np.float32) * (1 - .42 * sombra) + azar.standard_normal((K, K, 1)).astype(np.float32) * 4
img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
img.save(SALIDA / 'suelo.webp', quality=62); img.resize((2048, 2048), Image.LANCZOS).save(SALIDA / 'suelo-2048.webp', quality=66)
for f in sorted(SALIDA.iterdir()): print(f.name, f.stat().st_size // 1024, 'KB')
