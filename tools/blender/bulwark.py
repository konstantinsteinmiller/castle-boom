"""
The Bulwark, sculpted (roadmap #3d-bullwark): the drawn one's red guard droid,
squat helmet with a glowing slit and two amber horns, broad pauldrons, a stubby
blaster on its right arm, the power pack on its back that is its weak spot, and
in front of it the hexagonal energy shield that throws Flux's shots back: a
heavy frame clamped at its corners, a honeycomb of energy in it.

Skeleton: src/game/models/figureBones.ts BULWARK_BONES (the Shield Trooper's,
two ankles and the pane more). A piece's name starts with the colour it takes
from the machine's own: main:, deep:, accent:, eye:, metal: or pane:.

Run like the others; builds the scene "Bulwark". Metres at scale 1.
"""
import sys
import importlib
import math
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit
importlib.reload(sculpt_kit)
import master_parts
importlib.reload(master_parts)
import android_parts
importlib.reload(android_parts)
from sculpt_kit import *  # noqa: E402,F403
from master_parts import coat, merge, moved, foot_cut, box  # noqa: E402
from android_parts import along, shell_on, hexagon  # noqa: E402

LIGHT = bool(globals().get('LIGHT'))
SH = (0.02, -0.18, 0.22)      # the shield's middle, off the left elbow
BONES = [('hips', None, (0, 0.72, 0)), ('chest', 'hips', (0, 0.26, 0)), ('head', 'chest', (0, 0.28, 0)),
         ('shoulderL', 'chest', (-0.3, 0.12, 0)), ('elbowL', 'shoulderL', (0, -0.24, 0)), ('pane', 'elbowL', SH),
         ('shoulderR', 'chest', (0.3, 0.12, 0)), ('elbowR', 'shoulderR', (0, -0.24, 0))]
for t, s in (('L', -1), ('R', 1)):
    BONES += [(f'hip{t}', 'hips', (0.13 * s, -0.06, 0)), (f'knee{t}', f'hip{t}', (0, -0.3, 0)), (f'foot{t}', f'knee{t}', (0, -0.25, 0))]
ORDER = [b[0] for b in BONES]
ABS = {}
for name, parent, p in BONES:
    ABS[name] = Vector(p) + (ABS[parent] if parent else Vector())
THICK = 0.016
FINE = 'eye'
EXTRA = {'height': [1.7]}
P, CUT = [], []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.002)
    k.setdefault('sharp', 34)
    k.setdefault('hull', 1.0)
    P.append(Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k))
    CUT.append(name)


# ── Paint ───────────────────────────────────────────────────────────────────

SUN = Vector((-0.5, 0.62, 0.60)).normalized()


def lit(f, hot, k=0.8, at=0.72):
    """A painted shine where the light falls, from the upper left in front."""
    H = rgb(hot)
    return lambda v, n, tag, ao, curv: mix(f(v, n, tag, ao, curv), H, max(0, n.dot(SUN) - at) * k)


def red(y0, y1):
    return lit(coat('#f8432a', '#d0261a', '#78100e', y0, y1, edge='#ff9a78', edge_k=0.7, crease='#2a0508'), '#ff9a70', 0.6)


def dark(y0, y1):
    return lit(coat('#8a2a22', '#5e1713', '#33090b', y0, y1, edge='#c9604a', edge_k=0.7, crease='#170406'), '#c0604a', 0.6)


def steel(y0, y1):
    return lit(coat('#8b96b8', '#525c7c', '#2b3148', y0, y1, edge='#dfe6f6', edge_k=0.8, crease='#12141f'), '#dfe8ff')


def amber(y0, y1):
    return lit(coat('#ffc02c', '#fb920a', '#a84a06', y0, y1, edge='#ffe48a', edge_k=0.6, crease='#4a1c04'), '#ffe07a', 0.6)


def black(v, n, tag, ao, curv):
    return mix(rgb('#1c1216'), rgb('#40303a'), max(0, n.y) * 0.6 + max(0, curv) * 0.4)


EYE = [(0, '#c8620c'), (0.35, '#ffb21e'), (0.7, '#ffe14a'), (1, '#fffbd8')]
PANE = [(0, '#a82410'), (0.3, '#e8481c'), (0.6, '#ff7436'), (0.82, '#ffae5e'), (1, '#fff0c4')]


def eye(v, n, tag, ao, curv):
    return ramp(EYE, tag)


def energy(v, n, tag, ao, curv):
    """Brighter towards its top left, as if light ran over it."""
    return ramp(PANE, tag + 0.10 * max(-1, min(1, (v.y - v.x) / 0.7)))


# ── Shapes ──────────────────────────────────────────────────────────────────

def sides():
    return (('L', -1), ('R', 1))


def seg(a, b):
    return b if LIGHT else a


def turned(prof, m, M, turn=0.0):
    """A lathe (radius, height) stood along M's Y."""
    g = lathe(prof, m, 0)
    q = M @ Matrix.Rotation(turn, 4, 'Y')
    return [q @ v for v in g[0]], g[1]


AHEAD = Matrix.Rotation(math.pi / 2, 4, 'X')      # y → z
BACK = Matrix.Rotation(-math.pi / 2, 4, 'X')      # y → −z
DOWN = Matrix.Rotation(math.pi, 4, 'X')


def at(x, y, z):
    return Matrix.Translation(Vector((x, y, z)))


def hexed(rings):
    """Hexagons, a corner up, through (radius, z)."""
    return loft([[Vector((p.x, p.y, z)) for p in hexagon(r, math.pi / 6)] for r, z in rings])


# ── Hips ────────────────────────────────────────────────────────────────────
PEL = [(-0.135, 0.105, 0.105, 0, 0), (-0.06, 0.190, 0.150, 0, 0), (0.04, 0.200, 0.158, 0, 0), (0.13, 0.170, 0.135, 0, 0)]
add('deep:pelvis', 'hips', along(PEL, seg(10, 8)), dark(-0.14, 0.12), hull=0.8)
if not LIGHT:
    add('metal:belt', 'hips', turned([(0.196, -0.008), (0.222, 0.004), (0.222, 0.050), (0.196, 0.062)], 8, Matrix.Diagonal((1, 1, 0.80, 1))), steel(-0.01, 0.07), outline=False)
    # What hangs down in front, and an amber buckle over it
    add('main:apron', 'hips', shell_on(PEL, -0.52, 0.52, -0.125, 0.02, h=0.030, nu=2, nv=1, edge=lambda u: (-0.05 - 0.075 * (1 - abs(2 * u - 1)), 0.015)), red(-0.13, 0.03), outline=False)
    add('accent:buckle', 'hips', moved(box(0.085, 0.046, 0.030), at(0, 0.028, 0.182)), amber(0, 0.05), outline=False)

# ── Chest ───────────────────────────────────────────────────────────────────
TOR = [(-0.20, 0.175, 0.140, 0, 0), (-0.10, 0.225, 0.185, 0, 0.004), (0.03, 0.292, 0.228, 0, 0.004), (0.14, 0.300, 0.222, 0, 0), (0.225, 0.225, 0.175, 0, 0), (0.262, 0.130, 0.120, 0, 0)]
add('main:barrel', 'chest', along(TOR if not LIGHT else [TOR[i] for i in (0, 2, 3, 5)], seg(12, 8)), red(-0.20, 0.27), hull=0.95)
for t, s in () if LIGHT else sides():
    a, b = 0.05, 0.98
    add(f'main:breast{t}', 'chest', shell_on(TOR, s * a if s > 0 else -b, s * b if s > 0 else -a, 0.035, 0.205, h=0.030, nu=2, nv=1, edge=(lambda u, s=s: (0.030 + 0.050 * (u if s > 0 else 1 - u), 0.205 - 0.02 * (u if s > 0 else 1 - u)))), red(0.0, 0.22), outline=False)
add('deep:belly', 'chest', shell_on(TOR, -0.72, 0.72, -0.165, 0.005, h=0.022, nu=2, nv=1), dark(-0.17, 0.02), outline=False)
if not LIGHT:
    for i, w in enumerate((0.44, 0.30)):
        add(f'accent:stripe{i}', 'chest', shell_on(TOR, -w, w, -0.060 - i * 0.052, -0.034 - i * 0.052, h=0.034, nu=2, nv=1, bev=0.004), amber(-0.12, -0.03), outline=False)
add('metal:collar', 'chest', turned([(0.135, 0.200), (0.178, 0.222), (0.170, 0.262), (0.128, 0.276)], seg(8, 7), at(0, 0, 0)), steel(0.2, 0.28), outline=False)
# The power pack: a steel housing, two cells beside it, the glowing dome
PK = at(0, 0.06, -0.175) @ BACK
add('metal:pack', 'chest', turned([(0.170, 0.0), (0.170, 0.095), (0.150, 0.130), (0.110, 0.138), (0.104, 0.118)], seg(10, 8), PK, math.pi / 10), steel(-0.1, 0.22), hull=0.95)
g = ellipsoid(0.098, 0.066, 0.098, seg(10, 8), seg(6, 4))
add('eye:cell', 'chest', ([PK @ at(0, 0.122, 0) @ v for v in g[0]], g[1], [min(1, 0.22 + 0.85 * max(0, v.y / 0.066)) for v in g[0]]), eye, glow=True, outline=False)
if not LIGHT:
    add('accent:packring', 'chest', turned([(0.110, 0.126), (0.122, 0.150), (0.136, 0.126)], 10, PK), amber(-0.08, 0.2), outline=False)
    for t, s in sides():
        add(f'deep:tank{t}', 'chest', turned([(0.030, -0.115), (0.050, -0.095), (0.050, 0.095), (0.030, 0.115)], 5, at(s * 0.188, 0.055, -0.205)), dark(-0.06, 0.17), outline=False)

# ── Head ────────────────────────────────────────────────────────────────────
HD = [(-0.075, 0.110, 0.115, 0, 0.004), (-0.020, 0.172, 0.176, 0, 0.004), (0.065, 0.200, 0.202, 0, 0), (0.150, 0.190, 0.194, 0, 0), (0.225, 0.140, 0.146, 0, -0.004), (0.272, 0.070, 0.074, 0, -0.006)]
add('main:dome', 'head', along(HD if not LIGHT else [HD[i] for i in (0, 2, 3, 5)], seg(12, 9), 2.2), red(-0.08, 0.28), hull=0.95)
add('black:visor', 'head', shell_on(HD, -1.18, 1.18, 0.045, 0.142, h=0.010, nu=seg(5, 3), nv=1, n=2.2, bev=0.004), black, outline=False)
g = shell_on(HD, -0.80, 0.80, 0.078, 0.112, h=seg(0.018, 0.036), nu=seg(3, 2), nv=1, n=2.2, bev=0.003, sink=0.004)
add('eye:slit', 'head', (*g, [0.98 - 0.45 * abs(v.x) / 0.16 for v in g[0]]), eye, glow=True, outline=False)
# A brow over it, a jaw guard under it
add('main:brow', 'head', shell_on(HD, -1.12, 1.12, 0.128, 0.196, h=0.034, nu=seg(4, 2), nv=1, n=2.2, edge=lambda u: (0.128 + 0.018 * abs(2 * u - 1) - (0.016 if abs(2 * u - 1) < 0.3 else 0), 0.194 - 0.02 * abs(2 * u - 1))), red(0.10, 0.20), outline=not LIGHT)
add('deep:jaw', 'head', shell_on(HD, -1.02, 1.02, -0.060, 0.052, h=0.026, nu=seg(4, 2), nv=1, n=2.2, edge=lambda u: (-0.062 + 0.045 * abs(2 * u - 1), 0.040 + 0.018 * abs(2 * u - 1))), dark(-0.07, 0.06), outline=False)
if not LIGHT:
    for i, x in enumerate((-0.30, 0, 0.30)):
        add(f'black:vent{i}', 'head', moved(box(0.026, 0.050, 0.04), at(math.sin(x) * 0.190, -0.008, math.cos(x) * 0.190 + 0.006) @ Matrix.Rotation(x, 4, 'Y') @ Matrix.Rotation(-0.25, 4, 'X')), black, outline=False)
    # A ridge from the brow over the crown to the nape
    R = []
    for i in range(6):
        a = -0.62 + 1.95 * i / 5
        c, d = Vector((0, 0.095, 0)), Vector((0, math.cos(a), -math.sin(a)))
        r = 0.185 + 0.004 * i
        w = 0.030 - 0.0025 * i
        R.append([c + d * (r - 0.02) + Vector((-w, 0, 0)), c + d * (r + 0.018) + Vector((-w * 0.55, 0, 0)), c + d * (r + 0.018) + Vector((w * 0.55, 0, 0)), c + d * (r - 0.02) + Vector((w, 0, 0))])
    add('deep:crest', 'head', loft(R), dark(0.1, 0.33), outline=False)
for t, s in sides():
    # Horns, swept out, up and a little back
    pts = [(0.150, 0.190, -0.010, 0.050), (0.196, 0.250, -0.018, 0.043), (0.226, 0.318, -0.034, 0.026), (0.226, 0.392, -0.060, 0.003)]
    if LIGHT:
        pts = [pts[0], pts[2], pts[3]]
    R = []
    C = [Vector((s * x, y, z)) for x, y, z, _ in pts]
    for i, q in enumerate(pts):
        d = (C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]).normalized()
        u = Vector((0, 0, 1)).cross(d).normalized()
        w = d.cross(u)
        k = seg(5, 4)
        R.append([C[i] + (u * math.cos(TAU * j / k) + w * math.sin(TAU * j / k)) * q[3] for j in range(k)])
    add(f'accent:horn{t}', 'head', loft(R), amber(0.19, 0.38), sharp=40)
    if not LIGHT:
        add(f'metal:ear{t}', 'head', turned([(0.062, 0.0), (0.062, 0.030), (0.040, 0.044)], 7, at(s * 0.176, 0.085, -0.03) @ Matrix.Rotation(-s * math.pi / 2, 4, 'Z')), steel(0.02, 0.15), outline=False)

# ── Arms ────────────────────────────────────────────────────────────────────
for t, s in sides():
    b = f'shoulder{t}'
    add(f'deep:ball{t}', b, ellipsoid(0.105, 0.105, 0.105, seg(7, 6), 4), dark(-0.1, 0.1), outline=False)
    # A pauldron: a shell over the ball, a rim round its foot, a second plate on it
    M = at(s * 0.040, -0.005, 0) @ Matrix.Rotation(-s * 0.30, 4, 'Z') @ Matrix.Diagonal((1.0, 1.0, 0.98, 1))
    prof = [(0.140, -0.045), (0.172, -0.030), (0.176, 0.020), (0.140, 0.092), (0.075, 0.128)]
    add(f'main:pauldron{t}', b, turned(prof if not LIGHT else [prof[0], prof[2], prof[3]], seg(10, 7), M, 0.31), red(-0.05, 0.14), hull=0.95)
    if not LIGHT:
        add(f'accent:rim{t}', b, turned([(0.168, -0.028), (0.189, -0.008), (0.168, 0.014)], 10, M, 0.31), amber(-0.08, 0.06), outline=False)
        add(f'deep:cap{t}', b, turned([(0.098, 0.090), (0.106, 0.118), (0.066, 0.150)], 6, M), dark(0.08, 0.17), outline=False)
    UP = [(-0.26, 0.052, 0.056, 0, 0), (-0.14, 0.064, 0.068, 0, 0), (-0.02, 0.058, 0.060, 0, 0)]
    add(f'metal:arm{t}', b, along(UP, seg(7, 6)), steel(-0.26, 0))

# The left forearm: a dark sleeve, the strut and the grip the shield hangs on
FL = [(-0.215, 0.052, 0.056, 0, 0), (-0.15, 0.076, 0.078, 0, 0), (-0.03, 0.080, 0.082, 0, 0), (0.045, 0.056, 0.058, 0, 0)]
add('deep:sleeve', 'elbowL', along(FL, seg(8, 6)), dark(-0.22, 0.05), hull=0.95)
add('metal:strut', 'elbowL', moved(box(0.105, 0.170, 0.170), at(0.014, -0.13, 0.110)), steel(-0.24, 0))
if not LIGHT:
    add('metal:grip', 'elbowL', turned([(0.024, -0.075), (0.024, 0.075)], 6, at(0.02, -0.235, 0.060) @ Matrix.Rotation(math.pi / 2, 4, 'Z')), steel(-0.3, -0.2), outline=False)

# ── The shield ──────────────────────────────────────────────────────────────
RO, RI = 0.52, 0.425
F = [(RO - 0.028, -0.042), (RO, -0.026), (RO, 0.030), (RO - 0.024, 0.058), (RI + 0.014, 0.058), (RI, 0.040), (RI, -0.042)]
if LIGHT:
    F = [F[0], F[2], F[4], F[6]]
R = [[Vector((p.x + SH[0], p.y + SH[1], z + SH[2])) for p in hexagon(r, math.pi / 6)] for r, z in F]
V, Q = loft(R, False, False)
n = len(V)
Q += [(n - 6 + j, n - 6 + (j + 1) % 6, (j + 1) % 6, j) for j in range(6)]


def frame(v, n, tag, ao, curv, f=dark(-0.70, 0.34), g=steel(-0.70, 0.34)):
    return f(v, n, tag, ao, curv)


add('deep:frame', 'elbowL', (V, Q), frame, sharp=30, hull=1.0)
for i in range(6):
    a = TAU * i / 6 + math.pi / 6
    # Clamps on its corners, bent round them
    M = at(*SH) @ Matrix.Rotation(a, 4, 'Z')
    x0, x1, w = RI + 0.004, RO + 0.020, 0.100
    k = math.tan(math.pi / 6)
    if not LIGHT:
        o = [(x1, 0), (x1 - w * k, w), (x0 + 0.020 - w * k, w), (x0, 0), (x0 + 0.020 - w * k, -w), (x1 - w * k, -w)]
        g = [[Vector((x, y, z)) for x, y in o] for z in (-0.050, 0.050)] + [[Vector((x + (0.475 - x) * 0.12, y * 0.90, 0.074)) for x, y in o]]
        add(f'metal:clamp{i}', 'elbowL', ([M @ v for v in loft(g)[0]], loft(g)[1]), steel(-0.70, 0.34), sharp=30)
        h = lathe([(0.026, 0.060), (0.018, 0.088)], 4, 0)
        add(f'accent:stud{i}', 'elbowL', ([M @ at(RO - 0.058, 0, 0) @ AHEAD @ v for v in h[0]], h[1]), amber(-0.70, 0.34), outline=False)

# The pane: one sheet behind, and on it a honeycomb, each cell's rim white-hot
g = hexed([(RI + 0.006, -0.020), (RI + 0.006, 0.012)])
add('pane:sheet', 'pane', (*g, [seg(1.0, 0.62) for v in g[0]]), energy, glow=True, outline=False)
c = 0.150         # a cell's corner radius
cells = [(0, 0)] + [(c * math.sqrt(3) * math.cos(TAU * i / 6), c * math.sqrt(3) * math.sin(TAU * i / 6)) for i in range(6)]


def clip(poly, r):
    """Cut to the frame's hexagon (corner radius r, a corner up)."""
    ap = r * math.cos(math.pi / 6)
    for i in range(6):
        d = Vector((math.cos(TAU * i / 6), math.sin(TAU * i / 6)))
        out = []
        for a, b in zip(poly, poly[1:] + poly[:1]):
            da, db = a.dot(d) - ap, b.dot(d) - ap
            if da <= 0:
                out.append(a)
            if da * db < 0:
                out.append(a.lerp(b, da / (da - db)))
        poly = out
    return poly


for side in (1, -1):
    V, Q, T = [], [], []
    for x, y in cells + ([(c * 3 * math.cos(TAU * (i + 0.5) / 6), c * 3 * math.sin(TAU * (i + 0.5) / 6)) for i in range(6)] if side > 0 and not LIGHT else []):
        if side < 0 and LIGHT:
            break
        m = Vector((x, y))
        o = clip([m + Vector((math.cos(TAU * (i + 0.5) / 6), math.sin(TAU * (i + 0.5) / 6))) * (c - 0.012) for i in range(6)], RI - 0.012)
        if len(o) < 3:
            continue
        mid = sum(o, Vector((0, 0))) / len(o)
        b, k = len(V), len(o)
        rows = ((1.0, 0.014, 0.82), (0.80, 0.030, 0.55)) if side > 0 else ((1.0, 0.014, 0.80),)
        for f, z, tag in rows:
            V += [Vector((q.x, q.y, z * side - (0.010 if side < 0 else 0))) for q in (mid + (p - mid) * f for p in o)]
            T += [tag] * k
        V.append(Vector((mid.x, mid.y, 0.024 * side - (0.010 if side < 0 else 0))))
        T.append(0.16)
        for r in range(len(rows) - 1):
            Q += [(b + r * k + j, b + r * k + (j + 1) % k, b + (r + 1) * k + (j + 1) % k, b + (r + 1) * k + j)[::side] for j in range(k)]
        e = b + (len(rows) - 1) * k
        Q += [(e + j, e + (j + 1) % k, b + len(rows) * k)[::side] for j in range(k)]
    if V:
        add('pane:cells' if side > 0 else 'pane:inner', 'pane', (V, Q, T), energy, glow=True, outline=False, sharp=20)
        P[-1].hub = Vector((0, 0, -0.3 * side))
# The boss in its middle: an amber hexagon, a red dome
add('accent:hub', 'pane', hexed([(0.150, 0.020), (0.150, 0.052), (0.128, 0.068)]), amber(-0.15, 0.15), sharp=30, outline=False)
add('main:boss', 'pane', turned([(0.104, 0.050), (0.104, 0.082), (0.074, 0.112), (0.030, 0.124)], seg(8, 6), AHEAD), red(-0.10, 0.10), outline=not LIGHT)

# ── The blaster ─────────────────────────────────────────────────────────────
FR = [(-0.10, 0.082, 0.086, 0, 0), (-0.02, 0.086, 0.090, 0, 0), (0.050, 0.056, 0.060, 0, 0)]
add('main:cuff', 'elbowR', along(FR, seg(8, 6)), red(-0.10, 0.05), hull=0.95)
add('metal:barrel', 'elbowR', turned([(0.070, 0.08), (0.074, 0.212), (0.092, 0.235), (0.092, 0.292), (0.070, 0.304), (0.046, 0.270)] if not LIGHT else [(0.070, 0.08), (0.092, 0.250), (0.070, 0.304), (0.046, 0.270)], seg(9, 7), DOWN), steel(-0.31, -0.05), hull=0.95)
if not LIGHT:
    add('accent:band', 'elbowR', turned([(0.072, 0.148), (0.092, 0.171), (0.072, 0.194)], 8, DOWN), amber(-0.2, -0.14), outline=False)
    # A sight on the back of the hand, two fins beside the barrel
    add('deep:sight', 'elbowR', moved(box(0.044, 0.150, 0.050), at(0, -0.075, -0.098)), dark(-0.15, 0.0))
    for t, s in sides():
        add(f'deep:fin{t}', 'elbowR', moved(box(0.030, 0.105, 0.075), at(s * 0.082, -0.150, 0)), dark(-0.2, -0.09), outline=False)
g = ellipsoid(0.052, 0.022, 0.052, seg(8, 6), seg(4, 3))
add('eye:muzzle', 'elbowR', ([v + Vector((0, -0.284, 0)) for v in g[0]], g[1], [min(1, 0.35 + 0.7 * max(0, -v.y / 0.022)) for v in g[0]]), eye, glow=True, outline=False)

# ── Legs ────────────────────────────────────────────────────────────────────
for t, s in sides():
    TH = [(-0.265, 0.070, 0.074, 0, 0), (-0.16, 0.092, 0.100, s * 0.004, 0.006), (-0.04, 0.094, 0.104, s * 0.004, 0), (0.035, 0.066, 0.074, 0, 0)]
    add(f'main:thigh{t}', f'hip{t}', along(TH, seg(8, 6)), red(-0.27, 0.04), hull=0.95)
    SN = [(-0.245, 0.062, 0.066, 0, 0), (-0.13, 0.074, 0.080, 0, -0.004), (-0.02, 0.066, 0.070, 0, 0), (0.030, 0.058, 0.060, 0, 0)]
    add(f'metal:shin{t}', f'knee{t}', along(SN if not LIGHT else [SN[0], SN[1], SN[3]], seg(7, 6)), steel(-0.25, 0.03))
    # A knee guard and a greave under it
    add(f'accent:knee{t}', f'knee{t}', moved(loft([[Vector((x * k, y * k, z)) for x, y in ((0.0, 0.072), (0.060, 0.038), (0.060, -0.032), (0.0, -0.066), (-0.060, -0.032), (-0.060, 0.038))] for z, k in ((0.040, 1.0), (0.088, 1.0), (0.106, 0.66))]), at(0, 0.002, 0)), amber(-0.07, 0.08), sharp=30)
    if not LIGHT:
        add(f'main:greave{t}', f'knee{t}', shell_on(SN, -1.0, 1.0, -0.225, -0.060, h=0.026, nu=2, nv=1, edge=lambda u: (-0.225, -0.060 - 0.03 * abs(2 * u - 1))), red(-0.23, -0.05), outline=False)
    # A boot with a steel toe
    B = [(-0.125, 0.070, 0.010, -0.110), (-0.095, 0.092, 0.040, -0.110), (0.030, 0.100, 0.030, -0.110), (0.130, 0.100, -0.022, -0.110), (0.185, 0.078, -0.052, -0.110)]
    add(f'deep:boot{t}', f'foot{t}', loft([foot_cut(z, rx, top, bot, segs=seg(8, 7)) for z, rx, top, bot in (B if not LIGHT else [B[0], B[1], B[3], B[4]])]), dark(-0.11, 0.05), hull=0.95)
    if not LIGHT:
        C = [(0.090, 0.106, 0.004, -0.106), (0.150, 0.104, -0.020, -0.106), (0.205, 0.076, -0.050, -0.106)]
        add(f'metal:toe{t}', f'foot{t}', loft([foot_cut(z, rx, top, bot, segs=8) for z, rx, top, bot in C]), steel(-0.11, 0.01), hull=0.95)

finish(P, BONES, 'Bulwark', lambda b: 'leg' + b[-1] if b[:3] in ('hip', 'kne', 'foo') and b != 'hips' else 'arm' + b[-1] if b[:3] in ('elb', 'sho') else 'pane' if b == 'pane' else 'body')
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'

# ── What is ever seen of it ─────────────────────────────────────────────────


def posed(**r):
    """Each bone turned by its (x, y, z), three.js order; a sole stays level."""
    M = {}
    for name, parent, p in BONES:
        q = trs(p, r.get(name, (0, 0, 0)))
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ q
        if name[:4] == 'foot':
            M[name] = Matrix.Translation(M[name].translation)
    return {n: M[n] @ Matrix.Translation(-ABS[n]) for n in M}


UPR = dict(shoulderL=(-1.1, 0.2, 0.2), elbowL=(1.0, 0, 0))
LOWER = dict(shoulderL=(0.05, -1.45, -0.12), elbowL=(-0.2, 0, 0))
REST = dict(shoulderR=(-0.25, -0.1, 0.08), elbowR=(-0.55, 0, 0))
AIM = dict(shoulderR=(-1.55, 0, 0.03), elbowR=(-0.15, 0, 0))
STEP = dict(hipL=(-0.6, 0, 0), kneeL=(0.15, 0, 0), hipR=(0.6, 0, 0), kneeR=(0.9, 0, 0))
PETS = dict(hipR=(-0.6, 0, 0), kneeR=(0.15, 0, 0), hipL=(0.6, 0, 0), kneeL=(0.9, 0, 0))
SEEN = [posed(**UPR, **REST), posed(**LOWER, **AIM, head=(-0.3, 0.7, 0)), posed(**UPR, **AIM, **STEP, head=(0.25, -0.7, 0)), posed(shoulderL=(-0.2, 0.1, -0.7), elbowL=(0.6, 0, 0), shoulderR=(0.4, 0, 0.6), elbowR=(-0.9, 0, 0), chest=(-0.4, 0.3, 0), head=(-0.5, 0, 0.2), **PETS), posed(shoulderL=(-1.8, -0.1, 0.45), elbowL=(1.55, 0, 0), chest=(-0.1, 0.45, 0), **REST)]
UNDER, LOW = -12.0, 0.15
