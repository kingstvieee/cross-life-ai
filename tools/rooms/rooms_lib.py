"""Shared kit for the STAAR portal rooms (B284): materials, helpers, collision registry and GLB export.
Run a room script with Blender's Python:  python room_<name>.py <approved art.png> <out.glb>
"""
import math, os, random, sys, tempfile
import bpy
from mathutils import Vector

ART, OUT = sys.argv[-2], sys.argv[-1]
PREFIX = os.path.basename(OUT).split('.')[0]
FONT = '/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf'
random.seed(281)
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

# ---------- more palette shared by every room ----------
SKYLINE_WIN = None
def windows_mat():
    global SKYLINE_WIN
    if SKYLINE_WIN: return SKYLINE_WIN
    win = Image.new('RGB', (64, 64), (8, 10, 18)); px = win.load()
    for yy in range(2, 64, 8):
        for xx in range(2, 64, 8):
            if random.random() < 0.6:
                c = random.choice([(255, 214, 150), (190, 220, 255), (255, 240, 210)])
                for dy in range(5):
                    for dx in range(4): px[xx + dx, yy + dy] = c
    wp = os.path.join(TMP, 'windows.png'); win.save(wp)
    wimg = bpy.data.images.load(wp); wimg.pack()
    SKYLINE_WIN = mat('tower-windows', (1, 1, 1), 0.3, 0.4, emit=(1, 1, 1), strength=1.4, image=wimg)
    return SKYLINE_WIN

def skyline(cy=0, spread=70, dmin=45, dmax=85, n=46, hmax=70, arc=90):
    """Real towers round the room, with a CN Tower, instead of a painted backdrop."""
    wm = windows_mat()
    for i in range(n):
        a = math.radians(random.uniform(-arc, arc)); dd = random.uniform(dmin, dmax)
        x, y = math.sin(a) * dd, cy + math.cos(a) * dd
        w, h = random.uniform(6, 13), random.uniform(18, hmax)
        world_uv(box(w, w * random.uniform(.7, 1.2), h, x, y, 0, wm, facing(x, y)), 0.125)
    cn_tower(18, cy + dmax + 25)

def cn_tower(tx, ty, s=1.0):
    P = mat('pearl', (0.55, 0.55, 0.6), 0.5, 0.22)
    cyl(5 * s, 8 * s, tx, ty, 0, P, 6, r2=2.2 * s)
    cyl(2.2 * s, 100 * s, tx, ty, 8 * s, P, 6, r2=1.4 * s)
    sphere(5.5 * s, tx, ty, 108 * s, mat('pod', (0.2, 0.2, 0.25), 0.7, 0.3), 24)
    ring(5.6 * s, 0.25 * s, tx, ty, 108 * s, mat('neon-magenta', (1, .3, .7), 0, .3, emit=(1, .25, .7), strength=5))
    sphere(2.0 * s, tx, ty, 126 * s, P, 12)
    cyl(0.5 * s, 40 * s, tx, ty, 126 * s, mat('chrome', (0.85, 0.87, 0.9), 1.0, 0.12), 6, r2=0.1)

COLS = []
def solid_cyl(x, y, r, h): COLS.append(('cyl', 'solid', x, y, r, 0, h, 0.0))
def solid_box(x, y, w, d, h, rot=0.0): COLS.append(('box', 'solid', x, y, w, d, h, rot))

def floor(r, m, cy=0, z=-0.02):
    cyl(r, 0.02, 0, cy, z, m, 96)

def rings(cy, radii, m, z=0.01):
    for r in radii: ring(r, 0.035, 0, cy, z, m)

def column_ring(cy, r, n, h, m, cap=None, rad=0.35, arc=(0, 360)):
    for k in range(n):
        a = math.radians(arc[0] + (arc[1] - arc[0]) * k / max(1, n - (0 if arc[1] - arc[0] < 360 else 0) - (1 if arc[1] - arc[0] < 360 else 0) or 1))
        x, y = math.sin(a) * r, cy + math.cos(a) * r
        cyl(rad, h, x, y, 0, m, 24)
        if cap: ring(rad + 0.05, 0.05, x, y, h, cap)
        solid_cyl(x, y, rad, h)

def dais(x, y, steps, m, edge, h=0.2):
    z = 0
    for r in steps:
        cyl(r, h, x, y, z, m, 96); ring(r, 0.04, x, y, z + h, edge); z += h
    solid_cyl(x, y, steps[0], z)
    return z

def sign(label, size, x, y, z, yaw, m, w=None, h=None, back=None, depth=0.04):
    n = max(len(s) for s in label.split('\n')); lines = label.count('\n') + 1
    w = w or (n * size * 0.62 + size); h = h or (lines * size * 1.25 + size * 0.6)
    bx_, by_ = L(x, y, yaw, 0, 0)
    box(w, 0.14, h, bx_, by_, z - h / 2, back or mat('sign-back', (0.03, 0.035, 0.05), 0.6, 0.25), yaw)
    tx_, ty_ = L(x, y, yaw, 0, 0.12)
    text(label, size, tx_, ty_, z, m, yaw, depth)

def sofa(x, y, yaw, m, w=3.0, trim=None):
    box(w, 1.0, 0.45, x, y, 0, m, yaw)
    bx_, by_ = L(x, y, yaw, 0, -0.45); box(w, 0.25, 0.65, bx_, by_, 0.3, m, yaw)
    for s in (-1, 1):
        ax, ay = L(x, y, yaw, s * (w / 2 - 0.1), 0); box(0.22, 1.0, 0.35, ax, ay, 0.4, m, yaw)
    if trim: box(w + 0.02, 1.02, 0.05, x, y, 0.4, trim, yaw)
    solid_box(x, y, w, 1.0, 1.0, yaw)

def palm(x, y, h=3.6):
    BARK_ = mat('bark', (0.12, 0.08, 0.05), 0, 0.8); LEAF_ = mat('leaf', (0.05, 0.16, 0.08), 0, 0.7)
    cyl(0.12, h, x, y, 0, BARK_, 8, r2=0.07)
    for k in range(7):
        a = k / 7 * math.tau
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.25, radius2=0.02, depth=2.0,
            location=(x + math.cos(a) * 0.8, y + math.sin(a) * 0.8, h), rotation=(math.cos(a) * 1.1, math.sin(a) * 1.1 + 0, 0))
        assign(bpy.context.object, LEAF_)
    solid_cyl(x, y, 0.3, h)

def plinth_planter(x, y, r=0.7):
    cyl(r, 0.5, x, y, 0, mat('pearl', (0.55, 0.55, 0.6), 0.5, 0.22), 20); palm(x, y, 2.6)

def finish(group, spawn=(0.0, 2.0), route=((0.0, 2.0), (0.0, -1.0)), walk_r=30, walk_cy=10):
    """Merge by material, export the visual GLB (with walking metadata) and the hidden collision proxy GLB."""
    global COLS
    bpy.ops.object.select_all(action='DESELECT')
    by_mat = {}
    for o in scene.objects:
        if o.type == 'MESH' and o.data.materials: by_mat.setdefault(o.data.materials[0].name, []).append(o)
    for name, objs in by_mat.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1: bpy.ops.object.join()
        bpy.context.object.name = group + '-' + name
    # Blender +Y -> glTF -Z, so a nav [x, z] pair is (x, -y)
    scene['staarNavigationCandidate'] = {'coordinateSystem': 'XZ_Y_UP', 'testedFreeStart': [spawn[0], -spawn[1]], 'capsuleRadiusM': 0.35,
                                         'routePointsM': [[p[0], -p[1]] for p in route]}
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_image_format='WEBP', export_image_quality=82,
                              export_apply=True, export_yup=True, export_extras=True)
    tris = sum(len(p.vertices) - 2 for o in scene.objects if o.type == 'MESH' for p in o.data.polygons)
    print(group, OUT, os.path.getsize(OUT), 'bytes', tris, 'triangles', len(by_mat), 'materials')
    cout = OUT[:-4] + '-collision.glb'
    for o in list(scene.objects): bpy.data.objects.remove(o, do_unlink=True)
    if 'staarNavigationCandidate' in scene: del scene['staarNavigationCandidate']
    def col(kind, role, x, y, w, d, h, rot=0.0, z0=0.0):
        if kind == 'box': bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z0 + h / 2)); o = bpy.context.object; o.scale = (w, d, h)
        else: bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=w, depth=h, location=(x, y, z0 + h / 2)); o = bpy.context.object
        o.rotation_euler[2] = rot
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        o['staarCollisionRole'] = role; o.name = 'col-' + role
    col('cyl', 'walkable', 0, walk_cy, walk_r, 0, 0.1, z0=-0.1)
    for c in COLS: col(*c)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=cout, export_format='GLB', export_extras=True, export_apply=True, export_yup=True)
    print('collision', cout, os.path.getsize(cout), 'bytes', len(COLS), 'solids')
