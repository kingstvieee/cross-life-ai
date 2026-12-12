"""B284 room: STAAR Village (events). Scotiabank Arena plaza with a GTA highway map dais. python room_village.py <events.png> <out.glb>"""
from rooms_lib import *
FL = mat('plaza-floor', (.06, .055, .09), .4, .12); G = mat('gold-trim', (1, .72, .32), 1, .22, emit=(1, .66, .25), strength=1.2)
CH = mat('chrome', (.85, .87, .9), 1, .12); PU = mat('neon-purple', (.6, .2, 1), 0, .3, emit=(.55, .2, 1), strength=6)
MG = mat('neon-magenta', (1, .3, .7), 0, .3, emit=(1, .25, .7), strength=5); CY = mat('holo-cyan', (.3, .8, 1), 0, .3, emit=(.25, .75, 1), strength=3.2)
SW = mat('sign-white', (1, 1, 1), 0, .4, emit=(1, .97, .92), strength=4); SB = mat('sign-back', (.03, .035, .05), .6, .25)
RD = mat('arena-red', (.8, .04, .08), 0, .3, emit=(1, .1, .15), strength=3); GRN = mat('hwy-green', (.04, .4, .18), 0, .4, emit=(.1, .6, .25), strength=1.2)
ARENA = mat('arena-skin', (.08, .08, .12), .6, .25); DK = mat('dark-metal', (.05, .05, .06), .8, .3)
CY0 = 12
floor(34, FL, CY0); rings(CY0, (7, 11, 16), G)
# map dais with the five GTA hubs
top = dais(0, CY0, (7.2, 6.4), DK, PU, .25)
for name, dx, dy in (('TORONTO', 0, 0), ('BRAMPTON', -4.2, 2.2), ('SCARBOROUGH', 4.2, 2.2), ('MISSISSAUGA', -4.6, -2.0), ('YORKDALE', 4.6, -2.0)):
    cyl(.5, .8 if name == 'TORONTO' else .4, dx, CY0 + dy, top, CY, 16); ring(.7, .03, dx, CY0 + dy, top + .1, MG)
    if name == 'TORONTO': cyl(.12, 3, dx, CY0 + dy, top, CH, 6, r2=.05)
for k in range(10):   # glowing highway ribbons across the dais
    a = k / 10 * math.tau; box(.15, 6.6, .06, math.sin(a) * 3, CY0 + math.cos(a) * 3, top, MG if k % 2 else CY, -a)
# Scotiabank Arena, a real building
ax, ay = 0, CY0 + 28
box(30, 18, 12, ax, ay, 0, ARENA); box(30.4, 18.4, .6, ax, ay, 12, G); solid_box(ax, ay, 30, 18, 12.6)
box(18, .4, 3.2, ax, ay - 9.3, 7, SB); text('Scotiabank Arena', 1.3, ax, ay - 9.55, 8.6, RD, 0, .08)
for k in range(8): box(2.4, .1, 5.5, ax - 10.5 + k * 3, ay - 9.25, .5, mat('arena-glow', (.5, .2, 1), 0, .3, emit=(.5, .2, 1), strength=3))
for k in range(3): ring(16 + k * 2, .15, ax, ay, 12.8 + k * .4, PU) if False else None
# highway sign gantries
for x, lab in ((-14, '401 BRAMPTON\n403 MISSISSAUGA'), (14, 'DVP NORTH\nSCARBOROUGH')):
    cyl(.2, 6.5, x - 2.3, CY0 + 10, 0, CH, 10); cyl(.2, 6.5, x + 2.3, CY0 + 10, 0, CH, 10)
    sign(lab, .5, x, CY0 + 10, 6, 0, SW, w=5.2, h=2, back=GRN); solid_cyl(x - 2.3, CY0 + 10, .3, 6.5); solid_cyl(x + 2.3, CY0 + 10, .3, 6.5)
for x, y in ((-24, 6), (24, 6), (-26, 22), (26, 22)): palm(x, y, 4)
cn_tower(-30, CY0 + 70, 1.0)
sign('STAAR VILLAGE', 1.5, 0, CY0 - 1, 12 if False else 7.5, 0, PU, w=10, h=2.4, back=SB) if False else None
sign('STAAR VILLAGE', 1.4, 0, CY0 + 18.8, 12.5, 0, PU, w=10, h=2.4, back=SB)
sign('THE PEOPLE · THE CITY · THE CULTURE', .42, 0, CY0 + 18.7, 10.8, 0, SW, w=12, h=.8, back=SB)
skyline(CY0, dmin=55, dmax=85, n=30, hmax=60)
finish('village', spawn=(0, -3), route=((0, -3), (0, 3)), walk_r=32, walk_cy=CY0)
