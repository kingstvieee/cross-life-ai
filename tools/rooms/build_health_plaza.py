"""B280 pilot: STAAR Health as a walk-in 3D plaza (Yonge-Dundas, Toronto, at night).

Built from the approved STAAR Health picture: every building, sign and screen in it stands here as real geometry.
Only things that are screens in the picture (the Yonge-Dundas billboard, the video wall, clinic posters, the
hologram panels) carry crops of the approved art. Run with Blender's Python (bpy 5.x):

  python build_health_plaza.py <approved wellbeing.png> <out.glb>

Blender is Z-up; the glTF exporter writes Y-up, so Blender +Y is in front of the visitor (three.js -Z).
"""
import math, os, random, sys, tempfile
import bpy
from mathutils import Vector

ART, OUT = sys.argv[-2], sys.argv[-1]
FONT = '/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf'
random.seed(280)
TMP = tempfile.mkdtemp()

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
font = bpy.data.fonts.load(FONT) if os.path.exists(FONT) else None

# ---------- materials ----------
MATS = {}
GLOW = 0.22  # tuned against the app's ACES tone mapping and bloom
def mat(name, color=(1, 1, 1), metal=0.0, rough=0.5, emit=None, strength=0.0, alpha=1.0, image=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    if image:
        tex = m.node_tree.nodes.new('ShaderNodeTexImage'); tex.image = image
        m.node_tree.links.new(tex.outputs['Color'], b.inputs['Base Color'])
        if emit is not None:
            m.node_tree.links.new(tex.outputs['Color'], b.inputs['Emission Color'])
    if emit is not None:
        if not image: b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = strength * GLOW
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    MATS[name] = m
    return m

STONE = mat('wet-stone', (0.035, 0.037, 0.05), 0.2, 0.18)
PAVER = mat('paver', (0.06, 0.06, 0.075), 0.1, 0.32)
GOLD = mat('gold-trim', (1.0, 0.72, 0.32), 1.0, 0.22, emit=(1.0, 0.66, 0.25), strength=1.2)
GOLD_SOLID = mat('gold', (0.95, 0.7, 0.35), 1.0, 0.2)
CHROME = mat('chrome', (0.85, 0.87, 0.9), 1.0, 0.12)
PEARL = mat('pearl', (0.55, 0.55, 0.6), 0.5, 0.22)
GLASS = mat('glass', (0.55, 0.65, 0.85), 0.0, 0.05, alpha=0.28)
CYAN = mat('holo-cyan', (0.3, 0.8, 1), 0, 0.3, emit=(0.25, 0.75, 1.0), strength=3.2)
VIOLET = mat('holo-violet', (0.7, 0.4, 1), 0, 0.3, emit=(0.65, 0.35, 1.0), strength=5)
MAGENTA = mat('neon-magenta', (1, 0.3, 0.7), 0, 0.3, emit=(1.0, 0.25, 0.7), strength=5)
WARM = mat('warm-interior', (1, 0.82, 0.6), 0, 0.5, emit=(1.0, 0.78, 0.52), strength=3)
SIGN_WHITE = mat('sign-white', (1, 1, 1), 0, 0.4, emit=(1, 0.97, 0.92), strength=4)
SIGN_BACK = mat('sign-back', (0.03, 0.035, 0.05), 0.6, 0.25)
RED = mat('streetcar-red', (0.75, 0.04, 0.05), 0.3, 0.35)
WHITE = mat('streetcar-white', (0.92, 0.92, 0.92), 0.2, 0.35)
LEAF = mat('leaf', (0.05, 0.16, 0.08), 0, 0.7)
BARK = mat('bark', (0.12, 0.08, 0.05), 0, 0.8)
FAIRY = mat('fairy-light', (1, 0.85, 0.5), 0, 0.5, emit=(1.0, 0.8, 0.45), strength=12)
DARK = mat('dark-metal', (0.05, 0.05, 0.06), 0.8, 0.3)

# ---------- art crops (screens only) ----------
from PIL import Image
art = Image.open(ART).convert('RGB')
SX, SY = art.width / 1280, art.height / 720
def crop(name, box, size=512):
    x0, y0, x1, y1 = box
    im = art.crop((int(x0 * SX), int(y0 * SY), int(x1 * SX), int(y1 * SY)))
    im.thumbnail((size, size))
    p = os.path.join(TMP, name + '.png'); im.save(p)
    img = bpy.data.images.load(p); img.pack()
    return mat('screen-' + name, (1, 1, 1), 0, 0.4, emit=(1, 1, 1), strength=1.6, image=img)

SCR_YONGE = crop('yonge-dundas', (975, 58, 1072, 208))
SCR_WALL = crop('video-wall', (196, 2, 358, 170))
SCR_SKIN = crop('skin-poster', (990, 290, 1072, 380))
SCR_HEART = crop('panel-heart', (586, 286, 632, 330), 128)
SCR_BRAIN = crop('panel-brain', (701, 286, 748, 330), 128)
SCR_PULSE = crop('panel-pulse', (586, 330, 632, 366), 128)
SCR_SPINE = crop('panel-spine', (701, 330, 748, 366), 128)

# ---------- helpers ----------
def link(o):
    if o.users_collection: return o
    scene.collection.objects.link(o); return o

def assign(o, m):
    o.data.materials.clear(); o.data.materials.append(m); return o

def cyl(r, h, x, y, z, m, verts=48, r2=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r, radius2=r if r2 is None else r2, depth=h, location=(x, y, z + h / 2))
    return assign(bpy.context.object, m)

def box(sx, sy, sz, x, y, z, m, rot=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z + sz / 2), rotation=(0, 0, rot))
    o = bpy.context.object; o.scale = (sx, sy, sz); bpy.ops.object.transform_apply(scale=True)
    return assign(o, m)

def ring(r, t, x, y, z, m):
    bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=t, major_segments=64, minor_segments=6, location=(x, y, z))
    return assign(bpy.context.object, m)

def sphere(r, x, y, z, m, seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=seg, ring_count=seg // 2, location=(x, y, z))
    return assign(bpy.context.object, m)

def plane(w, h, x, y, z, m, rot=0, tilt=math.pi / 2):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(x, y, z), rotation=(tilt, 0, rot))
    o = bpy.context.object; o.scale = (w, h, 1); bpy.ops.object.transform_apply(scale=True)
    return assign(o, m)

def text(s, size, x, y, z, m, rot=0, depth=0.06, align='CENTER'):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = size; c.extrude = depth
    c.bevel_depth = depth * 0.25; c.bevel_resolution = 0; c.resolution_u = 3; c.align_x = align; c.align_y = 'CENTER'
    if font: c.font = font
    o = bpy.data.objects.new('sign', c); link(o)
    o.location = (x, y, z); o.rotation_euler = (math.pi / 2, 0, rot)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target='MESH'); o.select_set(False)
    return assign(o, m)

def facing(x, y):
    """Yaw so a sign at (x, y) faces the visitor at the origin."""
    return math.atan2(-x, y) if (x or y) else 0

def L(cx, cy, yaw, right=0.0, out=0.0):
    """World point from a spot (cx, cy) facing yaw: `right` as the visitor sees it, `out` toward the visitor."""
    return (cx + right * math.cos(yaw) + out * math.sin(yaw), cy + right * math.sin(yaw) - out * math.cos(yaw))

def world_uv(o, scale=0.25):
    """Window texture tiled in metres on every face (cube projection), so towers read as floors and windows."""
    me = o.data; uv = me.uv_layers.active.data
    for poly in me.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            co = o.matrix_world @ me.vertices[me.loops[li].vertex_index].co
            if abs(n.z) > 0.7: uv[li].uv = (co.x * scale, co.y * scale)
            elif abs(n.x) > abs(n.y): uv[li].uv = (co.y * scale, co.z * scale / 4)
            else: uv[li].uv = (co.x * scale, co.z * scale / 4)

# ---------- ground ----------
cyl(60, 0.02, 0, 10, -0.02, STONE, 96)
for r in (6.5, 9.5, 14, 19):
    ring(r, 0.035, 0, 12, 0.01, GOLD)
for i in range(24):  # paving bands radiating from the pedestal, like the picture's floor
    a = i / 24 * math.tau
    box(0.08, 14, 0.012, math.sin(a) * 13, 12 + math.cos(a) * 13, 0, PAVER, -a)

# ---------- hologram pedestal and body ----------
for r, h, z in ((4.4, 0.22, 0), (3.6, 0.22, 0.22), (2.6, 0.3, 0.44)):
    cyl(r, h, 0, 12, z, DARK, 96)
    ring(r, 0.04, 0, 12, z + h, CYAN)
ring(3.0, 0.03, 0, 12, 0.9, VIOLET)
ring(2.2, 0.025, 0, 12, 1.4, CYAN)
for i, m in enumerate((SCR_HEART, SCR_PULSE, SCR_BRAIN, SCR_SPINE)):  # the four floating panels round the body
    side = -1 if i < 2 else 1
    plane(1.1, 1.0, side * 2.1, 11.0, 2.5 if i % 2 == 0 else 1.3, m, facing(side * 2.1, 11.0))
# A standing human figure sculpted from a skeleton with Blender's skin modifier: the picture's hologram body.
H0 = 0.74
pts = {'pelvis': (0, 0, 1.0), 'chest': (0, 0, 1.42), 'neck': (0, 0, 1.6), 'head': (0, 0, 1.78), 'crown': (0, 0, 1.9),
       'shL': (-.2, 0, 1.5), 'elL': (-.32, 0.02, 1.2), 'haL': (-.38, 0.04, .93), 'shR': (.2, 0, 1.5), 'elR': (.32, 0.02, 1.2), 'haR': (.38, 0.04, .93),
       'hipL': (-.11, 0, .97), 'knL': (-.13, -0.02, .52), 'ftL': (-.14, 0, .06), 'hipR': (.11, 0, .97), 'knR': (.13, -0.02, .52), 'ftR': (.14, 0, .06)}
edges = [('pelvis', 'chest'), ('chest', 'neck'), ('neck', 'head'), ('head', 'crown'), ('chest', 'shL'), ('shL', 'elL'), ('elL', 'haL'),
         ('chest', 'shR'), ('shR', 'elR'), ('elR', 'haR'), ('pelvis', 'hipL'), ('hipL', 'knL'), ('knL', 'ftL'), ('pelvis', 'hipR'), ('hipR', 'knR'), ('knR', 'ftR')]
radius = {'pelvis': .15, 'chest': .17, 'neck': .055, 'head': .1, 'crown': .075, 'shL': .07, 'elL': .045, 'haL': .035, 'shR': .07, 'elR': .045,
          'haR': .035, 'hipL': .085, 'knL': .055, 'ftL': .045, 'hipR': .085, 'knR': .055, 'ftR': .045}
names = list(pts)
me = bpy.data.meshes.new('holo-body'); me.from_pydata([pts[n] for n in names], [(names.index(a), names.index(b)) for a, b in edges], [])
body = bpy.data.objects.new('holo-body', me); link(body)
body.modifiers.new('skin', 'SKIN')
for i, n in enumerate(names): me.skin_vertices[0].data[i].radius = (radius[n], radius[n] * 0.8)
me.skin_vertices[0].data[0].use_root = True
body.modifiers.new('sub', 'SUBSURF').levels = 2
body.scale = (1.75, 1.75, 1.75); body.location = (0, 12, H0)
bpy.context.view_layer.objects.active = body; body.select_set(True)
for mod in list(body.modifiers): bpy.ops.object.modifier_apply(modifier=mod.name)
bpy.ops.object.transform_apply(scale=True); body.select_set(False)
assign(body, mat('holo-body', (0.3, 0.75, 1), 0, 0.2, emit=(0.3, 0.8, 1.0), strength=3.5, alpha=0.55))
ring(0.9, 0.02, 0, 12, H0 + 0.05, CYAN); ring(0.6, 0.015, 0, 12, H0 + 3.45, CYAN)

# ---------- clinic pavilions ----------
GREEN = mat('neon-green', (0.4, 1, 0.5), 0, 0.3, emit=(0.35, 1.0, 0.45), strength=4)
PAVILIONS = [('MENTAL HEALTH\n& WELLBEING', -10.5, 21.0, VIOLET), ('PHYSIO &\nRECOVERY', -4.6, 25.0, CYAN),
             ('NUTRITION\n& LIFESTYLE', 4.8, 25.0, GREEN), ('SKIN & FACE\nCLINIC', 10.8, 21.0, MAGENTA)]
for label, x, y, accent in PAVILIONS:
    yaw = facing(x, y)
    cyl(3.3, 0.18, x, y, 0, PEARL, 48)
    cyl(3.1, 3.6, x, y, 0.18, GLASS, 48)
    cyl(2.9, 0.05, x, y, 0.2, WARM, 48)
    for k in range(8):
        a = k / 8 * math.tau
        cyl(0.05, 3.6, x + math.cos(a) * 3.12, y + math.sin(a) * 3.12, 0.18, CHROME, 6)
    cyl(3.5, 0.35, x, y, 3.78, PEARL, 48)
    ring(3.5, 0.05, x, y, 4.13, GOLD)
    cyl(2.6, 0.9, x, y, 4.13, GLASS, 40, r2=0.6)
    ring(3.12, 0.03, x, y, 3.7, accent)
    fx, fy = L(x, y, yaw, 0, 3.4)
    box(3.6, 0.14, 1.2, fx, fy, 3.0, SIGN_BACK, yaw)
    tx_, ty_ = L(x, y, yaw, 0, 3.52)
    text(label, 0.34, tx_, ty_, 3.6, SIGN_WHITE, yaw, 0.03)
    for k in range(3):
        a = k / 3 * math.tau + 0.5
        box(0.9, 0.5, 0.75, x + math.cos(a) * 1.6, y + math.sin(a) * 1.6, 0.18, PEARL, a)
    if label.startswith('SKIN'):
        px_, py_ = L(x, y, yaw, 1.5, 3.2)
        plane(1.4, 1.7, px_, py_, 1.2, SCR_SKIN, yaw)

# ---------- STAAR HEALTH Medical Centre (left) ----------
mx, my = -17.0, 9.0; myaw = facing(mx, my) + math.radians(18)
box(11, 8, 10, mx, my, 0, mat('facade', (0.07, 0.075, 0.09), 0.6, 0.3), myaw)
gx, gy = L(mx, my, myaw, 0, 4.3)
box(10.6, 0.2, 7.0, gx, gy, 0, GLASS, myaw)
for row in range(3):
    for col in range(7):
        wx, wy = L(mx, my, myaw, (col - 3) * 1.45, 4.06)
        box(1.2, 0.05, 1.6, wx, wy, 1.0 + row * 2.2, WARM if (row + col) % 3 else CYAN, myaw)
sx, sy = L(mx, my, myaw, 0, 4.35)
box(9.6, 0.3, 2.1, sx, sy, 7.2, SIGN_BACK, myaw)
tx_, ty_ = L(mx, my, myaw, 0.6, 4.52)
text('STAAR HEALTH', 0.8, tx_, ty_, 8.6, SIGN_WHITE, myaw, 0.06)
text('MEDICAL CENTRE', 0.46, tx_, ty_, 7.75, SIGN_WHITE, myaw, 0.05)
cx, cy = L(mx, my, myaw, -3.9, 4.52)
box(0.32, 0.12, 1.3, cx, cy, 7.6, CYAN, myaw); box(1.3, 0.12, 0.32, cx, cy, 8.09, CYAN, myaw)
vx, vy = L(mx, my, myaw, -1.2, 2.0)
box(7.8, 0.3, 5.3, vx, vy, 10.0, DARK, myaw)
vx, vy = L(mx, my, myaw, -1.2, 2.18)
plane(7.4, 4.9, vx, vy, 12.65, SCR_WALL, myaw)

# ---------- CF Toronto Eaton Centre (right) ----------
ex, ey, er = 23, 16, 9
MALL_FLOOR = mat('mall-floor', (0.5, 0.42, 0.32), 0.2, 0.4, emit=(1.0, 0.75, 0.5), strength=0.9)
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=er, depth=14, location=(ex, ey, 7)); assign(bpy.context.object, GLASS)
for f in range(4):
    ring(er + 0.05, 0.08, ex, ey, 1 + f * 3.3, GOLD)
    cyl(er - 0.4, 0.08, ex, ey, 0.8 + f * 3.3, MALL_FLOOR, 64)
for k in range(20):
    a = math.pi * 0.55 + k / 20 * math.pi * 0.9
    cyl(0.07, 14, ex + math.cos(a) * (er + .02), ey + math.sin(a) * (er + .02), 0, CHROME, 6)
d = math.hypot(ex, ey); nx_, ny_ = ex - ex / d * er, ey - ey / d * er
eyaw = facing(nx_, ny_)
sx, sy = L(nx_, ny_, eyaw, 0, 0.35)
box(8.0, 0.3, 2.3, sx, sy, 10.5, SIGN_BACK, eyaw)
tx_, ty_ = L(nx_, ny_, eyaw, 0, 0.52)
text('CF Toronto\nEaton Centre', 0.72, tx_, ty_, 11.65, SIGN_WHITE, eyaw, 0.05)

# ---------- Yonge-Dundas billboard tower (right, behind) ----------
bx, by = 13.5, 33
byaw = facing(bx, by)
box(7, 3, 22, bx, by, 0, mat('tower', (0.06, 0.06, 0.08), 0.5, 0.35), byaw)
qx, qy = L(bx, by, byaw, 0, 1.55)
plane(6.4, 9.8, qx, qy, 15, SCR_YONGE, byaw)
for k in range(3):
    qx, qy = L(bx, by, byaw, -5.5 + k * 0.2, 1.2 + k * 0.5)
    plane(2.4, 3.4, qx, qy, 7.5 + k * 0.1, MAGENTA if k % 2 else CYAN, byaw + 0.3)

# ---------- streetcar (right, foreground) ----------
sx_, sy_, syaw = 15, 4.5, math.radians(-25)
box(13, 2.6, 0.9, sx_, sy_, 0.35, RED, syaw)
box(13, 2.62, 1.3, sx_, sy_, 1.25, WHITE, syaw)
box(12.6, 2.66, 0.9, sx_, sy_, 1.45, mat('streetcar-glass', (0.05, 0.06, 0.08), 0.6, 0.1, emit=(1.0, 0.8, 0.55), strength=0.7), syaw)
for k in range(-5, 6):
    box(0.12, 2.7, 0.95, sx_ + math.cos(syaw) * k * 1.15, sy_ + math.sin(syaw) * k * 1.15, 1.42, WHITE, syaw)
box(13, 2.6, 0.6, sx_, sy_, 2.55, RED, syaw)
box(13, 2.4, 0.2, sx_, sy_, 3.15, DARK, syaw)
for k in (-1, 1):
    sphere(0.18, sx_ + math.cos(syaw) * 6.55 * k, sy_ + math.sin(syaw) * 6.55 * k, 0.8, SIGN_WHITE, 10)
for k in (-0.72, 0.72):
    box(44, 0.08, 0.03, sx_ - math.sin(syaw) * k, sy_ + math.cos(syaw) * k, 0, CHROME, syaw)

# ---------- gateway with the brand sign (behind the pedestal) ----------
for side in (-1, 1):
    cyl(0.45, 11, side * 7.5, 36, 0, CHROME, 24)
    ring(0.5, 0.06, side * 7.5, 36, 11, GOLD)
box(16, 0.6, 1.0, 0, 36, 11, GOLD_SOLID)
GOLD_SIGN = mat('gold-sign', (1, 0.78, 0.4), 1.0, 0.2, emit=(1.0, 0.72, 0.35), strength=1.4)
text('STAAR HEALTH', 2.2, 0, 35.6, 13.8, GOLD_SIGN, 0, 0.25)
text('YOUR URBAN WELLNESS DISTRICT', 0.6, 0, 35.6, 12.3, SIGN_WHITE, 0, 0.04)

# ---------- Toronto skyline (real towers, not a picture) ----------
win = Image.new('RGB', (64, 64), (8, 10, 18)); px = win.load()
for yy in range(2, 64, 8):
    for xx in range(2, 64, 8):
        if random.random() < 0.6:
            c = random.choice([(255, 214, 150), (190, 220, 255), (255, 240, 210)])
            for dy in range(5):
                for dx in range(4): px[xx + dx, yy + dy] = c
wp = os.path.join(TMP, 'windows.png'); win.save(wp)
wimg = bpy.data.images.load(wp); wimg.pack()
WINDOWS = mat('tower-windows', (1, 1, 1), 0.3, 0.4, emit=(1, 1, 1), strength=1.4, image=wimg)
for i in range(60):
    a = math.radians(random.uniform(-80, 80)); dd = random.uniform(70, 120)
    x, y = math.sin(a) * dd, 10 + math.cos(a) * dd
    w, h = random.uniform(8, 16), random.uniform(25, 90)
    world_uv(box(w, w * random.uniform(.7, 1.2), h, x, y, 0, WINDOWS, facing(x, y)), 0.125)
tx, ty = 22, 118
cyl(5, 8, tx, ty, 0, PEARL, 6, r2=2.2)
cyl(2.2, 100, tx, ty, 8, PEARL, 6, r2=1.4)
sphere(5.5, tx, ty, 108, mat('pod', (0.2, 0.2, 0.25), 0.7, 0.3), 24)
ring(5.6, 0.25, tx, ty, 108, MAGENTA)
sphere(2.0, tx, ty, 126, PEARL, 12)
cyl(0.5, 40, tx, ty, 126, CHROME, 6, r2=0.1)
ring(1.4, 0.2, tx, ty, 150, MAGENTA)

# ---------- trees, lamps, benches ----------
TREES = ((-7.5, 27), (7.6, 27), (-15, 26), (16, 27), (0, 31), (-21, 19), (-12, 3), (11, -2))
for x, y in TREES:
    cyl(0.18, 3.2, x, y, 0, BARK, 8)
    cyl(1.3, 0.5, x, y, 0, PEARL, 24)
    for k in range(3):
        sphere(1.4 - k * 0.25, x + random.uniform(-.4, .4), y + random.uniform(-.4, .4), 3.6 + k * 0.9, LEAF, 10)
    for k in range(14):
        a, r, z = random.uniform(0, math.tau), random.uniform(.8, 1.5), random.uniform(3, 5.6)
        sphere(0.07, x + math.cos(a) * r, y + math.sin(a) * r, z, FAIRY, 4)
for k in range(10):
    a = math.radians(-70 + k * 140 / 9)
    x, y = math.sin(a) * 17, 12 + math.cos(a) * 17 - 7
    cyl(0.07, 4.2, x, y, 0, DARK, 8)
    sphere(0.22, x, y, 4.3, SIGN_WHITE, 10)
for k in range(6):
    a = math.radians(-62 + k * 24.8)
    x, y = math.sin(a) * 7.8, 12 - math.cos(a) * 7.8
    box(1.8, 0.55, 0.45, x, y, 0, PEARL, -a)

# ---------- export: merge by material for few draw calls ----------
bpy.ops.object.select_all(action='DESELECT')
by_mat = {}
for o in scene.objects:
    if o.type == 'MESH' and o.data.materials:
        by_mat.setdefault(o.data.materials[0].name, []).append(o)
for name, objs in by_mat.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    bpy.context.object.name = 'health-' + name
# walking contract read by the app (scene.extras -> gltf.scene.userData); the route runs from the spawn toward the pedestal
scene['staarNavigationCandidate'] = {'coordinateSystem': 'XZ_Y_UP', 'testedFreeStart': [0.0, 2.0], 'capsuleRadiusM': 0.35,
                                     'routePointsM': [[0.0, 2.0], [0.0, -1.0]]}
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.shade_auto_smooth() if hasattr(bpy.ops.object, 'shade_auto_smooth') else None
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='WEBP', export_image_quality=82,
                          export_apply=True, export_yup=True, export_extras=True)
tris = sum(len(p.vertices) - 2 for o in scene.objects if o.type == 'MESH' for p in o.data.polygons)
print('B280 health plaza', OUT, os.path.getsize(OUT), 'bytes', tris, 'triangles', len(by_mat), 'materials')

# ---------- collision proxy (separate GLB, never drawn): floor to walk on, solids to walk around ----------
COLLISION_OUT = OUT[:-4] + '-collision.glb' if OUT.endswith('.glb') else OUT + '-collision.glb'
for o in list(scene.objects): bpy.data.objects.remove(o, do_unlink=True)
if 'staarNavigationCandidate' in scene: del scene['staarNavigationCandidate']
def col(kind, role, x, y, w, d, h, rot=0.0, z0=0.0):
    if kind == 'box': bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z0 + h / 2)); o = bpy.context.object; o.scale = (w, d, h)
    else: bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=w, depth=h, location=(x, y, z0 + h / 2)); o = bpy.context.object
    o.rotation_euler[2] = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    o['staarCollisionRole'] = role; o.name = 'col-' + role
col('cyl', 'walkable', 0, 10, 42, 0, 0.1, z0=-0.1)
col('cyl', 'solid', 0, 12, 4.4, 0, 1.2)
for _, x, y, _a in PAVILIONS: col('cyl', 'solid', x, y, 3.5, 0, 4.5)
col('box', 'solid', mx, my, 11, 8, 10, myaw)
col('cyl', 'solid', ex, ey, er, 0, 14)
col('box', 'solid', bx, by, 7, 3, 22, byaw)
col('box', 'solid', sx_, sy_, 13, 2.6, 3.3, syaw)
for side in (-1, 1): col('cyl', 'solid', side * 7.5, 36, 0.5, 0, 11)
for x, y in TREES: col('cyl', 'solid', x, y, 0.4, 0, 4)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=COLLISION_OUT, export_format='GLB', export_extras=True, export_apply=True, export_yup=True)
print('B281 collision proxy', COLLISION_OUT, os.path.getsize(COLLISION_OUT), 'bytes')
