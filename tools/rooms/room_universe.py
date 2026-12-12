"""B284 room: STARVERSE. Floating islands around a glowing river and a portal ring. python room_universe.py <staarverse.png> <out.glb>"""
from rooms_lib import *
ROCK = mat('island-rock', (.12, .1, .18), .2, .6); G = mat('gold-trim', (1, .72, .32), 1, .22, emit=(1, .66, .25), strength=1.2)
GRASS = mat('purple-grass', (.25, .12, .4), 0, .6, emit=(.3, .12, .5), strength=.5); CH = mat('chrome', (.85, .87, .9), 1, .12)
CY = mat('holo-cyan', (.3, .8, 1), 0, .3, emit=(.25, .75, 1), strength=4); PU = mat('neon-purple', (.6, .2, 1), 0, .3, emit=(.55, .2, 1), strength=6)
SW = mat('sign-white', (1, 1, 1), 0, .4, emit=(1, .97, .92), strength=4); SB = mat('sign-back', (.03, .035, .08), .6, .25)
RIV = mat('river', (.1, .5, 1), 0, .2, emit=(.1, .6, 1), strength=3); CRY = mat('crystal', (.8, .6, 1), .1, .05, emit=(.7, .4, 1), strength=2)
CY0 = 12
def island(x, y, r, h=1.0, name=None, tower=False):
    cyl(r, h, x, y, -h, GRASS, 40); cyl(r, h * 3, x, y, -h * 4, ROCK, 24, r2=.15 * r); ring(r, .08, x, y, 0, G)
    if name: sign(name, .5, *L(x, y, facing(x, y - CY0 + 20), 0, r * .55), 3.6, facing(x, y - CY0 + 20), SW, back=SB)
    if tower:
        cyl(r * .35, 5, x, y, 0, CRY, 6, r2=.1); sphere(.6, x, y, 5.2, CY, 12); solid_cyl(x, y, r * .35, 5)
island(0, CY0, 9, 1.2)          # the central hub
for k in range(14): box(.12, 9, .05, math.sin(k / 14 * math.tau) * 4.5, CY0 + math.cos(k / 14 * math.tau) * 4.5, 0, RIV if k % 2 else CY, -k / 14 * math.tau)
ring(6, .35, 0, CY0 + 2, 5, PU); ring(6.8, .12, 0, CY0 + 2, 5, CY)   # the destination portal
for deg, d, r, nm in ((-70, 21, 5, "MILO'S\nADVENTURES"), (-35, 26, 4.5, 'ACTION &\nADVENTURE'), (35, 26, 4.5, 'GAME\nCREATOR LAB'), (70, 21, 5, 'RACING\nUNIVERSE'),
                      (-15, 32, 5, 'MULTIPLAYER\nARENA'), (20, 33, 5, 'GAMES\nLIBRARY')):
    a = math.radians(deg); x, y = math.sin(a) * d, CY0 + math.cos(a) * d - 4
    island(x, y, r, 1.0, nm, True)
    L_ = math.hypot(x, y - CY0) - r - 9
    box(2.6, L_, .1, x * (9 + L_ / 2) / math.hypot(x, y - CY0), CY0 + (y - CY0) * (9 + L_ / 2) / math.hypot(x, y - CY0), -.1, RIV, -math.atan2(x, y - CY0) + math.pi)
cyl(200, .02, 0, CY0 + 50, -30, mat('void', (.02, .01, .08), 0, .8, emit=(.1, .03, .25), strength=.4), 48)
sign('STARVERSE', 1.8, 0, CY0 + 41, 12, 0, G, w=12, h=3, back=SB)
sign('PORTAL 08 · ONE UNIVERSE', .5, 0, CY0 + 40.9, 9.6, 0, SW, w=9, h=.9, back=SB)
finish('universe', spawn=(0, 0), route=((0, 0), (0, 4)), walk_r=45, walk_cy=CY0)
