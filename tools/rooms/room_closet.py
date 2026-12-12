"""B284 room: STAAR Closet (style). White couture hall with crystal arches and garment racks. python room_closet.py <style.png> <out.glb>"""
from rooms_lib import *
FL = mat('white-marble', (.72, .74, .8), .35, .08); G = mat('gold-trim', (1, .72, .32), 1, .22, emit=(1, .66, .25), strength=1.2)
CH = mat('chrome', (.85, .87, .9), 1, .12); WH = mat('white-lacquer', (.9, .91, .93), .3, .2); FUR = mat('white-fur', (.92, .92, .95), 0, .98)
GL = mat('glass', (.7, .8, .95), 0, .05, alpha=.25); SW = mat('sign-white', (1, 1, 1), 0, .4, emit=(1, .97, .92), strength=4)
SB = mat('sign-back', (.04, .04, .06), .6, .25); CR = mat('crystal', (.85, .92, 1), .1, .05, emit=(.8, .9, 1), strength=1.6)
CY = mat('holo-cyan', (.3, .8, 1), 0, .3, emit=(.25, .75, 1), strength=3.2); CLO = [mat('cloth-%d' % i, c, 0, .7) for i, c in enumerate(((.9, .9, .92), (.12, .12, .15), (.75, .7, .6), (.3, .3, .4)))]
CY0 = 12
floor(27, FL, CY0); rings(CY0, (6, 11, 16, 21), G)
top = dais(0, CY0, (4.8, 4.0), WH, G, .25)
cyl(2.4, 5.2, 0, CY0, top, GL, 40); ring(2.4, .05, 0, CY0, top + 5.2, CY)
for k in range(5):   # the crown in the glass cylinder
    a = k / 5 * math.tau; bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=.2, radius2=0, depth=1.3, location=(math.cos(a) * .7, CY0 + math.sin(a) * .7, top + 2.6)); assign(bpy.context.object, G)
ring(.75, .1, 0, CY0, top + 2.0, G)
# garment racks lining both sides
for s in (-1, 1):
    for k in range(5):
        x = s * (11 + k * 1.2); y = CY0 - 6 + k * 5; yaw = facing(x, y - CY0 + 10)
        cyl(.04, 2.4, x, y, 0, CH, 6); box(.04, 3.2, .04, x, y, 2.3, CH, 0)
        for j in range(8): box(.35, .08, 1.3, x - .1, y - 1.4 + j * .4, 1.0, CLO[(j + k) % 4], 0)
        solid_box(x, y, 1, 3.4, 2.4)
# fur seating
for s in (-1, 1):
    sphere(1.5, s * 7.5, CY0 - 6, .9, FUR, 20); sphere(1.2, s * 9, CY0 - 5, .7, FUR, 20); solid_cyl(s * 7.5, CY0 - 6, 1.6, 1.8)
# crystal arches with the RSF entry
for k in range(7):
    a = math.radians(-75 + k * 25); x, y = math.sin(a) * 23, CY0 + math.cos(a) * 23; yaw = facing(x, y - CY0 + 30)
    for s in (-1, 1): bx_, by_ = L(x, y, yaw, s * 2.3, 0); cyl(.28, 9, bx_, by_, 0, CR, 12); solid_cyl(bx_, by_, .3, 9)
    bpy.ops.mesh.primitive_torus_add(major_radius=2.3, minor_radius=.25, major_segments=24, minor_segments=8, location=(x, y, 9), rotation=(math.pi / 2, 0, yaw)); assign(bpy.context.object, CR)
sign('STAAR STYLE', 1.5, 0, CY0 + 25, 11.5, 0, mat('silver-sign', (.85, .87, .92), 1, .2, emit=(.8, .85, 1), strength=2), w=10, h=2.6, back=SB)
sign('THE STAR CLOSET', .5, 0, CY0 + 24.9, 9.7, 0, SW, w=7, h=.9, back=SB)
sign('RSF · RISING STAARFORM', .6, 12, CY0 + 20, 6, facing(12, 20) , G, w=8, h=1.4, back=SB)
cyl(150, .02, 0, CY0 + 70, -.3, mat('white-sky', (.8, .85, .95), 0, .5, emit=(.8, .85, 1), strength=1.4), 48)
skyline(CY0, dmin=50, dmax=75, n=24, hmax=45)
solid_cyl(0, CY0, 5, 5.5)
finish('closet', spawn=(0, 1), route=((0, 1), (0, 5)), walk_r=25, walk_cy=CY0)
