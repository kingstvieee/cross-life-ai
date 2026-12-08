"""Rebuild the three private room review exports from repository artwork."""
from contextlib import contextmanager, nullcontext

import argparse

import bpy
import hashlib
import json
import math
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "scene-src/assets/locked-interior-review"

def material(name, rgb, metal=0.0, glow=0.0, image=None):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*rgb, 1)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = 0.29 if metal else 0.47
    shader.inputs["Emission Color"].default_value = (*rgb, 1)
    shader.inputs["Emission Strength"].default_value = glow
    if image:
        texture = result.node_tree.nodes.new("ShaderNodeTexImage")
        texture.image = bpy.data.images.load(str(image), check_existing=True)
        texture.image.pack()
        result.node_tree.links.new(texture.outputs["Color"], shader.inputs["Base Color"])
        result.node_tree.links.new(texture.outputs["Color"], shader.inputs["Emission Color"])
    return result

def shade(obj, name, mat, role=None, smooth=False):
    obj.name = name
    obj.data.materials.append(mat)
    if role:
        obj["staarCollisionRole"] = role
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = True
    return obj

def box(name, xyz, dimensions, mat, role=None, bevel=0.04):
    bpy.ops.mesh.primitive_cube_add(size=1, location=xyz)
    obj = shade(bpy.context.object, name, mat, role)
    obj.dimensions = dimensions
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        modifier = obj.modifiers.new("Rounded manufactured edges", "BEVEL")
        modifier.width = min(bevel, min(dimensions) * 0.2)
        modifier.segments = 2
    return obj

def tube(name, xyz, radius, depth, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=depth, location=xyz)
    return shade(bpy.context.object, name, mat, smooth=True)

def orb(name, xyz, radius, mat, scale=(1,1,1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=radius, location=xyz)
    obj = shade(bpy.context.object, name, mat, smooth=True)
    obj.scale = scale
    return obj

def trim(name, points, radius, mat):
    geo = bpy.data.curves.new(name, "CURVE")
    geo.dimensions = "3D"
    geo.bevel_depth = radius
    geo.bevel_resolution = 1
    spline = geo.splines.new("POLY")
    spline.points.add(len(points)-1)
    for vertex, point in zip(spline.points, points):
        vertex.co = (*point,1)
    obj = bpy.data.objects.new(name, geo)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    return shade(bpy.context.object, name, mat, smooth=True)

def arch(y, width, height, mat):
    points = [(width*math.cos(i*math.pi/36), y, 0.15+height*math.sin(i*math.pi/36)) for i in range(37)]
    trim("Vault arch", points, 0.10, mat)

def sign(name, action, x, y, z, frame, glow):
    group = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(group)
    group.location = (x,y,z)
    group["staarAction"] = action
    group["staarLabel"] = name
    group["staarLabelWidth"] = 2.15
    obj = box(name+" console face", (0,0,0), (2.38,0.20,0.63), frame)
    obj.parent = group
    obj = box(name+" face illumination", (0,-0.115,0), (2.20,0.035,0.48), glow)
    obj.parent = group
    return group

def art_display(image, frame, y=8.13):
    panel = material("Saved room artwork", (1,1,1), glow=0.35, image=image)
    texture = next(node for node in panel.node_tree.nodes if node.type == "TEX_IMAGE")
    w,h = texture.image.size
    width = min(7.8, 4.0 * w / h)
    height = width * h / w
    center = 3.18
    box("Art display frame", (0,y+.07,center),(width+.22,.16,height+.25),frame)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0,y-.03,center), rotation=(math.pi/2,0,0))
    obj = shade(bpy.context.object, "Original artwork in display frame", panel)
    obj.scale = (width,height,1)

def shell(m, entrance_arches):
    floor,wall,frame,glow=m[:4]
    box("Walkable main floor", (0,0,-.15),(17.6,19.0,.30),floor,"walkable",0)
    for x in [-8.75,8.75]:
        box("Continuous side wall",(x,0,2.85),(.38,19,5.7),wall,"solid")
        for y in [-6,-2,2,6]:
            box("Pilaster",(x*.974,y,2.7),(.25,.42,5.4),frame)
            box("Pilaster light",(x*.955,y,2.8),(.025,.075,4.3),glow)
    box("Rear exhibition wall",(0,8.9,2.7),(17.6,.5,5.4),wall,"solid")
    for y in entrance_arches:
        arch(y,8.35,5.58,frame)
    for x in [-5.7,5.7]:
        box("Inset floor light",(x,0,.011),(.032,18.4,.016),glow)
    for x in [-7.55,7.55]:
        box("Skirting trim",(x,0,.10),(.085,18.8,.065),frame)

def residence(m):
    floor,wall,metal,light,fabric,accent=m
    shell(m,[-7,-2,3,8])
    for side in [-1,1]:
        x=side*6.2
        box("Lounge seating base",(x,1.8,.33),(3.3,2.1,.65),fabric,"solid",.25)
        box("Lounge backrest",(x,2.7,.86),(3.3,.35,1.2),fabric,bevel=.20)
        for dx in [-1.0,0,1.0]:
            box("Tailored cushion",(x+dx,1.55,.69),(.92,1.5,.37),accent,bevel=.20)
        tube("Side table plinth",(x,-.45,.35),.45,.7,metal)
        tube("Polished side table",(x,-.45,.73),.79,.07,accent)
        box("Home system display surround",(x,7.1,1.65),(2.6,.48,3.3),metal,"solid")
        for i in range(5):
            box("Status indicator",(x-.77+ i*.38,6.84,2.15),(.20,.03,.20),light)
    for k in range(3):
        bpy.ops.mesh.primitive_torus_add(major_segments=48,minor_segments=8,major_radius=1.30+k*.40,minor_radius=.026,location=(0,2.4,5.02+k*.11))
        shade(bpy.context.object,"Suspended residence chandelier",light,smooth=True)

def dreams(m):
    floor,wall,metal,light,rock,water=m
    shell(m,[-6,0,6])
    for x,y,z in [(-5.9,2.6,1.45),(5.75,3.1,1.75),(-6.55,6.3,2.5),(6.6,6.8,2.65)]:
        obj=orb("Floating garden stone",(x,y,z),1.6,rock,(1.42,.9,.65))
        obj["staarCollisionRole"]="solid"
        tube("Floating terrace",(x,y,z+.65),1.65,.18,metal)
        trim("Illuminated terrace lip",[(x+1.62*math.cos(i*math.pi/22),y+1.62*math.sin(i*math.pi/22),z+.77) for i in range(45)],.026,light)
        for j in range(4):
            trim("Falling illuminated water",[(x-.5+j*.29,y-.93,z+.58),(x-.5+j*.27,y-1.23,z*.58),(x-.5+j*.25,y-1.55,.19)],.054,water)
        for j in [-1,1]:
            tube("Tree trunk",(x+j*.56,y+.24,z+1.1),.12,.88,metal)
            orb("Garden crown",(x+j*.56,y+.24,z+1.68),.55,water,(.95,.8,1.25))
    for x in [-6.4,6.4]:
        for z in [4.1,4.7]:
            orb("Hanging celestial lamp",(x,0,z),.19,light)

def studio(m):
    floor,wall,metal,light,console,screen=m
    shell(m,[-7,-.5,5.8,8])
    for i,x in enumerate([-6.0,-3.14,0,3.14,6.0]):
        y=4.7+0.10*(8-abs(x))
        box("Curved production console bay",(x,y,.49),(2.74,1.38,.98),console,"solid",.22)
        box("Floating display frame",(x,y+.43,2.02),(2.6,.18,1.34),metal,bevel=.12)
        box("Lit production display",(x,y+.32,2.02),(2.46,.032,1.20),screen)
        for k in range(9):
            box("Production timeline",(x-.91+k*.22,y+.296,1.69+.15*math.sin(k*1.9+i)),(.05,.024,.17+.12*(k%3)),light)
        for k in range(8):
            box("Tactile console key",(x-.8+k*.22,y-.49,1.0),(.105,.13,.035),light)
    for x in [-7.55,7.55]:
        for y in [-2.3,0.2]:
            box("Acoustic wall ribs",(x,y,2.4),(.30,2.1,3.7),console,bevel=.1)
            for i in range(6):
                box("Brushed acoustic strip",(x*.965,y-.85+i*.34,2.45),(.041,.045,3.42),metal)

ROOMS = {
    "home-residence": (residence,"assets/images/staarwardd/locked/home.png",(0.075,.067,.063),(.15,.12,.095),(.44,.28,.12),(.95,.76,.39),(.51,.39,.29),(.72,.58,.42)),
    "creativity-dream": (dreams,"assets/images/staarwardd/locked/creativity.png",(.25,.20,.33),(.19,.12,.25),(.59,.35,.16),(.95,.72,.40),(.30,.18,.39),(.63,.46,.82)),
    "diggitstaar-workstation": (studio,"../diggitsaar-studio.jpeg",(.41,.40,.45),(.24,.21,.27),(.67,.65,.72),(.98,.77,.54),(.28,.24,.33),(.67,.51,.84)),
}

def patch_nav(target):
    data = target.read_bytes()
    size = struct.unpack_from("<I",data,12)[0]
    doc=json.loads(data[20:20+size])
    doc.setdefault("extras",{})["staarNavigationCandidate"]={
        "coordinateSystem":"XZ_Y_UP", "spawnFixture":[0,4.75],
        "routePointsM":[[0,4.75],[0,1.7],[2.45,1.7],[2.45,0]],
        "capsuleRadiusM":0.35,
    }
    encoded = json.dumps(doc,separators=(",",":"),ensure_ascii=True).encode()
    encoded+=b" "*((-len(encoded))%4)
    tail=data[20+size:]
    data=struct.pack("<4sIII4s",b"glTF",2,20+len(encoded)+len(tail),len(encoded),b"JSON")+encoded+tail
    target.write_bytes(data)
    return hashlib.sha256(data).hexdigest()

@contextmanager
def stable_dream_sphere_export():
    import numpy as np
    from io_scene_gltf2.blender.exp import gltf2_blender_gather_primitives_extract as extractor

    original = extractor.extract_primitives
    count = 0

    def extract(materials, mesh, *args):
        nonlocal count
        primitives = original(materials, mesh, *args)
        if mesh.name.partition(".")[0] == "Sphere":
            for primitive in primitives:
                indices = primitive["indices"]
                if primitive.get("mode") not in (None, 4) or indices is None:
                    raise ValueError("Expected an indexed triangle mesh for the Dreams sphere")
                # Normalize before Blender caches accessors. Cyclic rotations preserve winding.
                corners = iter(indices)
                triangles = sorted(min((a, b, c), (b, c, a), (c, a, b))
                                   for a, b, c in zip(corners, corners, corners, strict=True))
                primitive["indices"] = np.asarray(triangles, dtype=indices.dtype).reshape(-1)
                count += 1
        return primitives

    extractor.extract_primitives = extract
    try:
        yield
        if count != 16:
            raise RuntimeError(f"Expected 16 stabilized Dreams spheres, got {count}")
    finally:
        extractor.extract_primitives = original


def build(destination):
    tools=json.loads((ROOT/"scene-src/locked-interior-tools.json").read_text())
    destination.mkdir(parents=True,exist_ok=True)
    for key,(stage,art,*colors) in ROOMS.items():
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mats=[material(name,rgb,metal,glow) for name,rgb,metal,glow in zip(
            ["Floor","Architecture","Metal trim","Ambient light","Set dressing","Accent"],
            colors,[.29,.22,.62,.1,.12,.26],[.07,.04,.09,1.25,.06,.32])]
        stage(mats)
        art_display(ROOT/art,mats[2])
        stations=[(-2.2,.85,1.50),(2.2,.85,1.50),(-2.2,3.25,2.20),(2.2,3.25,2.20)]
        for (name,action), (x,y,z) in zip(tools[key.split("-")[0]],stations):
            box(name+" pedestal",(x,y,(z-.25)/2),(.46,.50,z-.25),mats[2],"solid")
            sign(name,action,x,y,z,mats[2],mats[5])
        bpy.ops.wm.save_as_mainfile(filepath=str(destination/(key+".blend")))
        target=destination/(key+".glb")
        with stable_dream_sphere_export() if key == "creativity-dream" else nullcontext():
            bpy.ops.export_scene.gltf(filepath=str(target),export_format="GLB",export_extras=True,export_apply=True)
        digest=patch_nav(target)
        reference=hashlib.sha256((ROOT/art).read_bytes()).hexdigest()
        receipt={"schema":"staar-locked-interior-review-v1","worldKey":key,"modelSha256":digest,
                 "designEvidenceId":"repository-room-art-"+reference}
        (destination/(key+".json")).write_text(json.dumps(receipt,indent=2)+"\n")
        print(f"ROOM_EXPORT {key} {target.stat().st_size} {digest}",flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=DEST)
    arguments = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    build(parser.parse_args(arguments).output_dir.resolve())
