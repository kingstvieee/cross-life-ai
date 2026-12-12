"""B284 room: STAAR Work, the bright Toronto executive hub, as a walk-in 3D hall.
python room_work.py <locked/work.png> <out.glb>"""
from rooms_lib import *

FLOOR = mat('marble', (0.42, 0.45, 0.52), 0.35, 0.1)
GOLDS = mat('gold-trim', (1.0, 0.72, 0.32), 1.0, 0.22, emit=(1.0, 0.66, 0.25), strength=1.2)
GOLDM = mat('gold', (0.95, 0.7, 0.35), 1.0, 0.2)
CHR = mat('chrome', (0.85, 0.87, 0.9), 1.0, 0.12)
WH = mat('white-lacquer', (0.9, 0.91, 0.93), 0.3, 0.2)
BLUE = mat('holo-blue', (0.2, 0.55, 1), 0, 0.3, emit=(0.2, 0.55, 1.0), strength=4)
CY = mat('holo-cyan', (0.3, 0.8, 1), 0, 0.3, emit=(0.25, 0.75, 1.0), strength=3.2)
GL = mat('glass', (0.55, 0.65, 0.85), 0.0, 0.05, alpha=0.25)
SW = mat('sign-white', (1, 1, 1), 0, 0.4, emit=(1, 0.97, 0.92), strength=4)
SB = mat('sign-back', (0.03, 0.05, 0.1), 0.6, 0.25)
GSIGN = mat('gold-sign', (1, 0.78, 0.4), 1.0, 0.2, emit=(1.0, 0.72, 0.35), strength=1.4)
SKY = mat('sky-day', (0.55, 0.75, 1.0), 0, 0.5, emit=(0.55, 0.75, 1.0), strength=2.0)
SCR_MAP = crop('map', (220, 280, 350, 420))
SCR_BRAIN = crop('brain', (1070, 210, 1200, 370))
CY0 = 12  # hall centre

# floor, gold rings, radial seams
floor(26, FLOOR, CY0)
rings(CY0, (7, 11, 16, 21), GOLDS)
for i in range(32):
    a = i / 32 * math.tau
    box(0.06, 18, 0.012, math.sin(a) * 15, CY0 + math.cos(a) * 15, 0, CHR, -a)

# central podium: stepped dais, glass globe on a plinth, gold star overhead
top = dais(0, CY0, (5.2, 4.4, 3.5), WH, GOLDS, 0.2)
cyl(1.4, 0.9, 0, CY0, top, CHR, 48, r2=1.0)
sphere(2.1, 0, CY0, top + 3.0, BLUE, 40)
for r in (2.35, 2.7):
    ring(r, 0.03, 0, CY0, top + 3.0, CY)
sphere(2.3, 0, CY0, top + 3.0, GL, 40)
for k in range(4):  # meridians so the globe reads as a globe
    a = k * math.pi / 4
    bpy.ops.mesh.primitive_torus_add(major_radius=2.12, minor_radius=0.018, major_segments=48, minor_segments=5, location=(0, CY0, top + 3.0), rotation=(math.pi / 2, 0, a))
    assign(bpy.context.object, CY)
cyl(0.05, 4.5, 0, CY0, top + 5.2, GOLDM, 6)
star = mat('star-gold', (1, 0.8, 0.4), 1.0, 0.2, emit=(1.0, 0.75, 0.3), strength=2.5)
for k in range(5):
    a = k / 5 * math.tau + math.pi / 2
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.35, radius2=0.0, depth=1.5, location=(math.cos(a) * 0.75, CY0 - 0.2, top + 9.2 + math.sin(a) * 0.75), rotation=(0, math.pi / 2 + a - math.pi / 2, 0))
    assign(bpy.context.object, star)

# four floating info cards behind the podium, like the picture's My Employment / Businesses / Career / Teams
for i, label in enumerate(('MY\nEMPLOYMENT', 'MY\nBUSINESSES', 'MY\nCAREER', 'MY\nTEAMS')):
    a = math.radians(-33 + i * 22)
    x, y = math.sin(a) * 9.5, CY0 + math.cos(a) * 9.5
    yaw = facing(x, y - CY0 + 4)
    sign(label, 0.62, x, y, 3.6, yaw, SW, w=3.6, h=2.3, back=SB)
    box(3.7, 0.1, 0.08, *L(x, y, yaw, 0, 0), 2.4, GOLDS, yaw)
    cyl(0.1, 2.4, x, y, 0, CHR, 8)
    solid_cyl(x, y, 0.3, 3)

# six tool kiosks on the front arc: Schedule, Projects, Calendar, Financial, Documents, AI Workforce
for i, label in enumerate(('SCHEDULE', 'PROJECTS', 'CALENDAR', 'FINANCIAL', 'DOCUMENTS', 'AI WORKFORCE')):
    a = math.radians(-50 + i * 20)
    x, y = math.sin(a) * 14.5, CY0 - math.cos(a) * 14.5 + 2
    yaw = facing(x, y - CY0 + 18) + math.pi
    yaw = math.atan2(-(0 - x), (0 - y)) if False else facing(x, y)
    box(1.8, 0.9, 0.95, x, y, 0, WH, yaw); box(0.1, 0.1, 0.5, *L(x, y, yaw, 0, 0.3), 0.95, CHR, yaw)
    box(1.82, 0.92, 0.05, x, y, 0.95, GOLDS, yaw)
    sign(label, 0.3, *L(x, y, yaw, 0, 0.5), 1.45, yaw, SW, w=2.2, h=0.6, back=SB)
    solid_box(x, y, 1.8, 0.9, 1.0, yaw)

# glass curtain wall and columns, with Toronto beyond it
WALL_R = 24
for k in range(19):
    a = math.radians(-100 + k * 200 / 18)
    x, y = math.sin(a) * WALL_R, CY0 + math.cos(a) * WALL_R
    cyl(0.28, 12, x, y, 0, CHR, 12)
    solid_cyl(x, y, 0.3, 12)
    if k < 18:
        a2 = math.radians(-100 + (k + .5) * 200 / 18)
        px_, py_ = math.sin(a2) * WALL_R, CY0 + math.cos(a2) * WALL_R
        plane(3.9, 11.6, px_, py_, 6.0, GL, facing(px_, py_ - CY0 + 100))
ring(WALL_R, 0.15, 0, CY0, 12, GOLDS)
bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=WALL_R + 0.4, depth=12, location=(0, CY0, 6)); assign(bpy.context.object, GL)
# ceiling ring and gold star frame
ring(14, 0.25, 0, CY0, 11.4, GOLDS); ring(9, 0.2, 0, CY0, 11.0, CY)

# screens: world map (left), AI brain hologram (right)
mx_, my_ = -15.5, CY0 + 11; myaw_ = facing(mx_, my_ - CY0 + 12)
box(4.4, 0.18, 3.0, mx_, my_, 3.0, SB, myaw_); plane(4.1, 2.7, *L(mx_, my_, myaw_, 0, 0.12), 4.5, SCR_MAP, myaw_)
bx_, by_ = 15.5, CY0 + 11; byaw_ = facing(bx_, by_ - CY0 + 12)
box(3.4, 0.18, 3.8, bx_, by_, 2.7, SB, byaw_); plane(3.1, 3.5, *L(bx_, by_, byaw_, 0, 0.12), 4.6, SCR_BRAIN, byaw_)

# headline sign on the back wall
sign('STAAR WORK', 1.5, 0, CY0 + 23.5, 9.2, 0, GSIGN, w=11, h=2.6, back=SB)
sign('EXECUTIVE OPERATIONS HUB', 0.45, 0, CY0 + 23.4, 7.5, 0, SW, w=8, h=0.8, back=SB)

# Toronto outside, daytime
cyl(120, 0.02, 0, CY0 + 60, -0.3, mat('lake', (0.15, 0.35, 0.6), 0.6, 0.1, emit=(0.15, 0.4, 0.7), strength=0.6), 48)
skyline(CY0, dmin=40, dmax=62, n=34, hmax=55)
solid_cyl(0, CY0, 5.3, 4)
for x, y in ((-11, 3), (11, 3), (-20, 17), (20, 17)): plinth_planter(x, y); solid_cyl(x, y, 0.7, 3)
finish('work', spawn=(0.0, 1.0), route=((0.0, 1.0), (0.0, 5.0)), walk_r=23.5, walk_cy=CY0)
