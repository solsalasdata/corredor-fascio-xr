"""
Render fotorrealista de la escena con trazado de rayos (Blender Cycles), como Lumion o V-Ray.

Uso (con Blender instalado como módulo de Python, `pip install bpy`):
    python scripts/render/render.py escena.glb tomas.json carpeta_salida [muestras]

`escena.glb` sale de `node scripts/render/exportar-escena.mjs`.
`tomas.json` es una lista de tomas en coordenadas de la escena web (Y arriba):
    [{"nombre": "parada", "pos": [14, 1.7, 6], "mira": [-6, 1.2, -10], "fov": 55, "w": 1600, "h": 900},
     {"nombre": "parada-360", "pos": [2, 1.65, -8.6], "pano": true, "w": 4096, "h": 2048}]
`fov` es el campo vertical en grados (igual que la cámara de three.js).
Con `"estereo": true` un panorama sale en dos imágenes (`nombre_L.png` y `nombre_R.png`, una por ojo) para verlo con
profundidad en los anteojos.
Variables: `EXPO` (exposición), `CIELO_HDR` (foto de cielo opcional), `SOL` (dirección del sol en coordenadas de la escena web) y `NOCHE=1` (cielo nocturno, luna y
farolas encendidas; usar una escena exportada con horario `noche`).
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

glb, tomas_json, salida = sys.argv[1:4]
muestras = int(sys.argv[4]) if len(sys.argv) > 4 else 96

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
escena = bpy.context.scene
NOCHE = os.environ.get('NOCHE') == '1'


def tb(p):
    """three.js (Y arriba) → Blender (Z arriba)."""
    return Vector((p[0], -p[2], p[1]))


# ── Limpieza: las luces de la web se reemplazan por sol + cielo físicos ──
for o in list(bpy.data.objects):
    if o.type in {'LIGHT', 'CAMERA'}:
        bpy.data.objects.remove(o, do_unlink=True)


# ── Materiales ──
# El importador de glTF ya multiplica el color por vértice (sombra interna de la copa) y el factor de color.
# Acá se suma lo que la web no puede costear: relieve real, hojas translúcidas y vidrio físico.
def nodo(arbol, tipo, x=-600, y=0):
    n = arbol.nodes.new(tipo)
    n.location = (x, y)
    return n


CON_RELIEVE = {
    # nombre (prefijo) → (fuerza del relieve de la textura, escala del grano fino, fuerza del grano)
    'asfalto': (0.45, 900, 0.35),
    'hormigon': (0.35, 600, 0.2),
    'veredaNueva': (0.4, 500, 0.12),
    'veredaVieja': (0.5, 500, 0.2),
    'ascensor-hormigonClaro': (0.35, 600, 0.2),
    'ascensor-ladrillo': (0.6, 300, 0.25),
    'ascensor-pasto': (0.6, 250, 0.4),
    'ascensor-piedra': (0.7, 200, 0.3),
    'revoque': (0.3, 400, 0.15),
}


def relieve_de(nombre):
    base = nombre.split('.')[0]
    for k, v in CON_RELIEVE.items():
        if base.startswith(k):
            return v
    return None


for m in bpy.data.materials:
    arbol = m.node_tree
    if arbol is None:
        continue
    bsdf = next((n for n in arbol.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not bsdf:
        continue
    tex = next((n for n in arbol.nodes if n.type == 'TEX_IMAGE' and n.label == 'BASE COLOR'), None)
    nombre = m.name.split('.')[0]
    salida_m = next(n for n in arbol.nodes if n.type == 'OUTPUT_MATERIAL')
    r = relieve_de(nombre)
    if r and tex is not None:
        fuerza, escala, fino = r
        grano = nodo(arbol, 'ShaderNodeTexNoise', -900, -500)
        grano.inputs['Scale'].default_value = escala
        grano.inputs['Detail'].default_value = 6
        suma = nodo(arbol, 'ShaderNodeMath', -600, -450)
        suma.operation = 'MULTIPLY_ADD'
        arbol.links.new(grano.outputs['Fac'], suma.inputs[0])
        suma.inputs[1].default_value = fino
        arbol.links.new(tex.outputs['Color'], suma.inputs[2])
        rel = nodo(arbol, 'ShaderNodeBump', -300, -400)
        rel.inputs['Strength'].default_value = fuerza
        rel.inputs['Distance'].default_value = 0.003
        arbol.links.new(suma.outputs['Value'], rel.inputs['Height'])
        if bsdf.inputs['Normal'].is_linked:  # relieve fotográfico (mapa de normales) debajo del grano fino
            arbol.links.new(bsdf.inputs['Normal'].links[0].from_socket, rel.inputs['Normal'])
        arbol.links.new(rel.outputs['Normal'], bsdf.inputs['Normal'])
        # aspereza variable: superficies gastadas no reflejan parejo
        var = nodo(arbol, 'ShaderNodeMapRange', -300, -650)
        arbol.links.new(grano.outputs['Fac'], var.inputs['Value'])
        rug = bsdf.inputs['Roughness'].default_value
        var.inputs['To Min'].default_value = max(0.0, rug - 0.12)
        var.inputs['To Max'].default_value = min(1.0, rug + 0.05)
        if not bsdf.inputs['Roughness'].is_linked:
            arbol.links.new(var.outputs['Result'], bsdf.inputs['Roughness'])
    if nombre == 'asfalto' and tex is not None:
        # el asfalto de la web es oscuro para compensar su tone mapping; al sol real se ve gris claro
        claro = nodo(arbol, 'ShaderNodeBrightContrast', -350, 150)
        claro.inputs['Bright'].default_value = 0.04
        claro.inputs['Contrast'].default_value = 0.1
        arbol.links.new(tex.outputs['Color'], claro.inputs['Color'])
        arbol.links.new(claro.outputs['Color'], bsdf.inputs['Base Color'])
    if nombre.startswith('follaje'):
        # hojas translúcidas: a contraluz se ven verde claro, como en los renders de arquitectura
        trasl = nodo(arbol, 'ShaderNodeBsdfTranslucent', -200, 300)
        # las copas de la web son oscuras para su luz ambiente; con trazado de rayos el interior quedaba negro
        claras = nodo(arbol, 'ShaderNodeHueSaturation', -400, 300)
        claras.inputs['Value'].default_value = 1.25
        claras.inputs['Saturation'].default_value = 0.85
        levanta = nodo(arbol, 'ShaderNodeGamma', -550, 300)  # aclara lo más oscuro sin quemar las puntas
        levanta.inputs['Gamma'].default_value = 0.72
        arbol.links.new(bsdf.inputs['Base Color'].links[0].from_socket, levanta.inputs['Color'])
        arbol.links.new(levanta.outputs['Color'], claras.inputs['Color'])
        arbol.links.new(claras.outputs['Color'], bsdf.inputs['Base Color'])
        arbol.links.new(claras.outputs['Color'], trasl.inputs['Color'])
        # la web usa las normales de la copa entera; en Cycles contradicen a la hoja y la dejaban negra: va la propia de cada hoja
        cara = nodo(arbol, 'ShaderNodeNewGeometry', -600, 500)
        arbol.links.new(cara.outputs['True Normal'], bsdf.inputs['Normal'])
        arbol.links.new(cara.outputs['True Normal'], trasl.inputs['Normal'])
        mezcla = nodo(arbol, 'ShaderNodeMixShader', 150, 200)
        mezcla.inputs['Fac'].default_value = 0.45
        arbol.links.new(bsdf.outputs['BSDF'], mezcla.inputs[1])
        arbol.links.new(trasl.outputs['BSDF'], mezcla.inputs[2])
        # transparencia del recorte: se mantiene con un Mix con Transparent
        alfa = bsdf.inputs['Alpha'].links[0].from_socket if bsdf.inputs['Alpha'].is_linked else None
        if alfa is not None:
            transp = nodo(arbol, 'ShaderNodeBsdfTransparent', 150, 400)
            final = nodo(arbol, 'ShaderNodeMixShader', 350, 300)
            # recorte neto, como en la web: los bordes a medias (negros en la textura) se sumaban capa sobre capa
            corte = nodo(arbol, 'ShaderNodeMath', 150, 550)
            corte.operation = 'GREATER_THAN'
            corte.inputs[1].default_value = 0.42
            arbol.links.new(alfa, corte.inputs[0])
            arbol.links.new(corte.outputs['Value'], final.inputs['Fac'])
            arbol.links.new(transp.outputs['BSDF'], final.inputs[1])
            arbol.links.new(mezcla.outputs['Shader'], final.inputs[2])
            arbol.links.new(final.outputs['Shader'], salida_m.inputs['Surface'])
        else:
            arbol.links.new(mezcla.outputs['Shader'], salida_m.inputs['Surface'])
        bsdf.inputs['Roughness'].default_value = 0.55
        if 'Specular IOR Level' in bsdf.inputs:
            bsdf.inputs['Specular IOR Level'].default_value = 0.0  # las hojas de canto se veían blancas
    if nombre in ('vidrio', 'paradaVidrio') or (bsdf.inputs.get('Transmission Weight') and bsdf.inputs['Transmission Weight'].default_value > 0.5):
        bsdf.inputs['Roughness'].default_value = 0.02
        bsdf.inputs['IOR'].default_value = 1.5
        if 'Transmission Weight' in bsdf.inputs:
            bsdf.inputs['Transmission Weight'].default_value = 1.0


# ── Cielo físico y sol ──
mundo = bpy.data.worlds.new('Cielo')
escena.world = mundo
mundo.use_nodes = True
wn = mundo.node_tree
fondo = wn.nodes['Background']
cielo = wn.nodes.new('ShaderNodeTexSky')
for tipo in ('MULTIPLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE'):
    try:
        cielo.sky_type = tipo
        break
    except TypeError:
        continue
# El mismo sol que el horario «Día» de la web: alto y del noroeste, ilumina los frentes de la vereda sur.
dir_sol = tb(json.loads(os.environ.get('SOL', '[-28, 60, -38]'))).normalized()
elev = math.asin(dir_sol.z)
azim = math.atan2(dir_sol.y, dir_sol.x)
if hasattr(cielo, 'sun_elevation'):
    cielo.sun_elevation = elev
    cielo.sun_rotation = math.pi / 2 - azim
    if hasattr(cielo, 'sun_disc'):
        cielo.sun_disc = False
    if hasattr(cielo, 'air_density'):
        cielo.air_density = 1.2
        for k, v in (('aerosol_density', 0.7), ('dust_density', 0.7), ('altitude', 1250)):  # San Salvador de Jujuy
            if hasattr(cielo, k):
                setattr(cielo, k, v)
# Menos saturado que el cielo teórico: si no, las sombras del asfalto y la vereda salían celestes.
matiz = wn.nodes.new('ShaderNodeHueSaturation')
matiz.inputs['Saturation'].default_value = 0.6
wn.links.new(cielo.outputs['Color'], matiz.inputs['Color'])
rayo = wn.nodes.new('ShaderNodeLightPath')
visto = wn.nodes.new('ShaderNodeMix')  # el cielo que se ve a cámara conserva su azul
visto.data_type = 'RGBA'
wn.links.new(rayo.outputs['Is Camera Ray'], visto.inputs[0])
wn.links.new(matiz.outputs['Color'], visto.inputs[6])
wn.links.new(cielo.outputs['Color'], visto.inputs[7])
wn.links.new(visto.outputs[2], fondo.inputs['Color'])
if os.environ.get('CIELO_HDR') and not NOCHE:
    # Cielo fotográfico con nubes (Poly Haven, CC0): solo para lo que ve la cámara y los reflejos; la luz sigue siendo la física.
    foto = wn.nodes.new('ShaderNodeTexEnvironment')
    foto.image = bpy.data.images.load(os.path.abspath(os.environ['CIELO_HDR']))
    giro = wn.nodes.new('ShaderNodeMapping')
    eje = wn.nodes.new('ShaderNodeTexCoord')
    giro.inputs['Rotation'].default_value[2] = math.radians(float(os.environ.get('CIELO_GIRO', '-166')))
    wn.links.new(eje.outputs['Generated'], giro.inputs['Vector'])
    wn.links.new(giro.outputs['Vector'], foto.inputs['Vector'])
    brillo = wn.nodes.new('ShaderNodeMix')
    brillo.data_type, brillo.blend_type = 'RGBA', 'MULTIPLY'
    brillo.inputs[0].default_value = 1
    k = float(os.environ.get('CIELO_BRILLO', '4.2'))
    brillo.inputs[7].default_value = (k, k, k, 1)
    wn.links.new(foto.outputs['Color'], brillo.inputs[6])
    wn.links.new(brillo.outputs[2], visto.inputs[7])
    ambos = wn.nodes.new('ShaderNodeMath')
    ambos.operation = 'MAXIMUM'
    wn.links.new(rayo.outputs['Is Camera Ray'], ambos.inputs[0])
    wn.links.new(rayo.outputs['Is Glossy Ray'], ambos.inputs[1])
    wn.links.new(ambos.outputs['Value'], visto.inputs[0])
fondo.inputs['Strength'].default_value = float(os.environ.get('CIELO', '0.38'))

sol_datos = bpy.data.lights.new('Sol', 'SUN')
sol_datos.energy = float(os.environ.get('FUERZA_SOL', '5.2'))
sol_datos.angle = math.radians(0.6)
sol_datos.color = (1.0, 0.96, 0.9)
sol = bpy.data.objects.new('Sol', sol_datos)
escena.collection.objects.link(sol)
sol.rotation_euler = (-dir_sol).to_track_quat('-Z', 'Y').to_euler()

if NOCHE:
    # Cielo azul profundo (no negro), luna tenue y un foco cálido por farola: las mismas posiciones que el Modo Noche de la web.
    wn.links.remove(fondo.inputs['Color'].links[0])
    coord = wn.nodes.new('ShaderNodeTexCoord')
    ejes = wn.nodes.new('ShaderNodeSeparateXYZ')
    rampa = wn.nodes.new('ShaderNodeValToRGB')
    wn.links.new(coord.outputs['Generated'], ejes.inputs['Vector'])
    wn.links.new(ejes.outputs['Z'], rampa.inputs['Fac'])
    rampa.color_ramp.elements[0].color = (0.075, 0.062, 0.075, 1)  # resplandor de la ciudad en el horizonte
    rampa.color_ramp.elements[1].color = (0.006, 0.013, 0.04, 1)
    medio = rampa.color_ramp.elements.new(0.22)
    medio.color = (0.02, 0.036, 0.085, 1)
    wn.links.new(rampa.outputs['Color'], fondo.inputs['Color'])
    fondo.inputs['Strength'].default_value = 0.9
    sol_datos.energy = 0.16
    sol_datos.color = (0.62, 0.72, 1.0)
    farolas = [(x, 7.6, -8.1, (1.0, 0.68, 0.38)) for x in (-125, -85, -45, 12, 55, 90, 135)]
    farolas += [(x, 6.7, 8.0, (1.0, 0.86, 0.66)) for x in (-132, -112, -88, -64, -46, -28, 13, 24, 40, 62, 74, 96, 124)]
    farolas += [(-27.2, 5.8, -10, (1.0, 0.92, 0.8)), (-10.4, 5.8, -18.5, (1.0, 0.92, 0.8))]
    for x, y, z, color in farolas:
        d = bpy.data.lights.new('Farola', 'SPOT')
        d.energy, d.color, d.spot_size, d.spot_blend, d.shadow_soft_size = 2600, color, 2.3, 0.8, 0.12
        o = bpy.data.objects.new('Farola', d)
        o.location = tb((x, y, z))
        escena.collection.objects.link(o)

# ── Cycles ──
escena.render.engine = 'CYCLES'
cy = escena.cycles
cy.device = 'CPU'
cy.samples = muestras
cy.use_adaptive_sampling = True
cy.adaptive_threshold = 0.03
cy.use_denoising = True
cy.max_bounces = 6
cy.diffuse_bounces = 3
cy.glossy_bounces = 3
cy.transmission_bounces = 6
cy.transparent_max_bounces = 48
cy.caustics_reflective = False
cy.caustics_refractive = False
cy.blur_glossy = 1.0
escena.view_settings.view_transform = 'AgX'
escena.view_settings.exposure = float(os.environ.get('EXPO', '-1.0'))
try:
    escena.view_settings.look = 'AgX - Medium High Contrast'
except TypeError:
    pass
escena.render.image_settings.file_format = 'PNG'
escena.render.film_transparent = False

with open(tomas_json) as f:
    tomas = json.load(f)

cam_datos = bpy.data.cameras.new('Camara')
cam = bpy.data.objects.new('Camara', cam_datos)
escena.collection.objects.link(cam)
escena.camera = cam

for t in tomas:
    escena.render.resolution_x = t['w']
    escena.render.resolution_y = t['h']
    escena.render.resolution_percentage = 100
    cam.location = tb(t['pos'])
    if t.get('pano'):
        cam_datos.type = 'PANO'
        try:
            cam_datos.panorama_type = 'EQUIRECTANGULAR'
        except AttributeError:
            cam_datos.cycles.panorama_type = 'EQUIRECTANGULAR'
        # mira hacia -Z de three (al norte) con el horizonte derecho
        cam.rotation_euler = (math.pi / 2, 0, math.radians(t.get('rumbo', 0)))
        estereo = bool(t.get('estereo'))
        escena.render.use_multiview = estereo
        if estereo:
            escena.render.views_format = 'STEREO_3D'
            escena.render.image_settings.views_format = 'INDIVIDUAL'
            cam_datos.stereo.use_spherical_stereo = True
            cam_datos.stereo.convergence_mode = 'PARALLEL'
            cam_datos.stereo.interocular_distance = 0.064
            # al mirar hacia el cenit o el piso los ojos se juntan: evita la visión doble en los polos
            cam_datos.stereo.use_pole_merge = True
    else:
        escena.render.use_multiview = False
        cam_datos.type = 'PERSP'
        cam_datos.sensor_fit = 'VERTICAL'
        cam_datos.angle_y = math.radians(t.get('fov', 55))
        direccion = tb(t['mira']) - cam.location
        cam.rotation_euler = direccion.to_track_quat('-Z', 'Y').to_euler()
    cam_datos.clip_start = 0.05
    cam_datos.clip_end = 30000  # la ciudad y los cerros llegan a unos 25 km
    escena.render.filepath = f"{salida}/{t['nombre']}.png"
    bpy.ops.render.render(write_still=True)
    print('✓', t['nombre'], flush=True)
