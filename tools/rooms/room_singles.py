"""B284 room: STAAR Love Singles & In the Streets Realm lounge. python room_singles.py <love-singles.png> <out.glb>"""
from rooms_lib import *
FL = mat('black-marble', (.05, .045, .07), .5, .08); G = mat('gold-trim', (1, .72, .32), 1, .22, emit=(1, .66, .25), strength=1.2)
GM = mat('gold', (.95, .7, .35), 1, .2); CH = mat('chrome', (.85, .87, .9), 1, .12)
LEA = mat('black-leather', (.03, .03, .035), .2, .4); PU = mat('neon-purple', (.6, .2, 1), 0, .3, emit=(.55, .2, 1), strength=6)
GL = mat('glass', (.5, .4, .8), 0, .05, alpha=.25); SW = mat('sign-white', (1, 1, 1), 0, .4, emit=(1, .97, .92), strength=4)
SB = mat('sign-back', (.04, .02, .08), .6, .25); FIRE = mat('fire', (1, .4, .1), 0, .5, emit=(1, .45, .1), strength=8)
BAR = mat('bar-shelf', (.4, .25, .1), .5, .3, emit=(1, .7, .3), strength=1.2)
CY0 = 12
floor(26, FL, CY0); rings(CY0, (6, 11, 16, 21), PU)
top = dais(0, CY0 + 8, (5, 4.2), mat('purple-stage', (.1, .04, .2), .5, .2), PU, .3)  # the lit stage
cyl(2.8, 4.8, 0, CY0 + 8, top, GL, 40); ring(2.8, .05, 0, CY0 + 8, top + 4.8, PU); ring(3.6, .06, 0, CY0 + 8, 6.5, GM)
cyl(.5, 1.8, 0, CY0 + 8, top, PU, 12); sphere(.4, 0, CY0 + 8, top + 1.9, PU, 12)
# fire pit centre foreground
cyl(2.2, .5, 0, CY0 - 2, 0, mat('pit', (.05, .05, .06), .8, .3), 32); cyl(1.7, .3, 0, CY0 - 2, .5, FIRE, 24); ring(2.2, .05, 0, CY0 - 2, .5, GM); solid_cyl(0, CY0 - 2, 2.2, .6)
for deg in (-110, -60, 60, 110):
    a = math.radians(deg); x, y = math.sin(a) * 8 , CY0 - 2 - math.cos(a) * 8 + 5
    sofa(x, y, facing(x, y - CY0 + 2) , LEA, 3.6, GM)
# gold lion statues flanking, bar wall with shelves
for s in (-1, 1):
    x = s * 17; y = CY0 + 3
    box(2, 3.4, 1.4, x, y, 0, GM); sphere(1.1, x, y + .6, 2.2, GM, 16); box(1.6, 2.2, 1.2, x, y - .4, 1.4, GM); solid_box(x, y, 2, 3.4, 3.6)
for k in range(5): box(9, .4, .08, -12 if False else 12, CY0 + 17 - .2, 1 + k * 1.3, BAR); 
box(10, .6, 7.4, 12, CY0 + 18, 0, mat('bar-back', (.04, .03, .05), .6, .3)); box(10, 1.2, 1.1, 12, CY0 + 15.4, 0, GM); solid_box(12, CY0 + 16.7, 10, 3, 7)
column_ring(CY0, 22, 14, 10, PU, GM, .3, arc=(-95, 95))
sign('STAAR LOVE', 1.4, 0, CY0 + 24, 9.5, 0, PU, w=10, h=2.4, back=SB)
sign('SINGLES & IN THE STREETS REALM', .45, 0, CY0 + 23.9, 7.7, 0, SW, w=11, h=.8, back=SB)
cyl(150, .02, 0, CY0 + 70, -.3, mat('night-water', (.02, .04, .12), .6, .1, emit=(.12, .12, .5), strength=.5), 48)
skyline(CY0, dmin=42, dmax=70, n=30, hmax=55)
solid_cyl(0, CY0 + 8, 5, 6.4)
finish('singles', spawn=(0, 0), route=((0, 0), (0, 4)), walk_r=23, walk_cy=CY0)
