"""B283: give Guardian v2 (pearl-gold) the 16 mouth shapes the app's face controller expects.

Edits the GLB in place at the glTF level (no Blender round trip), so the look, rig and the six animation clips are
untouched. Adds, to the one skinned mesh, 16 morph targets named rest sil PP FF TH DD kk CH SS nn RR aa E I O U as
sparse accessors (only the mouth vertices carry data), plus a dark mouth interior and a tooth row parented to the Head
bone so an opening mouth shows a mouth, not the back of the face.

  python3 add_visemes.py <in.glb> <out.glb>

Coordinates are glTF (x right, y up, the face looks toward +z). Mouth landmarks were measured on the model itself.
"""
import json, math, struct, sys
import numpy as np

SRC, DST = sys.argv[-2], sys.argv[-1]
FACE = ['rest', 'sil', 'PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U']
# The model is stored in its bind pose (a T-pose): there the face looks along +x, up is +y and across the face is z.
# Landmarks measured on the model's own side profile: lip line, nose base above it, chin below it.
C = np.array([0.0555, 0.7700, 0.0])
HALF_W, HALF_H = 0.020, 0.0065
SEAM = 0.0009                              # half height of the strip of triangles cut along the lip line            # half width of the mouth, half the lip height

raw = open(SRC, 'rb').read()
jlen = struct.unpack('<I', raw[12:16])[0]
gltf = json.loads(raw[20:20 + jlen])
bin0 = bytearray(raw[28 + jlen:])
assert raw[24 + jlen:28 + jlen] == b'BIN\x00'

def view_bytes(vi):
    v = gltf['bufferViews'][vi]; o = v.get('byteOffset', 0)
    return bin0, o, v['byteLength'], v.get('byteStride')

def read_vec3(ai):
    a = gltf['accessors'][ai]; b, o, n, stride = view_bytes(a['bufferView'])
    o += a.get('byteOffset', 0); stride = stride or 12
    buf = np.frombuffer(bytes(b), dtype=np.uint8)
    out = np.empty((a['count'], 3), dtype=np.float32)
    for i in range(3):
        idx = o + np.arange(a['count']) * stride + i * 4
        out[:, i] = np.frombuffer(buf[idx[:, None] + np.arange(4)].tobytes(), dtype='<f4')
    return out

def add_view(data: bytes, target=None):
    while len(bin0) % 4: bin0.append(0)
    off = len(bin0); bin0.extend(data)
    v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
    if target: v['target'] = target
    gltf['bufferViews'].append(v); return len(gltf['bufferViews']) - 1

def add_accessor(**kw):
    gltf['accessors'].append(kw); return len(gltf['accessors']) - 1

mesh_i = next(i for i, m in enumerate(gltf['meshes']) if len(m['primitives'][0]['attributes']) >= 4)
prim = gltf['meshes'][mesh_i]['primitives'][0]
pos = read_vec3(prim['attributes']['POSITION']).astype(np.float64)

# ---------------------------------------------------------------------------------------------------------------
# Geometry stage: the lips are one welded surface on a coarse mesh. Refine the lip area, then split the lip seam
# into an upper edge and a lower edge that coincide when the mouth is closed (no visible change) and can part.
# ---------------------------------------------------------------------------------------------------------------
ATTR = {k: prim['attributes'][k] for k in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0')}
def read_attr(name):
    a = gltf['accessors'][ATTR[name]]; v = gltf['bufferViews'][a['bufferView']]
    comp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = {5126: '<f4', 5121: 'u1', 5123: '<u2', 5125: '<u4'}[a['componentType']]
    sz = np.dtype(dt).itemsize; st = v.get('byteStride') or comp * sz; o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    buf = np.frombuffer(bytes(bin0), dtype=np.uint8)
    return np.stack([np.frombuffer(buf[o + np.arange(a['count'])[:, None] * st + sz * i + np.arange(sz)].tobytes(), dtype=dt)
                     for i in range(comp)], 1).astype(np.float64), dt
A = {}; DT = {}
for k in ATTR: A[k], DT[k] = read_attr(k)
ia0 = gltf['accessors'][prim['indices']]; ib0 = gltf['bufferViews'][ia0['bufferView']]
idt0 = {5123: '<u2', 5125: '<u4'}[ia0['componentType']]
TRI = np.frombuffer(bytes(bin0[ib0.get('byteOffset', 0) + ia0.get('byteOffset', 0):][:ia0['count'] * np.dtype(idt0).itemsize]), dtype=idt0).reshape(-1, 3).astype(np.int64)

def new_vertex(i, j, t=0.5):
    """a vertex on the edge i-j with every attribute interpolated (joint weights blended, the four strongest kept)"""
    out = {}
    for k in verts:
        if k in ('JOINTS_0', 'WEIGHTS_0'): continue
        out[k] = np.asarray(verts[k][i]) * (1 - t) + np.asarray(verts[k][j]) * t
    n = out['NORMAL']; out['NORMAL'] = n / max(np.linalg.norm(n), 1e-9)
    inf = {}
    for src, w in ((i, 1 - t), (j, t)):
        for jj, ww in zip(verts['JOINTS_0'][src], verts['WEIGHTS_0'][src]):
            inf[int(jj)] = inf.get(int(jj), 0.0) + w * ww
    top = sorted(inf.items(), key=lambda kv: -kv[1])[:4]
    tot = sum(w for _, w in top) or 1.0
    top += [(0, 0.0)] * (4 - len(top))
    out['JOINTS_0'] = np.array([[j_ for j_, _ in top]], dtype=np.float64)[0]
    out['WEIGHTS_0'] = np.array([[w / tot for _, w in top]], dtype=np.float64)[0]
    return out

verts = {k: [row for row in A[k]] for k in A}
def push(v):
    for k in verts: verts[k].append(v[k])
    return len(verts['POSITION']) - 1

P0 = A['POSITION']
def in_box(i, pad=0.0):
    p = P0[i] if i < len(P0) else np.array(verts['POSITION'][i])
    return abs(p[2] - C[2]) < 0.032 + pad and 0.738 < p[1] < 0.802 and p[0] - C[0] > -0.03

# (a) one level of 1->4 subdivision for every triangle in the lip area
mid_cache = {}
def mid(i, j):
    key = (min(i, j), max(i, j))
    if key not in mid_cache: mid_cache[key] = push(new_vertex(key[0], key[1]))
    return mid_cache[key]
tris = []
for a_, b_, c_ in TRI:
    if in_box(a_) and in_box(b_) and in_box(c_):
        ab, bc, ca = mid(a_, b_), mid(b_, c_), mid(c_, a_)
        tris += [(a_, ab, ca), (ab, b_, bc), (ca, bc, c_), (ab, bc, ca)]
    else: tris.append((a_, b_, c_))
print('subdivided lip area:', len(TRI), '->', len(tris), 'triangles')

# (b) split the lip seam: cut at the lip line, give the upper and lower side their own vertices
def P(i): return np.array(verts['POSITION'][i])
side = lambda i: P(i)[1] - C[1]
LIM = HALF_W * 0.9
cut_cache = {}
def cut_vertex(i, j):
    """returns (upper copy, lower copy) of the point where edge i-j crosses the lip line"""
    key = (min(i, j), max(i, j))
    if key not in cut_cache:
        di, dj = side(key[0]), side(key[1]); t = di / (di - dj)
        v = new_vertex(key[0], key[1], t); v['POSITION'][1] = C[1]
        cut_cache[key] = (push(v), push({k: np.array(x, copy=True) for k, x in v.items()}))
    return cut_cache[key]
final = []; cutn = 0
for a_, b_, c_ in tris:
    ids = (a_, b_, c_); ps = [P(i) for i in ids]
    near = all(abs(p[2] - C[2]) < LIM for p in ps) and all(p[0] - C[0] > -0.03 for p in ps)
    ds = [p[1] - C[1] for p in ps]
    if not near or not (min(ds) < 0 < max(ds)):
        final.append(ids); continue
    cutn += 1
    # rotate so that the lone vertex on one side comes first
    pos_ = [d > 0 for d in ds]
    k = next(n for n in range(3) if pos_[n] != pos_[(n + 1) % 3] and pos_[n] != pos_[(n + 2) % 3])
    o0, o1, o2 = ids[k], ids[(k + 1) % 3], ids[(k + 2) % 3]
    lone_up = pos_[k]
    u1, l1 = cut_vertex(o0, o1); u2, l2 = cut_vertex(o0, o2)
    if lone_up:       # o0 above; o1, o2 below
        final += [(o0, u1, u2), (l1, o1, o2), (l1, o2, l2)]
    else:             # o0 below; o1, o2 above
        final += [(o0, l1, l2), (u1, o1, o2), (u1, o2, u2)]
print('lip-line triangles split:', cutn, '; vertices now', len(verts['POSITION']))

# (c) write the refined mesh back: new tightly packed attribute views, new index buffer
def put(name, arr, comptype, normalized=None):
    arr = np.array(arr)
    dt = {5126: '<f4', 5121: 'u1', 5123: '<u2', 5125: '<u4'}[comptype]
    if dt == 'u1' or dt == '<u2': arr = np.rint(arr)
    vi = add_view(arr.astype(dt).tobytes(), 34962)
    a = gltf['accessors'][ATTR[name]]
    a['bufferView'] = vi; a['byteOffset'] = 0; a['count'] = int(len(arr))
    if name == 'POSITION': a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
for k in ATTR:
    ct = gltf['accessors'][ATTR[k]]['componentType']
    put(k, np.array(verts[k]), ct)
FIN = np.array(final, dtype=np.uint32)
iv_ = add_view(FIN.tobytes(), 34963)
ia0['bufferView'] = iv_; ia0['byteOffset'] = 0; ia0['count'] = int(FIN.size); ia0['componentType'] = 5125
pos = np.array(verts['POSITION'], dtype=np.float64)

# --- which vertices belong to the face around the lips (front of the head only: never the collar or the back) ---
dr = pos[:, 2] - C[2]; du = pos[:, 1] - C[1]; df = pos[:, 0] - C[0]
front = (df > -0.040) & (pos[:, 1] > 0.728)
u = dr / HALF_W; v = du / HALF_H
r = np.sqrt(u ** 2 * 0.55 + (v / 2.6) ** 2)
fall = np.clip(1 - r / 2.2, 0, 1); fall = fall * fall * (3 - 2 * fall) * front
region = np.where(fall > 1e-4)[0]
print('face vertices moved:', len(region))

lower = np.clip(0.5 - v * 2.2, 0, 1)
lower = lower * lower * (3 - 2 * lower)
for _u, _l in cut_cache.values():          # the two copies of every seam vertex belong to opposite lips
    lower[_u] = 0.0; lower[_l] = 1.0
upper = 1 - lower
corner = np.clip((np.abs(u) - 0.35) / 0.65, 0, 1)
sgn = np.sign(u)
cheek = np.clip(1 - np.abs(v) / 3.0, 0, 1)
centre = np.exp(-np.abs(u) ** 2)

def shape(jaw=0, lowerUp=0, upperUp=0, wide=0, round_=0, push=0, smile=0, tuck=0):
    """Per-vertex displacement in metres, in the face's own axes: Dr across, Du up, Df forward."""
    Dr = np.zeros(len(pos)); Du = np.zeros(len(pos)); Df = np.zeros(len(pos))
    Du += -jaw * lower * fall
    Df += -jaw * 0.25 * lower * fall
    Du += upperUp * upper * centre * fall
    Du += lowerUp * lower * centre * fall * (np.abs(v) < 2.2)
    Dr += wide * sgn * corner * fall
    Du += smile * corner * fall * cheek
    Dr += -round_ * sgn * corner * fall * 0.8
    Df += (round_ * 0.9 + push) * (0.35 + 0.65 * (1 - np.abs(u).clip(0, 1))) * fall * (np.abs(v) < 2.4)
    Du += tuck * lower * fall * (np.abs(u) < 1.3)
    Df += -tuck * 0.6 * lower * fall * (np.abs(u) < 1.3)
    D = np.zeros_like(pos); D[:, 0] = Df; D[:, 1] = Du; D[:, 2] = Dr
    return D

mm = 0.001
SHAPES = {
    'rest': {}, 'sil': {},
    'PP': dict(upperUp=-0.8 * mm, lowerUp=1.4 * mm),
    'FF': dict(tuck=3.2 * mm, jaw=1.0 * mm, upperUp=1.0 * mm),
    'TH': dict(jaw=3 * mm, push=1.2 * mm),
    'DD': dict(jaw=3.8 * mm, wide=1.2 * mm),
    'kk': dict(jaw=4.5 * mm, wide=0.8 * mm),
    'CH': dict(jaw=3 * mm, round_=3.2 * mm),
    'SS': dict(jaw=1.4 * mm, wide=3 * mm, smile=0.8 * mm),
    'nn': dict(jaw=1.8 * mm, wide=0.6 * mm),
    'RR': dict(jaw=2.6 * mm, round_=2.2 * mm),
    'aa': dict(jaw=9.5 * mm, wide=0.8 * mm, upperUp=1.0 * mm),
    'E': dict(jaw=4.5 * mm, wide=4.5 * mm, smile=1.1 * mm),
    'I': dict(jaw=2.6 * mm, wide=5.5 * mm, smile=1.5 * mm),
    'O': dict(jaw=6.5 * mm, round_=5 * mm),
    'U': dict(jaw=3 * mm, round_=7 * mm),
}

targets = []
for name in FACE:
    D = shape(**SHAPES[name]).astype(np.float32)
    idx = np.where(np.abs(D).max(axis=1) > 1e-7)[0].astype(np.uint32)
    if len(idx) == 0: idx = np.array([int(region[0])], dtype=np.uint32); D[idx[0]] = 0   # the "rest" shapes are empty
    iv = add_view(idx.tobytes()); vv = add_view(D[idx].tobytes())
    pa = gltf['accessors'][prim['attributes']['POSITION']]
    a = add_accessor(componentType=5126, count=pa['count'], type='VEC3',
                     sparse={'count': int(len(idx)), 'indices': {'bufferView': iv, 'componentType': 5125}, 'values': {'bufferView': vv}})
    targets.append({'POSITION': a})
prim['targets'] = targets
gltf['meshes'][mesh_i]['extras'] = {**gltf['meshes'][mesh_i].get('extras', {}), 'targetNames': FACE}
gltf['meshes'][mesh_i]['weights'] = [0.0] * len(FACE)

# --- mouth interior and teeth, parented to the Head bone so they move with the head ---
nodes = gltf['nodes']
head = next(i for i, n in enumerate(nodes) if n.get('name') == 'Head')
sk = gltf['skins'][0]; hj = sk['joints'].index(head)
ia = gltf['accessors'][sk['inverseBindMatrices']]; iv = gltf['bufferViews'][ia['bufferView']]
ibm = np.frombuffer(bytes(bin0[iv.get('byteOffset', 0) + ia.get('byteOffset', 0):][:ia['count'] * 64]), dtype='<f4').reshape(-1, 4, 4)[hj].T.astype(np.float64)
inv = ibm   # bind space -> Head joint space: a child of the Head joint then lands exactly where the skinned face is

def ellipsoid(centre, radii, seg=14, ring=10):
    P, N, I = [], [], []
    for j in range(ring + 1):
        th = math.pi * j / ring
        for i in range(seg + 1):
            ph = math.tau * i / seg
            n = np.array([math.sin(th) * math.cos(ph), math.cos(th), math.sin(th) * math.sin(ph)])
            P.append(centre + n * radii); N.append(n)
    for j in range(ring):
        for i in range(seg):
            a = j * (seg + 1) + i; I += [a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2]
    return np.array(P), np.array(N), np.array(I, dtype=np.uint16)

def to_head(P, N):
    P4 = np.c_[P, np.ones(len(P))] @ inv.T
    N3 = N @ inv[:3, :3].T; N3 /= np.linalg.norm(N3, axis=1, keepdims=True)
    return P4[:, :3].astype(np.float32), N3.astype(np.float32)

def add_prim(P, N, I, material):
    P, N = to_head(P, N)
    pv = add_view(P.tobytes(), 34962); nv = add_view(N.tobytes(), 34962); iv = add_view(I.tobytes(), 34963)
    pa = add_accessor(bufferView=pv, componentType=5126, count=len(P), type='VEC3', min=P.min(0).tolist(), max=P.max(0).tolist())
    na = add_accessor(bufferView=nv, componentType=5126, count=len(N), type='VEC3')
    ia = add_accessor(bufferView=iv, componentType=5123, count=len(I), type='SCALAR')
    return {'attributes': {'POSITION': pa, 'NORMAL': na}, 'indices': ia, 'material': material}

gltf.setdefault('materials', [])
gltf['materials'].append({'name': 'mouth-inner', 'pbrMetallicRoughness': {'baseColorFactor': [0.07, 0.012, 0.014, 1], 'metallicFactor': 0, 'roughnessFactor': 0.75}})
inner_m = len(gltf['materials']) - 1
gltf['materials'].append({'name': 'teeth', 'pbrMetallicRoughness': {'baseColorFactor': [0.80, 0.76, 0.68, 1], 'metallicFactor': 0, 'roughnessFactor': 0.45}})
teeth_m = len(gltf['materials']) - 1
cav = ellipsoid(C + np.array([-0.0105, -0.0005, 0.0]), np.array([0.0115, 0.0085, 0.0150]))
# an upper tooth row just behind the upper lip, a lower one behind the lower lip
up = ellipsoid(C + np.array([-0.0035, 0.0030, 0.0]), np.array([0.0028, 0.0020, 0.0088]))
lo = ellipsoid(C + np.array([-0.0035, -0.0035, 0.0]), np.array([0.0026, 0.0018, 0.0082]))
prims = [add_prim(*cav, inner_m), add_prim(*up, teeth_m), add_prim(*lo, teeth_m)]
gltf['meshes'].append({'name': 'mouth-interior', 'primitives': prims})
nodes.append({'name': 'MouthInterior', 'mesh': len(gltf['meshes']) - 1})
nodes[head].setdefault('children', []).append(len(nodes) - 1)

gltf['buffers'][0]['byteLength'] = len(bin0)
js = json.dumps(gltf, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
while len(bin0) % 4: bin0.append(0)
out = b'glTF' + struct.pack('<II', 2, 12 + 8 + len(js) + 8 + len(bin0)) + struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(bin0)) + b'BIN\x00' + bytes(bin0)
open(DST, 'wb').write(out)
print('B283 visemes added:', DST, len(out), 'bytes,', len(FACE), 'morph targets')
