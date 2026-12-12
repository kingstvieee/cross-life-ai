"""B284 room: STAAR Love, the Relationship Realm lounge. python room_love.py <love.png> <out.glb>"""
from rooms_lib import *
FL = mat('rose-marble', (.55, .45, .5), .4, .08); G = mat('gold-trim', (1, .72, .32), 1, .22, emit=(1, .66, .25), strength=1.2)
GM = mat('gold', (.95, .7, .35), 1, .2); CH = mat('chrome', (.85, .87, .9), 1, .12)
VEL = mat('red-velvet', (.45, .02, .1), 0, .85); PK = mat('neon-pink', (1, .3, .6), 0, .3, emit=(1, .25, .6), strength=5)
GL = mat('glass', (.65, .55, .8), 0, .05, alpha=.25); SW = mat('sign-white', (1, 1, 1), 0, .4, emit=(1, .97, .92), strength=4)
SB = mat('sign-back', (.08, .02, .06), .6, .25); FUR = mat('teddy-fur', (.5, .26, .12), 0, .95)
FIRE = mat('fire', (1, .4, .1), 0, .5, emit=(1, .45, .1), strength=8); CHD = mat('crystal', (1, .95, .9), .1, .05, emit=(1, .9, .8), strength=2.5)
CY0 = 12
floor(26, FL, CY0); rings(CY0, (6, 10, 15, 20), G)
top = dais(0, CY0, (4.6, 3.9, 3.2), mat('white-lacquer', (.9, .91, .93), .3, .2), G, .22)
cyl(2.4, 4.4, 0, CY0, top, GL, 40); ring(2.4, .05, 0, CY0, top + 4.4, PK); ring(2.4, .05, 0, CY0, top + .05, PK)
for k in range(2): bpy.ops.mesh.primitive_torus_add(major_radius=.9, minor_radius=.07, major_segments=24, minor_segments=8, location=(math.cos(k * 1.6 - .8) * .45, CY0, top + 2.2 + (k * .2)), rotation=(math.pi / 2, 0, 0)); assign(bpy.context.object, PK)
sphere(.8, 0, CY0, top + 2.3, PK, 24)    # the glowing heart/cupid core
# chandelier of crystal drops
ring(5.5, .08, 0, CY0, 11.5, G); cyl(.06, 3, 0, CY0, 11.5, CH, 6)
for k in range(48):
    a = k / 48 * math.tau; r = 3 + (k % 3) * 1.1
    sphere(.12, math.cos(a) * r, CY0 + math.sin(a) * r, 11.2 - (k % 4) * .5, CHD, 6)
# red velvet sofas around the realm
for i, deg in enumerate((-70, -40, 40, 70)):
    a = math.radians(deg); x, y = math.sin(a) * 11, CY0 - math.cos(a) * 3 + 6
    sofa(x, y, facing(x, y - CY0 + 10) + .2 * (1 if deg > 0 else -1), VEL, 3.4, G)
for x, y in ((-6, 4), (6, 4)): cyl(.8, .55, x, y, 0, GM, 24); solid_cyl(x, y, .8, .6)
# giant teddy bear (sculpted from spheres) and the fireplace
bx, by = -14, CY0 + 6
for r, z in ((1.6, 1.6), (1.1, 3.4)): sphere(r, bx, by, z, FUR, 24)
for s in (-1, 1): sphere(.4, bx + s * .8, by, 4.4, FUR, 12); sphere(.5, bx + s * 1.5, by, 2.2, FUR, 12); sphere(.55, bx + s * .9, by + 1, .6, FUR, 12)
sphere(.45, bx, by + 1.1, 3.3, mat('snout', (.8, .6, .4), 0, .9), 12); solid_cyl(bx, by, 1.8, 5)
hx, hy = 8, CY0 + 14
box(5, 1.2, 3.6, hx, hy, 0, mat('stone', (.1, .09, .1), .3, .3)); box(3.4, .3, 2.2, hx, hy - .5, .3, FIRE); solid_box(hx, hy, 5, 1.2, 3.6)
# arched wall and signage
column_ring(CY0, 22, 14, 10, G, G, .35, arc=(-95, 95))
sign('STAAR LOVE', 1.6, 0, CY0 + 24, 9, 0, mat('neon-pink-sign', (1, .5, .75), 0, .3, emit=(1, .4, .7), strength=5), w=11, h=2.8, back=SB)
sign('THE LOVE LOUNGE', .5, 0, CY0 + 23.9, 7.2, 0, SW, w=7, h=.9, back=SB)
cyl(150, .02, 0, CY0 + 70, -.3, mat('night-water', (.02, .05, .12), .6, .1, emit=(.1, .2, .5), strength=.5), 48)
skyline(CY0, dmin=42, dmax=70, n=30, hmax=55)
solid_cyl(0, CY0, 4.8, 4.5)
finish('love', spawn=(0, 1), route=((0, 1), (0, 5)), walk_r=23, walk_cy=CY0)
