"""B284 room: STAARSONIC studio. Mixing desk, giant headphones, speaker stacks, waterfalls. python room_studio.py <staarsonic.png> <out.glb>"""
from rooms_lib import *
FL = mat('dark-floor', (.05, .045, .06), .5, .1); G = mat('gold-trim', (1, .72, .32), 1, .22, emit=(1, .66, .25), strength=1.2)
GM = mat('gold', (.95, .7, .35), 1, .2); CH = mat('chrome', (.85, .87, .9), 1, .12); DK = mat('dark-metal', (.05, .05, .06), .8, .3)
WD = mat('walnut', (.25, .12, .06), .2, .35); OR = mat('neon-orange', (1, .5, .1), 0, .3, emit=(1, .45, .1), strength=5)
BL = mat('neon-blue', (.2, .5, 1), 0, .3, emit=(.2, .5, 1), strength=5); SW = mat('sign-white', (1, 1, 1), 0, .4, emit=(1, .97, .92), strength=4)
SB = mat('sign-back', (.03, .03, .05), .6, .25); WF = mat('waterfall', (.7, .9, 1), 0, .2, emit=(.6, .85, 1), strength=3)
CY0 = 12
floor(26, FL, CY0); rings(CY0, (7, 12, 18), OR)
box(14, 3.2, .9, 0, CY0 + 4, 0, WD); box(14.4, 3.4, .1, 0, CY0 + 4, .9, G)   # the console
box(12, 2.4, .35, 0, CY0 + 4.4, 1.0, DK)
for k in range(24): box(.2, .5, .08, -5.5 + k * .48, CY0 + 4.2, 1.35, BL if k % 3 else OR)
for s in (-1, 1): box(3, 1.6, 1.1, s * 8.5, CY0 + 4, 0, WD); box(3.1, 1.7, .08, s * 8.5, CY0 + 4, 1.1, G)
solid_box(0, CY0 + 4, 14.4, 3.4, 1.1); solid_box(-8.5, CY0 + 4, 3, 1.6, 1.2); solid_box(8.5, CY0 + 4, 3, 1.6, 1.2)
cyl(.45, .6, 0, CY0 + 1.5, 0, WD, 16); box(1.1, 1.1, .12, 0, CY0 + 1.5, .6, mat('chair-leather', (.5, .3, .15), 0, .5))   # chair
# giant diamond headphones hovering over the console
ring(3.0, .45, 0, CY0 + 4, 7.2, GM); bpy.ops.mesh.primitive_torus_add(major_radius=3.0, minor_radius=.3, major_segments=48, minor_segments=8, location=(0, CY0 + 4, 7.2), rotation=(math.pi / 2, 0, 0)); assign(bpy.context.object, CH)
for s in (-1, 1): cyl(1.4, 1.2, s * 3.0, CY0 + 4, 5.8, CH, 32); cyl(1.1, 1.25, s * 3.0, CY0 + 4, 5.77, mat('cushion', (.4, .2, .1), 0, .8), 32)
for deg, lab in ((-62, 'VOCAL\nSTUDIO'), (-32, 'BEAT\nLAB'), (32, 'MIX &\nMASTER'), (62, 'MUSIC VIDEO\nSUITE')):
    a = math.radians(deg); x, y = math.sin(a) * 18, CY0 + math.cos(a) * 18 - 4; yaw = facing(x, y - CY0 + 14)
    box(5.5, .6, 5, x, y, 0, DK, yaw); box(5.6, .7, .1, *L(x, y, yaw, 0, 0), 5, G, yaw); sign(lab, .5, *L(x, y, yaw, 0, .4), 3.6, yaw, SW, w=4.4, h=1.6, back=SB); solid_box(x, y, 5.5, .6, 5, yaw)
for s in (-1, 1):   # speaker stacks and waterfalls
    for k in range(3): box(1.6, 1.4, 1.6, s * 12.5, CY0 + 12, k * 1.65, DK); cyl(.5, .1, s * 12.5, CY0 + 11.3, .8 + k * 1.65, OR, 20)
    solid_box(s * 12.5, CY0 + 12, 1.8, 1.6, 5)
    box(3, .4, 17, s * 18, CY0 + 20, 0, WF)
column_ring(CY0, 24, 12, 11, CH, G, .3, arc=(-90, 90))
sign('STAARSONIC', 1.6, 0, CY0 + 25, 10.5, 0, GM, w=11, h=2.6, back=SB)
sign('THE MUSIC UNIVERSE · PORTAL 09', .45, 0, CY0 + 24.9, 8.7, 0, SW, w=10, h=.8, back=SB)
cyl(150, .02, 0, CY0 + 70, -.3, mat('night-water', (.02, .05, .12), .6, .1, emit=(.1, .2, .5), strength=.5), 48)
skyline(CY0, dmin=45, dmax=70, n=28, hmax=55)
finish('studio', spawn=(0, 0), route=((0, 0), (0, 3)), walk_r=24, walk_cy=CY0)
