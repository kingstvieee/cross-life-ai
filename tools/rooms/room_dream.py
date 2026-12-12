"""B284 room: STAAR Dreams, the Creation Chamber with six studio pods. python room_dream.py <creativity.png> <out.glb>"""
from rooms_lib import *
FL = mat('pearl-floor', (0.5, 0.52, 0.6), 0.5, 0.1); G = mat('gold-trim', (1, .72, .32), 1, .22, emit=(1, .66, .25), strength=1.2)
CH = mat('chrome', (.85, .87, .9), 1, .12); WH = mat('white-lacquer', (.9, .91, .93), .3, .2)
CY = mat('holo-cyan', (.3, .8, 1), 0, .3, emit=(.25, .75, 1), strength=3.2); VI = mat('holo-violet', (.7, .4, 1), 0, .3, emit=(.65, .35, 1), strength=5)
GL = mat('glass', (.55, .65, .85), 0, .05, alpha=.25); SW = mat('sign-white', (1, 1, 1), 0, .4, emit=(1, .97, .92), strength=4)
SB = mat('sign-back', (.03, .035, .05), .6, .25); GS = mat('gold-sign', (1, .78, .4), 1, .2, emit=(1, .72, .35), strength=1.4)
BUST = mat('bronze-bust', (.55, .35, .22), 1, .25, emit=(1, .6, .3), strength=.5)
CY0 = 12
floor(27, FL, CY0); rings(CY0, (8, 12, 17, 22), G)
top = dais(0, CY0, (5.4, 4.6, 3.8, 3.0), WH, G, .25)
cyl(1.2, 1.4, 0, CY0, top, CH, 32, r2=.8)
sphere(1.5, 0, CY0, top + 3.1, BUST, 32)   # bust of the dreamer inside the chamber
for r in (2.6, 3.0): ring(r, .03, 0, CY0, top + 3, VI)
sphere(3.1, 0, CY0, top + 3, GL, 40); ring(2.0, .04, 0, CY0, top + .2, CY)
pods = (('FILM &\nANIMATION', -42, CY), ('3D CREATION\nSTUDIO', -26, VI), ('WRITING &\nSTORYTELLING', -8, CY),
        ('ART & IMAGE\nSTUDIO', 12, VI), ('FASHION &\nDESIGN', 28, CY), ('PROJECTS\nLIBRARY', 44, VI))
for i, (lab, deg, acc) in enumerate(pods):
    a = math.radians(deg * 1.35); x, y = math.sin(a) * 17, CY0 + math.cos(a) * 17; yaw = facing(x, y - CY0 + 20)
    cyl(3.2, .2, x, y, 0, WH, 40); cyl(3.0, 3.4, x, y, .2, GL, 40); ring(3.05, .05, x, y, 3.6, acc); ring(3.2, .05, x, y, .22, acc)
    cyl(3.3, .3, x, y, 3.6, WH, 40); ring(3.3, .04, x, y, 3.9, G)
    sign(lab, .4, *L(x, y, yaw, 0, 3.4), 3.0, yaw, SW, w=4.2, h=1.5, back=SB)
    box(1.6, .7, .9, x, y, .2, WH, yaw); solid_cyl(x, y, 3.3, 4)
for x, y in ((-24, 6), (24, 6), (-21, 22), (21, 22)): palm(x, y, 4)
column_ring(CY0, 25, 16, 11, CH, G, .3, arc=(-110, 110))
sign('STAAR DREAMS', 1.5, 0, CY0 + 27, 10, 0, GS, w=11, h=2.6, back=SB)
sign('CREATIVE UNIVERSE', .5, 0, CY0 + 26.9, 8.2, 0, SW, w=7, h=.9, back=SB)
cyl(150, .02, 0, CY0 + 70, -.3, mat('night-water', (.02, .05, .12), .6, .1, emit=(.1, .2, .5), strength=.5), 48)
skyline(CY0, dmin=45, dmax=70, n=34, hmax=60)
solid_cyl(0, CY0, 5.5, 4)
finish('dream', spawn=(0, 1), route=((0, 1), (0, 5)), walk_r=26, walk_cy=CY0)
