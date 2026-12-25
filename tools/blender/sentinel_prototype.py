"""
The Sentinel Prototype, sculpted (roadmap #3d-sentinel-prototype) after the
promotion picture: a riveted gunmetal tank, worn and rusty, two violet bands
down its sloped front; a boxy turret whose one red eye glares out of a ringed
barrel under a notched brow; behind it a four-tube mortar pod on a yoke; tread
guards with a pair of violet lamps each; and three drones, each a steel ball
with a cyan eye behind a hexagonal shield (its glass is added in the game,
src/game/models/shieldGlass.ts).

Of its own, next to the drawn one's skeleton: a brow that frowns, five wheels a
side that turn, and treads whose links run (three sections a side, each moved by
less than a link and back: src/game/models/figureBones.ts SENTINEL_BONES). The
pod rests with its mouths forward over the turret and swings upright to fire.

Run like the others; builds the scene "Sentinel". Metres at scale 1.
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
from master_parts import coat, merge, moved, tube  # noqa: E402
from android_parts import flat, hex_ring  # noqa: E402

LIGHT = bool(globals().get('LIGHT'))
# The treads: a link's length, the round ends' radius, the two axles
PITCH, ROUND, AXLE, TX = 0.157, 0.30, 0.7065, 0.82
WHEELS = [(-AXLE, 0.36), (-0.34, 0.23), (0.0, 0.23), (0.34, 0.23), (AXLE, 0.36)]
RING_R, RING_Y = 1.75, 1.35
POD = (0, 2.14, -0.74)
BONES = [('root', None, (0, 0, 0)), ('hull', 'root', (0, 0.95, 0)), ('turret', 'hull', (0, 0.62, 0.02)), ('eye', 'turret', (0, 0.05, 0.48)),
         ('brow', 'turret', (0, 0.27, 0.40)), ('mortar', 'hull', (0, POD[1] - 0.95, POD[2])), ('ring', 'root', (0, RING_Y, 0))]
for sd, t in ((-1, 'L'), (1, 'R')):
    BONES += [(f'tread{t}', 'root', (sd * TX, 0.36, 0)), (f'beltF{t}', f'tread{t}', (0, 0, AXLE)), (f'beltB{t}', f'tread{t}', (0, 0, 0)), (f'beltR{t}', f'tread{t}', (0, 0, -AXLE))]
    BONES += [(f'wheel{t}{i}', f'tread{t}', (0, y - 0.36, z)) for i, (z, y) in enumerate(WHEELS)]
TURN = {f'drone{k}': TAU * k / 3 for k in range(3)}
BONES += [(f'drone{k}', 'ring', (math.sin(a) * RING_R, 0, math.cos(a) * RING_R)) for k, a in enumerate(TURN.values())]
ORDER = [b[0] for b in BONES]
ABS = {}
for name, parent, p in BONES:
    ABS[name] = Vector(p) + (ABS[parent] if parent else Vector())
THICK = 0.022
FINE = 'eye|brow|lens'
EXTRA = {'height': [2.5], 'scale': [1.1], 'light': [1.12, 1.20, 1.36]}
P, CUT = [], []


def add(name, bone, geo, paint, local=False, **k):
    """`geo` stands where it is on the whole machine (`local`: off its bone already)."""
    k.setdefault('thin', 0.003)
    k.setdefault('sharp', 32)
    k.setdefault('hull', 1.0)
    V = geo[0] if local else [Vector(v) - ABS[bone] for v in geo[0]]
    if bone in TURN:
        R = Matrix.Rotation(TURN[bone], 4, 'Y')
        V = [R @ Vector(v) for v in V]
    P.append(Piece(name, bone, V, geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k))
    CUT.append(name)


# ── Paint ───────────────────────────────────────────────────────────────────

def nz(v, s, q=0.0):
    return 0.5 + 0.25 * (math.sin(v.x * s + q) * math.cos(v.y * s * 1.3 + q * 2) + math.sin(v.z * s * 0.9 - q) * math.cos(v.x * s * 0.7 + v.y * s))


def gun(y0, y1, tone=0.5, rust=1.0, hi='#a3aabc', base='#686e80', lo='#343845'):
    """Worn gunmetal: every plate its own tone, pale rims, rust where the wet stands, a painted shine."""
    A = coat(hi, base, lo, y0, y1, edge='#dde2ee', edge_k=0.95, crease='#12131a')
    R1, R2, D, W = rgb('#a85a2c'), rgb('#6b3a26'), rgb('#2f3340'), rgb('#d3daea')
    sun = Vector((-0.5, 0.62, 0.60)).normalized()

    def f(v, n, tag, ao, curv):
        c = mix(A(v, n, tag, ao, curv), D, (1 - tone) * 0.62)
        k = max(0, nz(v, 7.5, 1.7 + tone * 9) - 0.54) * 4.2 * (1 - 0.6 * max(0, curv)) * rust
        c = mix(c, mix(R1, R2, nz(v, 21, tone * 5)), min(0.75, k))
        return mix(c, W, max(0, n.dot(sun) - 0.70) * 1.1 * (0.5 + 0.9 * nz(v, 5, 3.1)))
    return f


def dark(y0, y1):
    return coat('#4b4e5c', '#2a2c36', '#14151b', y0, y1, edge='#7d8294', edge_k=0.6, crease='#050507')


VIO = [(0, '#6a28c8'), (0.45, '#a45cff'), (0.8, '#d3a4ff'), (1, '#f6e6ff')]
CYAN = [(0, '#1287c4'), (0.4, '#35c8f2'), (0.75, '#9df2ff'), (1, '#ffffff')]


def vio(v, n, tag, ao, curv):
    return ramp(VIO, 0.62 if tag is None else tag)


def cyan(v, n, tag, ao, curv):
    return ramp(CYAN, 0.5 if tag is None else tag)


# ── Shapes ──────────────────────────────────────────────────────────────────

def frame(o, u, n):
    """Local (x, up `u`, out `n`) at `o`."""
    n, u = Vector(n).normalized(), Vector(u).normalized()
    x = u.cross(n).normalized()
    u = n.cross(x)
    return Matrix(((x.x, u.x, n.x, o[0]), (x.y, u.y, n.y, o[1]), (x.z, u.z, n.z, o[2]), (0, 0, 0, 1)))


def octo(y, x, z0, z1, c):
    return [Vector(p) for p in ((x, y, z0 + c), (x, y, z1 - c), (x - c, y, z1), (-x + c, y, z1), (-x, y, z1 - c), (-x, y, z0 + c), (-x + c, y, z0), (x - c, y, z0))]


def slab(pts, x0, x1, bev=0.014):
    """A convex outline (z, y) drawn out along x, its rims struck off."""
    A = [Vector(p) for p in pts]
    if area2(A) < 0:
        A.reverse()
    I = inset(A, bev)
    return loft([[Vector((x, p.y, p.x)) for p in q] for x, q in ((x0, I), (x0 + bev, A), (x1 - bev, A), (x1, I))])


def bent(line, x0, x1, th, bev=0.012):
    """A plate bent along a line of (z, y), `th` thick, from x0 to x1."""
    L = [Vector(p) for p in line]
    R = []
    for i, p in enumerate(L):
        t = (L[min(i + 1, len(L) - 1)] - L[max(i - 1, 0)]).normalized()
        n = Vector((-t.y, t.x)) * (1 if t.x > 0 else -1)
        a, b = p - n * th / 2, p + n * th / 2
        c = b - n * bev
        R.append([Vector((x, q.y, q.x)) for x, q in ((x0, a), (x0, c), (x0 + bev, b), (x1 - bev, b), (x1, c), (x1, a))])
    return loft(R)


def face(outline, M, h=0.016, depth=0.02, bev=0.010, grid=0, dome=0.0):
    pts = [Vector(p) for p in outline]
    if area2(pts) < 0:
        pts.reverse()
    return moved(plate(pts, lambda x, y: 0.0, h=h, depth=depth, bevel=bev, grid=grid, dome=dome), M)


def chop(w, h, c, x=0.0, y=0.0):
    """A rectangle with its corners struck off."""
    a, b = w / 2, h / 2
    return [(x + p, y + q) for p, q in ((-a + c, -b), (a - c, -b), (a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c))]


def bolts(name, bone, spots, r=0.02, paint=None, sides=6, **k):
    G = []
    for p, n in spots:
        q = Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
        V = [Vector((math.sin(TAU * i / sides) * s, h, math.cos(TAU * i / sides) * s)) for s, h in ((r, -r * 0.3), (r * 0.72, r * 0.55)) for i in range(sides)] + [Vector((0, r * 0.72, 0))]
        F = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)] + [(2 * sides, sides + i, sides + (i + 1) % sides) for i in range(sides)]
        G.append(moved((V, F), Matrix.Translation(Vector(p)) @ q))
    add(name, bone, merge(G), paint or flat('#9ba2b4'), outline=False, **k)


def on(M, spots, h):
    """Bolt places on a plate: its own (x, y), `h` proud."""
    n = (M.to_3x3() @ Vector((0, 0, 1)))
    return [(M @ Vector((x, y, h)), n) for x, y in spots]


def across(geo, x):
    """What was turned round y, laid with its axle along x."""
    return [Vector((v.y + x, -v.x, v.z)) for v in geo[0]], geo[1]


def ahead(geo):
    """What was turned round y, looking along +z."""
    return [Vector((v.x, -v.z, v.y)) for v in geo[0]], geo[1]


SEG = 10 if LIGHT else 20

# ── The treads ──────────────────────────────────────────────────────────────
SHOE = [(-0.069, -0.020), (0.069, -0.020), (0.069, 0.014), (0.024, 0.048), (-0.024, 0.048), (-0.069, 0.014)]
if LIGHT:
    SHOE = [(-0.069, -0.018), (0.069, -0.018), (0.069, 0.018), (0.0, 0.048), (-0.069, 0.018)]
SHOEP = gun(0.0, 0.7, 0.3, 0.8, hi='#7d8192', base='#4b4e5c', lo='#2a2c36')


def link(x, o, t, n):
    """A link standing at `o` (z, y): `t` the way it runs, `n` out of the belt."""
    pts = [(o[0] + t[0] * a + n[0] * b, o[1] + t[1] * a + n[1] * b) for a, b in SHOE]
    w = 0.22
    return [loft([[Vector((q, p[1], p[0])) for p in pts] for q in (x - w, x + w)])]


for sd, t in ((-1, 'L'), (1, 'R')):
    x = sd * TX
    arc = [(TAU / 2) * (j + 0.5) / 6 for j in range(6)]
    add(f'linksF{t}', f'beltF{t}', merge([g for a in arc for g in link(x, (AXLE + ROUND * math.sin(a), 0.36 + ROUND * math.cos(a)), (math.cos(a), -math.sin(a)), (math.sin(a), math.cos(a)))]), SHOEP, hull=0.6 if LIGHT else 1.0)
    add(f'linksR{t}', f'beltR{t}', merge([g for a in arc for g in link(x, (-AXLE - ROUND * math.sin(a), 0.36 - ROUND * math.cos(a)), (-math.cos(a), math.sin(a)), (-math.sin(a), -math.cos(a)))]), SHOEP, hull=0.6 if LIGHT else 1.0)
    add(f'linksB{t}', f'beltB{t}', merge([g for i in range(9) for g in link(x, (-AXLE + (i + 0.5) * PITCH, 0.36 - ROUND), (1, 0), (0, -1))]), SHOEP, hull=0.6 if LIGHT else 1.0)
    # What the wheels hang on, dark behind them
    add(f'frame{t}', f'tread{t}', slab([(-0.74, 0.28), (-0.62, 0.17), (0.62, 0.17), (0.74, 0.28), (0.74, 0.62), (-0.74, 0.62)], x - 0.17, x + 0.13), dark(0.1, 0.7), outline=False)
    for i, (z, y) in enumerate(WHEELS):
        end = i in (0, 4)
        r = 0.235 if end else 0.150
        prof = [(r, 0.150), (r, 0.225), (r * 0.80, 0.228), (r * 0.70, 0.196), (r * 0.42, 0.196), (r * 0.34, 0.238)]
        if LIGHT:
            prof = [prof[0], prof[1], prof[3], prof[5]]
        g = lathe(prof, 8 if LIGHT else 13 if end else 12, 0)
        g = across(g, x) if sd > 0 else across(([Vector((v.x, -v.y, v.z)) for v in g[0]], g[1]), x)
        G = [([v + Vector((0, y, z)) for v in g[0]], g[1])]
        if end and not LIGHT:
            # Its teeth
            for k in range(9):
                a = TAU * k / 9
                M = Matrix.Translation(Vector((x + sd * 0.198, y, z))) @ Matrix.Rotation(a, 4, 'X') @ Matrix.Translation(Vector((0, r + 0.014, 0)))
                G.append(moved(loft([[Vector((-0.022, -0.02, -0.036)), Vector((0.022, -0.02, -0.036)), Vector((0.022, -0.02, 0.036)), Vector((-0.022, -0.02, 0.036))], [Vector((-0.016, 0.026, -0.014)), Vector((0.016, 0.026, -0.014)), Vector((0.016, 0.026, 0.014)), Vector((-0.016, 0.026, 0.014))]]), M))
        add(f'wheel{t}{i}', f'wheel{t}{i}', merge(G), gun(y - r, y + r, 0.35 + 0.1 * (i % 2), 0.7), sharp=30, hull=0.5, outline=end or not LIGHT)
        m, q = (6, 0.60) if end else (5, 0.58)
        if not LIGHT:
            bolts(f'nut{t}{i}', f'wheel{t}{i}', [(Vector((x + sd * 0.196, y + math.cos(TAU * k / m) * r * q, z + math.sin(TAU * k / m) * r * q)), (sd, 0, 0)) for k in range(m)], 0.020 if end else 0.015, sides=5)
    # The guard over it: bent down at both ends
    x0, x1 = (0.592, 1.078) if sd > 0 else (-1.078, -0.592)
    add(f'guard{t}', f'tread{t}', bent([(-1.12, 0.50), (-1.045, 0.625), (-0.80, 0.752), (0.70, 0.752), (0.985, 0.655), (1.118, 0.530)], x0, x1, 0.044), gun(0.45, 0.80, 0.6))
    # Its side armour: three plates, notched over the wheels
    xo = sd * 1.078
    M = frame((xo, 0, 0), (0, 1, 0), (sd, 0, 0))       # local x: −sd·z
    fl = -sd
    for i, pts in enumerate(([(-1.055, 0.600), (-0.790, 0.735), (-0.375, 0.735), (-0.375, 0.440), (-0.470, 0.390), (-0.800, 0.390), (-1.020, 0.470)],
                             [(-0.345, 0.735), (0.345, 0.735), (0.345, 0.440), (0.250, 0.385), (-0.250, 0.385), (-0.345, 0.440)],
                             [(0.375, 0.735), (0.700, 0.735), (0.955, 0.645), (1.045, 0.550), (0.940, 0.430), (0.800, 0.390), (0.470, 0.390), (0.375, 0.440)])):
        add(f'skirt{t}{i}', f'tread{t}', face([(z * fl, y) for z, y in pts], M, h=0.034, depth=0.030, bev=0.014, grid=0 if LIGHT else 0.19), gun(0.36, 0.76, (0.75, 0.40, 0.95)[i], 1.2), sharp=36)
        spots = ((-0.72, 0.665), (-0.44, 0.665), (-0.44, 0.47), (-0.86, 0.47)), ((-0.27, 0.67), (0.27, 0.67), (0.27, 0.46), (-0.27, 0.46)), ((0.44, 0.665), (0.70, 0.665), (0.90, 0.55), (0.44, 0.47))
        bolts(f'skirtbolt{t}{i}', f'tread{t}', on(M, [(z * fl, y) for z, y in spots[i]], 0.034), 0.017)
    # A second, smaller plate on the middle one: a hatch
    add(f'hatch{t}', f'tread{t}', face(chop(0.34, 0.145, 0.035, 0, 0.565), M, h=0.052, depth=0, bev=0.010), gun(0.48, 0.66, 0.2), sharp=36, outline=not LIGHT)
    # In front, a box on the guard with a pair of lamps in it
    zf = [(0.500, 0.765), (0.985, 0.672), (1.020, 0.715), (0.955, 0.835), (0.860, 0.880), (0.560, 0.880), (0.500, 0.845)]
    add(f'lampbox{t}', f'tread{t}', slab(zf, x - 0.200, x + 0.200, 0.018), gun(0.66, 0.90, 0.8), sharp=36)
    n = Vector((0, 0.48, 0.88)).normalized()
    M = frame((x, 0.776, 0.990), (0, 0.88, -0.48), n)
    add(f'lampwell{t}', f'tread{t}', face(chop(0.300, 0.088, 0.024), M, h=0.010, depth=0.01, bev=0.006), flat('#17131f'), outline=False)
    V, F, T = [], [], []
    for q in (-0.070, 0.070):
        g = ellipsoid(0.042, 0.034, 0.024, 6 if LIGHT else 11, 4 if LIGHT else 6)
        b = len(V)
        V += [M @ (v + Vector((q, 0, 0.016))) for v in g[0]]
        F += [tuple(b + i for i in f) for f in g[1]]
        T += [min(1, 0.25 + 0.85 * max(0, v.z / 0.024)) for v in g[0]]
    add(f'lamps{t}', f'tread{t}', (V, F, T), vio, glow=True, outline=False)
    bolts(f'boxbolt{t}', f'tread{t}', [(Vector((x + sd * 0.200, y, z)), (sd, 0, 0)) for z, y in ((0.575, 0.825), (0.86, 0.825), (0.90, 0.735))] + [(Vector((x + q, 0.880, z)), (0, 1, 0)) for q in (-0.15, 0.15) for z in (0.60, 0.82)], 0.016)

# ── The hull ────────────────────────────────────────────────────────────────
add('tub', 'hull', slab([(-0.96, 0.62), (-0.86, 0.40), (0.76, 0.36), (0.95, 0.50), (1.00, 0.66), (0.74, 1.00), (-0.90, 1.00)], -0.565, 0.565, 0.02), gun(0.35, 1.0, 0.35), sharp=34)
# The ram across its nose: notched, two hooks on it
noseM = frame((0, 0.545, 0.985), (0, 1, 0), (0, 0, 1))
half = [(0.0, -0.105), (0.080, -0.105), (0.105, -0.060), (0.185, -0.060), (0.210, -0.105), (0.400, -0.105), (0.520, -0.050), (0.545, 0.030), (0.520, 0.095), (0.0, 0.095)]
add('ram', 'hull', face(half + [(-a, b) for a, b in half[::-1] if a > 0], noseM, h=0.075, depth=0.06, bev=0.018), gun(0.43, 0.65, 0.6), sharp=34)
for sd in (-1, 1):
    add(f'hook{sd}', 'hull', slab([(1.04, 0.500), (1.125, 0.485), (1.140, 0.560), (1.105, 0.665), (1.04, 0.690)], sd * 0.300 - 0.050, sd * 0.300 + 0.050, 0.014), gun(0.48, 0.70, 0.85), sharp=36)
bolts('rambolt', 'hull', on(noseM, [(sd * q, 0.045) for sd in (-1, 1) for q in (0.08, 0.17, 0.42)], 0.075), 0.019)
# The casemate over the treads, its front sloped
Y0, Y1, Z0, Z1 = 0.985, 1.335, 0.735, 0.455
add('case', 'hull', loft([octo(0.925, 0.600, -0.86, 0.66, 0.05), octo(Y0, 0.735, -0.90, Z0, 0.07), octo(1.03, 0.735, -0.90, 0.700, 0.07), octo(Y1, 0.625, -0.78, Z1, 0.07), octo(1.355, 0.600, -0.76, 0.43, 0.07)]), gun(0.92, 1.36, 0.5), sharp=30)
n = Vector((0, 0.245, 0.305)).normalized()
up = Vector((0, 0.305, -0.245)).normalized()
G = frame((0, 1.183, 0.578), up, n)
# (its slope is 0.39 m long)
add('glacis', 'hull', face([(-0.330, -0.175), (-0.290, -0.205), (0.290, -0.205), (0.330, -0.175), (0.335, 0.120), (0.285, 0.175), (-0.285, 0.175), (-0.335, 0.120)], G, h=0.030, depth=0.02, bev=0.014, grid=0 if LIGHT else 0.16), gun(1.0, 1.34, 0.95), sharp=36)
bolts('glacisbolt', 'hull', on(G, [(sd * a, b) for sd in (-1, 1) for a, b in ((0.285, -0.150), (0.290, 0.105), (0.120, 0.140), (0.290, -0.020))], 0.030), 0.018)
add('grille', 'hull', face(chop(0.300, 0.082, 0.022, 0, -0.150), G, h=0.034, depth=0, bev=0.006), flat('#17181f'), outline=False)
bars = [moved(master_parts.box(0.018, 0.070, 0.016), G @ trs((-0.115 + 0.0383 * i, -0.150, 0.040), (0, 0, -0.35))) for i in range(7)]
add('grillebars', 'hull', merge(bars), gun(1.0, 1.15, 0.9, 0), outline=False)
# …and down on its nose: a second plate between the ends of the bands
N = frame((0, 0.830, 0.870), (0, 0.34, -0.26), (0, 0.26, 0.34))
add('nose', 'hull', face([(-0.330, -0.120), (-0.270, -0.175), (0.270, -0.175), (0.330, -0.120), (0.330, 0.090), (-0.330, 0.090)], N, h=0.026, depth=0.02, bev=0.014, grid=0 if LIGHT else 0.15), gun(0.66, 0.95, 0.75), sharp=36)
bolts('nosebolt', 'hull', on(N, [(sd * a, b) for sd in (-1, 1) for a, b in ((0.280, -0.105), (0.285, 0.045), (0.110, -0.145), (0.520, -0.120), (0.520, 0.030))], 0.026 * 0.6), 0.018, sides=5)
for sd in (-1, 1):
    V, F = face([(sd * 0.392, -0.170), (sd * 0.443, -0.170), (sd * 0.443, 0.095), (sd * 0.392, 0.095)], N, h=0.020, depth=0, bev=0.010)
    I = N.inverted()
    add(f'noseband{sd}', 'hull', (V, F, [1.0 - 2.2 * abs(abs((I @ v).x) - 0.4175) / 0.05 * 0.5 for v in V]), vio, glow=True, outline=False)
# The violet bands down its front, each in a steel channel, and on over its top
for sd in (-1, 1):
    ch = [(sd * 0.360, -0.205), (sd * 0.475, -0.205), (sd * 0.475, 0.185), (sd * 0.360, 0.185)]
    add(f'channel{sd}', 'hull', face(ch, G, h=0.018, depth=0.02, bev=0.008), dark(1.0, 1.35), outline=False)
    band = [(sd * 0.392, -0.190), (sd * 0.443, -0.190), (sd * 0.443, 0.172), (sd * 0.392, 0.172)]
    V, F = face(band, G, h=0.031, depth=0, bev=0.010)
    I = G.inverted()
    add(f'band{sd}', 'hull', (V, F, [1.0 - 2.2 * abs(abs((I @ v).x) - 0.4175) / 0.05 * 0.5 for v in V]), vio, glow=True, outline=False)
    # Its side: a plate with a violet louvre, and one behind it with a handle
    s0 = Vector((0.735, 1.03, 0)).lerp(Vector((0.625, 1.335, 0)), 0.5)
    sn = Vector((sd * 0.305, 0.110, 0)).normalized()
    M = frame((sd * s0.x, s0.y, 0), (-sd * 0.110, 0.305, 0), sn)
    fl = -sd
    add(f'sideA{sd}', 'hull', face(chop(0.480, 0.250, 0.045, fl * 0.250, 0), M, h=0.028, depth=0.02, bev=0.012), gun(1.03, 1.33, 0.8), sharp=36)
    add(f'sideB{sd}', 'hull', face(chop(0.560, 0.250, 0.045, fl * -0.350, 0), M, h=0.024, depth=0.02, bev=0.012), gun(1.03, 1.33, 0.35), sharp=36)
    add(f'louvre{sd}', 'hull', face(chop(0.330, 0.150, 0.026, fl * 0.250, 0), M, h=0.033, depth=0, bev=0.006), flat('#160f22'), outline=False)
    V, F, T = [], [], []
    for i in range(5):
        g = moved(master_parts.box(0.030, 0.112, 0.014), M @ trs((fl * 0.250 - 0.112 + 0.056 * i, 0, 0.036), (0, 0, 0.18 * fl)))
        b = len(V)
        V += g[0]
        F += [tuple(b + q for q in f) for f in g[1]]
        T += [0.40 + 0.10 * (i % 2)] * len(g[0])
    add(f'slats{sd}', 'hull', (V, F, T), vio, glow=True, outline=False)
    bolts(f'sidebolt{sd}', 'hull', on(M, [(fl * z, y) for z, y in ((0.045, 0.085), (0.045, -0.085), (0.455, 0.085), (0.455, -0.085), (-0.115, 0.085), (-0.115, -0.085), (-0.585, 0.085), (-0.585, -0.085))], 0.026), 0.016)
    if not LIGHT:
        h0 = [M @ Vector((fl * z, y, q)) for z, y, q in ((-0.23, 0.02, 0.02), (-0.23, 0.02, 0.058), (-0.25, 0.02, 0.068), (-0.45, 0.02, 0.068), (-0.47, 0.02, 0.058), (-0.47, 0.02, 0.02))]
        add(f'handle{sd}', 'hull', tube(h0, 0.012, 6), gun(1.0, 1.3, 0.9, 0), outline=False)
    # Exhausts, up its back
    pipe = lathe([(0.052, 0), (0.052, 0.27), (0.070, 0.275), (0.070, 0.345), (0.050, 0.350), (0.044, 0.30)], 8 if LIGHT else 12, 0, cap=True)
    M = Matrix.Translation(Vector((sd * 0.500, 1.22, -0.875))) @ Matrix.Rotation(-0.35, 4, 'X')
    add(f'pipe{sd}', 'hull', moved(pipe, M), gun(1.2, 1.55, 0.3, 1.6), hull=0.7, outline=not LIGHT)
# Its back: a grille
B = frame((0, 0.80, -0.955), (0, 1, 0.12), (0, -0.05, -1))
add('back', 'hull', face(chop(0.90, 0.26, 0.05), B, h=0.030, depth=0.05, bev=0.014), gun(0.6, 1.0, 0.7), sharp=36)
add('backslats', 'hull', merge([moved(master_parts.box(0.66, 0.026, 0.02), B @ trs((0, -0.078 + 0.039 * i, 0.034), (0.5, 0, 0))) for i in range(5)]), dark(0.6, 1.0), outline=False)
# The ring the turret turns on
add('race', 'hull', lathe([(0.0, 1.335), (0.465, 1.335), (0.475, 1.352), (0.475, 1.378), (0.455, 1.392), (0.0, 1.392)], SEG, 0), dark(1.32, 1.40), sharp=34, outline=False)

# ── The yoke behind it, hazard stripes on its feet ──────────────────────────
for sd in (-1, 1):
    x = sd * 0.405
    lo, hi = sorted((x - 0.035, x + 0.035))
    add(f'arm{sd}', 'hull', slab([(-0.99, 1.30), (-0.60, 1.30), (-0.595, 1.44), (-0.655, 2.10), (-0.690, 2.215), (-0.790, 2.215), (-0.825, 2.10), (-0.955, 1.55)], lo, hi, 0.014), gun(1.3, 2.2, 0.55), sharp=36)
    add(f'pivot{sd}', 'hull', ([v + Vector((0, POD[1], POD[2])) for v in across(lathe([(0.0, 0), (0.075, 0), (0.088, 0.014), (0.088, 0.052), (0.066, 0.066), (0.0, 0.066)], 8 if LIGHT else 14, 0), 0)[0]] if sd > 0 else [Vector((-v.x, v.y, v.z)) + Vector((0, POD[1], POD[2])) for v in across(lathe([(0.0, 0), (0.075, 0), (0.088, 0.014), (0.088, 0.052), (0.066, 0.066), (0.0, 0.066)], 8 if LIGHT else 14, 0), 0)[0]], lathe([(0.0, 0), (0.075, 0), (0.088, 0.014), (0.088, 0.052), (0.066, 0.066), (0.0, 0.066)], 8 if LIGHT else 14, 0)[1]), gun(2.0, 2.2, 0.9, 0.4), outline=not LIGHT)
    P[-1].verts = [v + Vector((sd * 0.436, 0, 0)) for v in P[-1].verts]
    M = frame((sd * 0.440, 1.415, -0.79), (0, 1, 0), (sd, 0, 0))
    hz = lambda M: lambda v, n, tag, ao, curv: rgb('#e0a02a') if math.sin(((M.inverted() @ (v + ABS['hull'])).x + (M.inverted() @ (v + ABS['hull'])).y) * 62) > 0 else rgb('#1f1d1e')  # noqa: E731
    stripes, H = [], 0.11
    for i in range(4):
        a = -0.150 + 0.080 * i
        stripes.append(face([(a, -H / 2), (a + 0.040, -H / 2), (a + 0.040 + 0.05, H / 2), (a + 0.05, H / 2)], M, h=0.010, depth=0, bev=0.003))
    add(f'hazard{sd}', 'hull', face(chop(0.36, 0.125, 0.012), M, h=0.004, depth=0.004, bev=0.002), flat('#1d1b1c'), outline=False)
    add(f'stripes{sd}', 'hull', merge(stripes), flat('#d99a2c'), outline=False)

# ── The pod: four tubes, violet light in their mouths ───────────────────────
def pod(geo):
    return geo


mouths = [(sx * 0.152, sz * 0.122) for sx in (-1, 1) for sz in (-1, 1)]
body = [(x, z) for x, z in chop(0.640, 0.520, 0.075)]
R = [[Vector((x * k, y, z * k)) for x, z in body[::-1]] for y, k in ((-0.300, 0.86), (-0.270, 0.94), (0.215, 0.94), (0.235, 1.0), (0.290, 1.0), (0.305, 0.965))]
add('pod', 'mortar', loft(R), gun(-0.3, 0.3, 0.6), local=True, sharp=32)
add('podface', 'mortar', loft([[Vector((x * 0.90, y, z * 0.90)) for x, z in body[::-1]] for y in (0.300, 0.312)]), dark(0.2, 0.33), local=True, outline=False)
G, L = [], ([], [], [])
for x, z in mouths:
    m = 7 if LIGHT else 12
    g = lathe([(0.106, 0.304), (0.108, 0.352), (0.098, 0.362), (0.080, 0.360), (0.072, 0.312)] if not LIGHT else [(0.106, 0.304), (0.106, 0.360), (0.078, 0.358), (0.072, 0.312)], m, 0, cap=False)
    k = len(g[0]) - m
    g = (g[0], g[1] + [(k + j, k + (j + 1) % m, (j + 1) % m, j) for j in range(m)])
    G.append(([v + Vector((x, 0, z)) for v in g[0]], g[1]))
    e = ellipsoid(0.069, 0.026, 0.069, m, 4 if LIGHT else 6)
    b = len(L[0])
    L[0].extend(v + Vector((x, 0.324, z)) for v in e[0])
    L[1].extend(tuple(b + i for i in f) for f in e[1])
    L[2].extend(max(0.05, min(1, 1.05 - 0.9 * math.hypot(v.x, v.z) / 0.069)) for v in e[0])
add('mouths', 'mortar', merge(G), gun(0.29, 0.37, 0.95, 0.4), local=True, sharp=34, hull=0.5, outline=not LIGHT)
add('mouthglow', 'mortar', L, vio, local=True, glow=True, outline=False)
for sd in (-1, 1):
    M = frame((sd * 0.3008, -0.02, 0), (0, 1, 0), (sd, 0, 0))
    add(f'podside{sd}', 'mortar', face(chop(0.330, 0.360, 0.05), M, h=0.020, depth=0.02, bev=0.010), gun(-0.25, 0.2, 0.3), local=True, sharp=36, outline=False)
    V, F, T = [], [], []
    for i in range(3):
        g = face([(-0.120, 0.030 + 0.052 * i), (0.110, 0.030 + 0.052 * i), (0.120, 0.052 + 0.052 * i), (-0.110, 0.052 + 0.052 * i)], M, h=0.027, depth=0, bev=0.005)
        b = len(V)
        V += g[0]
        F += [tuple(b + q for q in f) for f in g[1]]
        T += [0.55] * len(g[0])
    add(f'podslits{sd}', 'mortar', (V, F, T), vio, local=True, glow=True, outline=False)
bolts('podbolt', 'mortar', [(Vector((x, 0.262, sz * 0.260)), (0, 0, sz)) for sz in (-1, 1) for x in (-0.2, 0, 0.2)] + [(Vector((x, -0.18, sz * 0.2444)), (0, 0, sz)) for sz in (-1, 1) for x in (-0.19, 0.19)], 0.017, local=True)
for sz in (-1, 1):
    M = frame((0, -0.02, sz * 0.2444), (0, 1, 0), (0, 0, sz))
    add(f'podlid{sz}', 'mortar', face(chop(0.44, 0.24, 0.05), M, h=0.018, depth=0.02, bev=0.010), gun(-0.2, 0.2, 0.85), local=True, sharp=36, outline=False)

# ── The turret ──────────────────────────────────────────────────────────────
add('head', 'turret', loft([octo(1.395, 0.40, -0.40, 0.30, 0.07), octo(1.455, 0.485, -0.45, 0.385, 0.09), octo(1.72, 0.475, -0.44, 0.385, 0.09), octo(1.865, 0.375, -0.36, 0.26, 0.09), octo(1.880, 0.355, -0.34, 0.24, 0.09)]), gun(1.38, 1.90, 0.55), sharp=30)
# The barrel its eye sits in
EY = 1.62
def round_eye(prof, m, cap=False):  # noqa: E302
    g = lathe(prof, m, 0, cap=False)
    k = len(g[0]) - m
    F = g[1] + [(k + j, k + (j + 1) % m, (j + 1) % m, j) for j in range(m)]
    V = ahead((g[0], F))[0]
    return [v + Vector((0, EY, 0)) for v in V], F


m = 12 if LIGHT else 22
add('barrel', 'turret', round_eye([(0.292, 0.36), (0.300, 0.475), (0.280, 0.498), (0.250, 0.500), (0.230, 0.440)], m), gun(1.32, 1.92, 0.7), sharp=34)
add('iris', 'turret', round_eye([(0.176, 0.44), (0.236, 0.462), (0.236, 0.535), (0.222, 0.552), (0.196, 0.552), (0.180, 0.520)][::1 if not LIGHT else 2] + ([(0.180, 0.520)] if LIGHT else []), m), dark(1.38, 1.86), sharp=34, outline=False)
if not LIGHT:
    ribs = [moved(master_parts.box(0.030, 0.030, 0.040), Matrix.Translation(Vector((0, EY, 0.520))) @ Matrix.Rotation(TAU * (i + 0.5) / 12, 4, 'Z') @ Matrix.Translation(Vector((0, 0.238, 0)))) for i in range(12)]
    add('irisribs', 'turret', merge(ribs), gun(1.38, 1.86, 0.8, 0), outline=False)
g = ellipsoid(0.182, 0.062, 0.182, 12 if LIGHT else 22, 6 if LIGHT else 10)
lens = ahead(g)[0]
T = [max(0.0, 1 - math.hypot(v.x, v.y) / 0.182) for v in lens]


def redeye(v, n, tag, ao, curv):
    """White-hot in the middle, then red, a dark ring near its rim."""
    c = ramp([(0, '#7a0a14'), (0.10, '#e0182c'), (0.24, '#ff3a44'), (0.30, '#b30f22'), (0.36, '#ff4650'), (0.62, '#ff9aa0'), (0.80, '#ffffff'), (1, '#ffffff')], tag)
    return c


add('lens', 'eye', (lens, g[1], T), redeye, local=True, glow=True, outline=False)
# The brow: two plates that meet in a notch over the eye, frowning
BM = frame((0, 0, 0.40), (0, 1, 0), (0, 0, 1))
half = [(0.0, 1.795), (0.095, 1.842), (0.200, 1.828), (0.330, 1.740), (0.440, 1.655), (0.520, 1.650), (0.545, 1.720), (0.500, 1.850), (0.360, 1.950), (0.120, 1.985), (0.040, 1.925), (0.0, 1.920)]
V, F = face(half + [(-a, b) for a, b in half[::-1] if a > 0], BM, h=0.215, depth=0.09, bev=0.022, grid=0 if LIGHT else 0.13)
# (its front falls back toward the sides)
V = [Vector((v.x, v.y, v.z - 0.16 * (abs(v.x) / 0.545) ** 1.6 * max(0, (v.z - 0.31) / 0.305))) for v in V]
add('brow', 'brow', (V, F), gun(1.64, 1.99, 0.9), sharp=30)
bolts('browbolt', 'brow', [(Vector((sd * x, y, 0.615 - 0.16 * (x / 0.545) ** 1.6 - 0.001)), (sd * 0.25, 0.1, 1)) for sd in (-1, 1) for x, y in ((0.16, 1.905), (0.33, 1.850), (0.47, 1.745))], 0.019)
# The jaw under it, and its cheeks
half = [(0.0, 1.300), (0.180, 1.305), (0.330, 1.370), (0.420, 1.470), (0.405, 1.560), (0.330, 1.560), (0.290, 1.455), (0.170, 1.350), (0.0, 1.325)]
half = [(a, b + 0.095) for a, b in half]
JM = frame((0, 0, 0.36), (0, 1, 0), (0, 0, 1))
add('jaw', 'turret', face([(0.0, 1.400), (0.20, 1.400), (0.40, 1.440), (0.455, 1.520), (0.435, 1.620), (0.322, 1.620), (0.296, 1.500), (0.180, 1.384), (0.0, 1.352), (-0.180, 1.384), (-0.296, 1.500), (-0.322, 1.620), (-0.435, 1.620), (-0.455, 1.520), (-0.40, 1.440), (-0.20, 1.400)][:0] or [(-0.440, 1.450), (-0.360, 1.408), (0.360, 1.408), (0.440, 1.450), (0.445, 1.640), (-0.445, 1.640)], JM, h=0.050, depth=0.02, bev=0.014), gun(1.40, 1.66, 0.35), sharp=36)
bolts('jawbolt', 'turret', on(JM, [(sd * a, b) for sd in (-1, 1) for a, b in ((0.385, 1.475), (0.385, 1.595))], 0.050), 0.018)
for sd in (-1, 1):
    M = frame((sd * 0.480, 1.590, -0.02), (0, 1, 0), (sd, 0.02, 0))
    fl = -sd
    add(f'cheek{sd}', 'turret', face(chop(0.560, 0.260, 0.05, fl * 0.02, 0), M, h=0.030, depth=0.02, bev=0.014), gun(1.45, 1.73, 0.8), sharp=36)
    add(f'vent{sd}', 'turret', face(chop(0.270, 0.170, 0.030, fl * -0.03, 0), M, h=0.048, depth=0, bev=0.010), gun(1.48, 1.70, 0.3), sharp=36, outline=False)
    add(f'ventslots{sd}', 'turret', merge([face([(q - 0.030, -0.052), (q - 0.004, -0.052), (q + 0.030, 0.052), (q + 0.004, 0.052)], M, h=0.052, depth=0, bev=0.002) for q in (fl * -0.03 - 0.065, fl * -0.03, fl * -0.03 + 0.065)]), flat('#101117'), outline=False)
    bolts(f'cheekbolt{sd}', 'turret', on(M, [(fl * z, y) for z, y in ((0.255, 0.085), (0.255, -0.085), (-0.215, 0.085), (-0.215, -0.085))], 0.030), 0.018)
# On its roof: a hatch, the beacon, the aerial
add('roof', 'turret', moved(face(chop(0.46, 0.34, 0.06), Matrix.Identity(4), h=0.026, depth=0.02, bev=0.012), frame((0, 1.880, -0.07), (0, 0, -1), (0, 1, 0))), gun(1.87, 1.92, 0.85), sharp=36, outline=not LIGHT)
add('beaconfoot', 'turret', moved(lathe([(0.0, 0), (0.085, 0), (0.085, 0.030), (0.070, 0.042), (0.0, 0.042)], 8 if LIGHT else 14, 0), Matrix.Translation(Vector((0, 1.900, -0.08)))), dark(1.89, 1.95), outline=False)
g = ellipsoid(0.060, 0.050, 0.060, 8 if LIGHT else 12, 5 if LIGHT else 8)
add('beacon', 'turret', ([v + Vector((0, 1.944, -0.08)) for v in g[0]], g[1], [min(1, 0.3 + 0.7 * max(0, v.y / 0.05)) for v in g[0]]), vio, glow=True, outline=False)
add('aerial', 'turret', loft([[Vector((-0.290 + math.sin(TAU * i / 5) * r, y, -0.16 + math.cos(TAU * i / 5) * r)) for i in range(5)] for r, y in ((0.034, 1.855), (0.030, 1.930), (0.011, 1.940), (0.008, 2.270), (0.017, 2.275), (0.017, 2.305), (0.004, 2.315))]), dark(1.85, 2.3), outline=False)

# ── The ring and the drones ─────────────────────────────────────────────────
m = 27 if LIGHT else 54
V = [Vector((math.sin(TAU * i / m) * (RING_R + 0.016 * math.cos(TAU * j / 3)), 0.016 * math.sin(TAU * j / 3), math.cos(TAU * i / m) * (RING_R + 0.016 * math.cos(TAU * j / 3)))) for i in range(m) for j in range(3)]
add('orbit', 'ring', (V, [(i * 3 + j, i * 3 + (j + 1) % 3, ((i + 1) % m) * 3 + (j + 1) % 3, ((i + 1) % m) * 3 + j) for i in range(m) for j in range(3)], [0.35 + 0.35 * (math.sin(TAU * i / m * 9) > 0) for i in range(m) for j in range(3)]), cyan, local=True, glow=True, outline=False)
for k in range(3):
    d = f'drone{k}'
    BALL = gun(-0.2, 0.2, 0.75, 0.35, hi='#b4bccd', base='#767c8e', lo='#3c404e')
    g = ellipsoid(0.200, 0.200, 0.200, 10 if LIGHT else 15, 6 if LIGHT else 9)
    add(f'ball{k}', d, g, BALL, local=True, hull=0.55)
    # Two bands round it, an eye that looks out through its shield
    if not LIGHT:
        band = [moved(lathe([(0.196, -0.016), (0.210, -0.013), (0.210, 0.013), (0.196, 0.016)], 20, 0, cap=False), trs(r=r)) for r in ((0, 0, 0.5),)]
        add(f'seam{k}', d, merge(band), dark(-0.2, 0.2), local=True, outline=False)
    add(f'socket{k}', d, ahead(lathe([(0.0, 0.130), (0.128, 0.130), (0.132, 0.190), (0.112, 0.208), (0.090, 0.200), (0.0, 0.196)], 8 if LIGHT else 14, 0)), dark(-0.15, 0.15), local=True, outline=False)
    e = ahead(ellipsoid(0.088, 0.038, 0.088, 10 if LIGHT else 16, 5 if LIGHT else 8))
    add(f'iris{k}', d, ([v + Vector((0, 0, 0.200)) for v in e[0]], e[1], [max(0.1, 1.05 - math.hypot(v.x, v.y) / 0.088) for v in e[0]]), cyan, local=True, glow=True, outline=False)
    # The light that flies out of it to both sides
    for sd in (-1, 1):
        add(f'cap{k}{sd}', d, across(lathe([(0.0, 0.150), (0.080, 0.165), (0.074, 0.225), (0.040, 0.245), (0.0, 0.245)], 8 if LIGHT else 12, 0), 0) if sd > 0 else (lambda q: ([Vector((-v.x, v.y, v.z)) for v in q[0]], q[1]))(across(lathe([(0.0, 0.150), (0.080, 0.165), (0.074, 0.225), (0.040, 0.245), (0.0, 0.245)], 8 if LIGHT else 12, 0), 0)), BALL, local=True, outline=False)
    ray = loft([[Vector((x, math.sin(TAU * i / 4) * r, math.cos(TAU * i / 4) * r)) for i in range(4)] for x, r in ((-0.52, 0.003), (-0.24, 0.017), (0.24, 0.017), (0.52, 0.003))])
    add(f'ray{k}', d, (ray[0], ray[1], [max(0.15, 1 - abs(v.x) / 0.55) for v in ray[0]]), cyan, local=True, glow=True, outline=False)
    # The shield's frame in front of it, a smaller one behind it
    for nm, r, z in (('front', 0.500, 0.350), ('rear', 0.330, -0.270)):
        g = hex_ring(r - 0.036, r, z, z + 0.036, 0.008)
        add(f'{nm}{k}', d, (g[0], g[1], [0.85 if abs(v.z - z - 0.036) < 0.005 else 0.42 for v in g[0]]), cyan, local=True, glow=True, outline=False)
    if not LIGHT:
        # Sparks of light at its corners
        G = [moved(master_parts.box(0.046, 0.046, 0.050), Matrix.Translation(Vector((math.cos(TAU * i / 6) * 0.482, math.sin(TAU * i / 6) * 0.482, 0.368))) @ Matrix.Rotation(TAU * i / 6 + TAU / 8, 4, 'Z')) for i in range(6)]
        g = merge(G)
        add(f'knots{k}', d, (g[0], g[1], [0.95] * len(g[0])), cyan, local=True, glow=True, outline=False)

finish(P, BONES, 'Sentinel', lambda b: b if b[:5] == 'drone' or b in ('mortar', 'ring') else 'turret' if b in ('turret', 'eye', 'brow') else 'hull' if b == 'hull' else b[:5] if b[:5] != 'wheel' else 'tread')
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'

# ── What is ever seen of it ─────────────────────────────────────────────────
PAR = {name: (parent, p) for name, parent, p in BONES}


def posed(turret=0.0, rock=0.0, lean=0.0, pod=1.15, run=0.0, ring=0.0, brow=0.0):
    M = {}
    for name, parent, p in BONES:
        q = Matrix.Translation(Vector(p))
        if name == 'hull':
            q = q @ Matrix.Rotation(rock, 4, 'X')
        elif name == 'turret':
            q = q @ trs(r=(0, turret, 0)) @ trs(r=(lean, 0, 0))
        elif name == 'mortar':
            q = q @ Matrix.Rotation(pod, 4, 'X')
        elif name == 'ring':
            q = q @ Matrix.Rotation(ring, 4, 'Y')
        elif name == 'brow':
            q = q @ Matrix.Translation(Vector((0, brow, 0)))
        elif name[:5] == 'wheel':
            q = q @ Matrix.Rotation(run * 7, 4, 'X')
        elif name[:5] in ('beltF', 'beltR'):
            q = q @ Matrix.Rotation(run * PITCH / ROUND, 4, 'X')
        elif name[:5] == 'beltB':
            q = q @ Matrix.Translation(Vector((0, 0, -run * PITCH)))
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ q
    return {n: M[n] @ Matrix.Translation(-ABS[n]) for n in M}


SEEN = [posed(), posed(0.9, -0.12, -0.10, 0.0, 0.33, 0.7, 0.03), posed(-1.3, 0.08, 0.18, 1.15, 0.66, 1.4, -0.03), posed(3.0, 0.1, 0.1, 0.6, 0.95, 2.1), posed(0.3, 0.25, 0.3, 1.15, 0.5, 0.3)]
UNDER, LOW = -12.0, 0.15
