"""B284 room: STAAR Hub residence, a glass-walled penthouse over Toronto. python room_residence.py <home.png> <out.glb>"""
from rooms_lib import *
FL = mat('black-floor', (.015, .015, .02), .7, .05); G = mat('gold-trim', (1, .72, .32), 1, .22, emit=(1, .66, .25), strength=1.2)
CH = mat('chrome', (.85, .87, .9), 1, .12); WH = mat('white-leather', (.85, .85, .88), 0, .5); DK = mat('dark-metal', (.05, .05, .06), .8, .3)
CY = mat('holo-cyan', (.3, .8, 1), 0, .3, emit=(.25, .75, 1), strength=3.2); GL = mat('glass', (.5, .6, .8), 0, .05, alpha=.2)
SW = mat('sign-white', (1, 1, 1), 0, .4, emit=(1, .97, .92), strength=4); SB = mat('sign-back', (.03, .035, .05), .6, .25)
WARM = mat('warm-interior', (1, .82, .6), 0, .5, emit=(1, .78, .52), strength=3)
CY0 = 12
box(40, 34, .1, 0, CY0 + 2, -.1, FL); rings(CY0, (5, 8), CY)
top = dais(0, CY0 + 2, (5.2, 4.4), DK, CY, .18)   # control platform
for r in (.5, .9, 1.3): ring(r, .03, 0, CY0 + 2, top + .5 + r * 1.2, CY)
cyl(.07, 3, 0, CY0 + 2, top, CY, 6)
for x, y, yaw in ((-8, CY0 - 3, .4), (-4, CY0 - 7, 0), (9, CY0 + 1, -math.pi / 2)): sofa(x, y, yaw, WH, 4, G)
box(3, 1.6, .4, -6, CY0 - 1, 0, DK); box(3, 1.6, .05, -6, CY0 - 1, .4, G); solid_box(-6, CY0 - 1, 3, 1.6, .5)
box(7, .3, 3.6, 16, CY0 + 6, .8, DK); box(6.6, .06, 3.2, 15.8, CY0 + 6, 2.6, WARM); solid_box(16, CY0 + 6, 7, .5, 4.4)   # wall TV
# glass curtain wall facing the city
for k in range(9):
    x = -18 + k * 4.5; box(.2, .2, 9, x, CY0 + 19, 0, CH); solid_box(x, CY0 + 19, .3, .3, 9)
    if k < 8: plane(4.3, 8.6, x + 2.25, CY0 + 19, 4.5, GL, 0)
box(40, .3, .4, 0, CY0 + 19, 8.8, G); box(40, .3, .4, 0, CY0 + 19, 0, G)
box(.3, 34, 9, -20, CY0 + 2, 0, DK); box(.3, 34, 9, 20, CY0 + 2, 0, DK)
solid_box(-20, CY0 + 2, .6, 34, 9); solid_box(20, CY0 + 2, .6, 34, 9)
for k, lab in enumerate(('EXPLORE\nROOMS', 'CONTROL\nDEVICES', 'SECURITY\nCENTRE', 'DAILY\nSCENES', 'MORE')):
    x = -8 + k * 4; sign(lab, .26, x, CY0 - 13.5, 1.1, math.pi, SW, w=3, h=1.1, back=SB)
sign('STAAR HUB · LIVE · CONTROL · BELONG', .55, 0, CY0 + 18.5, 7.6, math.pi, SW, w=13, h=1.1, back=SB) if False else sign('STAAR HUB', 1.0, 0, CY0 - 14.7, 6.5, 0, G, w=7, h=1.7, back=SB)
palm(-17, CY0 + 15, 3.4); palm(17, CY0 + 15, 3.4)
cyl(200, .02, 0, CY0 + 90, -.3, mat('night-water', (.02, .05, .12), .6, .1, emit=(.1, .2, .5), strength=.5), 48)
skyline(CY0 + 22, dmin=30, dmax=60, n=40, hmax=70, arc=80)
finish('residence', spawn=(0, CY0 - 8), route=((0, CY0 - 8), (0, CY0 - 2)), walk_r=19, walk_cy=CY0 + 2)
