"""Render a room builder's geometry from the approved picture's own camera, for overlay alignment.
python render_from_picture.py <builder.py> <picture.png> <out.png> <eye_h> <fov_deg> [x y yaw_deg]"""
import sys, math, os
builder, pic, out, eye_h, fov = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5])
cx = float(sys.argv[6]) if len(sys.argv) > 6 else 0.0
cy = float(sys.argv[7]) if len(sys.argv) > 7 else 0.0
yaw = float(sys.argv[8]) if len(sys.argv) > 8 else 0.0
src = open(builder).read()
cut = src.index('# ---------- export')
sys.argv = [builder, pic, '/tmp/unused.glb']
g = {'__name__': 'room'}
exec(compile(src[:cut], builder, 'exec'), g)
bpy = g['bpy']; scene = bpy.context.scene
from PIL import Image
W0, H0 = Image.open(pic).size
RW = 960; RH = int(RW * H0 / W0)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); scene.collection.objects.link(cam)
cam.data.sensor_fit = 'VERTICAL'; cam.data.sensor_height = 24
cam.data.angle_y = math.radians(fov)
cam.location = (cx, cy, eye_h)
cam.rotation_euler = (math.pi / 2, 0, math.radians(yaw))  # looks along +Y
scene.camera = cam
scene.render.engine = 'CYCLES'; scene.cycles.samples = 24; scene.cycles.device = 'CPU'
scene.render.resolution_x, scene.render.resolution_y = RW, RH
w = bpy.data.worlds.new('w'); w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.025, 0.06, 1); scene.world = w
scene.render.filepath = out; bpy.ops.render.render(write_still=True)
# overlay with the picture
a = Image.open(out).convert('RGB'); b = Image.open(pic).convert('RGB').resize(a.size)
Image.blend(a, b, 0.5).save(out.replace('.png', '-overlay.png'))
print('rendered', out)
