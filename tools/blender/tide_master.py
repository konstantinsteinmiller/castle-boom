"""
The Tide Master, sculpted after the written redesign in
promotion/gemini/cover-prompts.md (roadmap #3d-tide; there was no painting of
him yet): a deep-sea diver in sea blue and navy with gold trim. A shark's fin
with gold spines on his helmet, a gold porthole round a black mask, coral and
fins on his shoulders, a wave in the porthole on his chest, two glass tanks on
his back, and a golden trident for each forearm with a bubble of water in it.
Same skeleton as every Master, so every pose moves him.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/tide_master.py').read(), 'tide', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "TideMaster" (and touches no other); `export_sculpt.py`
reads the scene, hand edits included (hand it this script's EXTRA).
"""
import sys
import importlib
import math
import random
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit
importlib.reload(sculpt_kit)
import master_parts
importlib.reload(master_parts)
from sculpt_kit import *  # noqa: E402,F403
from master_parts import *  # noqa: E402,F403

P = []
EXTRA = {'light': [1.24, 1.26, 1.30]}
HEAD = 1.13


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

def sea(y0, y1, **k):
    return coat('#5cc8ff', '#1c8ad8', '#0c4688', y0, y1, edge='#d4f4ff', edge_k=0.55, crease='#08244e', **k)


def navy(y0, y1, **k):
    return coat('#3a6cb0', '#1b3f7a', '#0c1f46', y0, y1, edge='#8fc4f4', edge_k=0.5, crease='#071432', **k)


def dark(y0, y1, **k):
    return coat('#52647e', '#2c394e', '#131a28', y0, y1, edge='#93a9c6', edge_k=0.5, **k)


def gold(y0, y1, **k):
    base = coat('#ffd84e', '#f6a814', '#a05a08', y0, y1, edge='#fff6c4', edge_k=0.6, crease='#4e2a08', **k)
    W, D = rgb('#fffbe0'), rgb('#7a420a')

    def f(v, n, tag, ao, curv):
        # Polished: the sky in what looks up and left, a brown horizon under it
        c = base(v, n, tag, ao, curv)
        s_ = 0.62 * n.y - 0.40 * n.x + 0.45 * n.z
        c = mix(c, W, 0.65 * max(0, min(1, (s_ - 0.55) * 3.0)))
        return mix(c, D, 0.45 * max(0, min(1, (0.05 - s_) * 1.7)))
    return f


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


AQUA = [(0, '#ffffff'), (0.45, '#c8fbff'), (0.78, '#4fe0ff'), (1, '#1797e0')]


def water(cx, cy, cz, r):
    """A ball of water: a bright skin, deep blue within, light through its foot."""
    def f(v, n, tag, ao, curv):
        c = mix(rgb('#3fb4f2'), rgb('#a8f2ff'), 0.5 - 0.5 * n.y)
        c = mix(c, rgb('#ffffff'), max(0, (n.dot(Vector((-0.50, 0.55, 0.67))) - 0.80) * 6))
        return mix(c, rgb('#e6fdff'), max(0, abs(n.x) - 0.72) * 2.4)
    return f


# ── Shapes ──────────────────────────────────────────────────────────────────

def box(w, h, d):
    x, y, z = w / 2, h / 2, d / 2
    return loft([[(-x, k, -z), (-x, k, z), (x, k, z), (x, k, -z)] for k in (-y, y)])


def lens(rows, segs=10):
    """A fin standing in the plane x = 0: rows of (y, front z, back z, half
    thickness). Tag: how far up."""
    R, T = [], []
    y0, y1 = rows[0][0], rows[-1][0]
    for y, a, b, w in rows:
        m, h = (a + b) / 2, (a - b) / 2
        row = []
        for j in range(segs):
            q = TAU * j / segs
            s = math.sin(q)
            row.append((math.copysign(abs(s) ** 1.3, s) * w, y, m + math.cos(q) * h))
        R.append(row)
        T += [(y - y0) / (y1 - y0)] * segs
    V, F = loft(R)
    return V, F, T + [0.0, 1.0]


def thick(rows, y, z):
    """The half thickness of that fin at (y, z)."""
    for (y0, a0, b0, w0), (y1, a1, b1, w1) in zip(rows, rows[1:]):
        if y <= y1 or y1 == rows[-1][0]:
            t = max(0, min(1, (y - y0) / (y1 - y0)))
            a, b, w = a0 + (a1 - a0) * t, b0 + (b1 - b0) * t, w0 + (w1 - w0) * t
            c = max(-1, min(1, (z - (a + b) / 2) / max(1e-6, (a - b) / 2)))
            return w * (1 - c * c) ** 0.65
    return rows[-1][3]


def spine_(rows, path, r0, r1, proud=0.006, segs=4):
    """A gold ray through the fin along `path` [(y, z)…], standing out on both sides."""
    n = len(path)
    R = []
    for i, (y, z) in enumerate(path):
        (ya, za), (yb, zb) = path[max(i - 1, 0)], path[min(i + 1, n - 1)]
        d = Vector((0, yb - ya, zb - za)).normalized()
        s = Vector((0, -d.z, d.y))
        t = i / (n - 1)
        r = r0 + (r1 - r0) * t
        x = thick(rows, y, z) + proud * (1 - 0.5 * t)
        x = max(x, r * 0.8)
        R.append([Vector((math.cos(TAU * j / segs) * x, y, z)) + s * math.sin(TAU * j / segs) * r for j in range(segs)])
    return loft(R)


def line(a, b, k, bend=0.0):
    """k + 1 points from a to b, bowed sideways."""
    a, b = Vector(a), Vector(b)
    s = Vector((-(b - a).y, (b - a).x))
    return [tuple(a.lerp(b, i / k) + s * bend * math.sin(math.pi * i / k)) for i in range(k + 1)]


def finpaint(lo, mid, hi):
    A, B, C = rgb(lo), rgb(mid), rgb(hi)
    E, K = rgb('#a8e6ff'), rgb('#071432')

    def f(v, n, tag, ao, curv):
        c = mix(A, B, tag * 2) if tag < 0.5 else mix(B, C, tag * 2 - 1)
        if curv > 0.2:
            c = mix(c, E, min(0.6, (curv - 0.2) * 1.2))
        return mix(c, K, (1 - ao) ** 0.9 * 0.7)
    return f


def blade(path, segs=6):
    """A prong along `path` [(point, half width, half depth)…], x its width way."""
    R = []
    for i, (p, w, d) in enumerate(path):
        a, b = Vector(path[max(i - 1, 0)][0]), Vector(path[min(i + 1, len(path) - 1)][0])
        t = (b - a).normalized()
        z = Vector((0, 0, 1))
        x = t.cross(z).normalized()
        R.append([Vector(p) + x * math.cos(TAU * j / segs) * w + z * math.sin(TAU * j / segs) * d for j in range(segs)])
    return loft(R)


def trimmed(name, bone, o, surf, paint, h=0.014, depth=0.018, rim=0.0105, grid=0.036, seg=0.032, tone=(-0.1, 0.17)):
    """An armour plate with a gold edge: a gold plate, the painted one laid in it."""
    c = curve(o, seg)
    add(f'{name}rim', bone, plate(c, surf, h=h, depth=depth, bevel=0.004, grid=0), gold(*tone), hull=0.4)
    add(name, bone, plate(inset(c, rim), surf, h=h + 0.0075, depth=0.004, bevel=0.005, grid=grid), paint, outline=False)


# ── Head ────────────────────────────────────────────────────────────────────

PR, PY = 0.150, -0.022      # the porthole: its radius, and its middle under the skull's
half = [(math.sin(a) * PR, PY + math.cos(a) * PR) for a in (math.pi * i / 10 for i in range(11))]
half[0], half[-1] = (0, half[0][1]), (0, half[-1][1])
HG = helmet_geo(half, seg=0.037, steps=8)
SHELL = sea(-0.04, 0.43)
add('helmet', 'head', HG, lambda v, n, tag, ao, curv: rgb('#0b2348') if tag > 0.5 else SHELL(v, n, tag, ao, curv), sharp=50)
V, F = ellipsoid(0.188, 0.190, 0.190, 16, 9)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.0)) for v in V], F), coat('#152238', '#0b1220', '#05080f', 0.0, 0.36, edge='#26364e', edge_k=0.5), outline=False)
face = onto(FACE)

# The porthole: a heavy gold ring, stepped, eight bolts on it
port = trs((0, HC.y + PY, 0.0), (math.pi / 2, 0, 0))
add('porthole', 'head', lathe([(0.139, 0.150), (0.187, 0.148), (0.191, 0.190), (0.176, 0.208), (0.157, 0.209), (0.150, 0.219), (0.138, 0.212)], 26, 0, cap=False), gold(0.0, 0.33), sharp=40, hull=1.0, thin=0.0).xf(port)
R = []
for i in range(8):
    a = TAU * (i + 0.5) / 8
    R.append(((math.sin(a) * 0.1715, HC.y + PY + math.cos(a) * 0.1715, 0.206), (0, 0, 1)))
add('portbolts', 'head', rivets(R, 0.0125), gold(0.0, 0.34), outline=False)

# The brow: two navy lids that fall to the middle, a gold edge under them
C0 = HC.y + PY
o = [(0.0, 0.196), (0.050, 0.206), (0.132, 0.240), (0.112, 0.270, 's'), (0.060, 0.302, 's'), (0.0, 0.304)]
lid = lambda x, y: 0.196 - 0.9 * x * x - 0.10 * abs(y - 0.23)  # noqa: E731
trimmed('brow', 'head', [q for q in o] + [(-q[0], *q[1:]) for q in o[-2:0:-1]], lid, navy(0.17, 0.31), h=0.012, depth=0.05, rim=0.0085, grid=0.034, tone=(0.16, 0.32))

# The breathing mask: a dark steel snout, three slots in it
snout = lambda x, y: face(0, 0.07) + 0.026 - 0.9 * x * x - 0.14 * abs(y - 0.075)  # noqa: E731
o = [(0.0, 0.122), (0.046, 0.112), (0.080, 0.082), (0.072, 0.046), (0.040, 0.022), (0.0, 0.018)]
add('mask', 'head', plate(curve(o + [(-x, y) for x, y in o[-2:0:-1]], 0.032), snout, h=0.012, depth=0.05, bevel=0.009, grid=0.030), dark(0.0, 0.13), sharp=32, hull=0.6)
S = []
for y, w in ((0.092, 0.042), (0.070, 0.046), (0.048, 0.034)):
    S.append(plate(curve([(-w, y + 0.005), (w, y + 0.005), (w - 0.005, y - 0.005), (-w + 0.005, y - 0.005)], 0.05), snout, h=0.0150, depth=0.0, bevel=0.0015, grid=0))
add('slots', 'head', merge(S), flat('#05080f'), outline=False)


def head_parts(sd, t):
    # Eyes: slanted almonds of aqua light
    e = [(0.020, 0.150), (0.052, 0.122, 's'), (0.098, 0.130, 's'), (0.128, 0.196), (0.090, 0.200, 's'), (0.046, 0.180, 's')]
    add(f'eye{t}', 'head', plate(curve([(sd * q[0], *q[1:]) for q in e], 0.018), face, h=0.012, depth=0.012, bevel=0.005, grid=0.022),
        lambda v, n, tag, ao, curv: ramp(AQUA, math.hypot(v.x - sd * 0.082, v.y - 0.162) / 0.066), glow=True, outline=False)
    # Ears: a gold valve wheel on a navy drum
    m = trs((sd * 0.206, 0.176, -0.026), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.0, -0.02), (0.082, -0.02), (0.090, 0.000), (0.084, 0.024), (0.060, 0.032), (0.0, 0.032)], 14, 0), navy(0.08, 0.28), hull=0.7).xf(m)
    add(f'valve{t}', 'head', lathe([(0.044, 0.026), (0.068, 0.026), (0.072, 0.040), (0.064, 0.052), (0.050, 0.052), (0.043, 0.042)], 14, 0, cap=False), gold(0.10, 0.25), hull=0.6).xf(m)
    add(f'valvecap{t}', 'head', lathe([(0.0, 0.028), (0.026, 0.030), (0.026, 0.050), (0.017, 0.060), (0.0, 0.063)], 8, 0), gold(0.13, 0.22), outline=False).xf(m)
    for i in range(3):
        a = TAU * i / 3 + 0.5
        add(f'spoke{t}{i}', 'head', box(0.016, 0.012, 0.050), gold(0.10, 0.25), outline=False).xf(m @ trs((math.sin(a) * 0.036, 0.040, math.cos(a) * 0.036), (0, a, 0)))
    # Gills: three slits behind the porthole
    for i in range(3):
        y = 0.066 - 0.030 * i
        d = Vector((sd * 1.0, (y - 0.185) / 0.2 * 0.9, 0.34 - 0.10 * i)).normalized()
        q = HC + helm_at(d, 0.001)
        add(f'gill{t}{i}', 'head', box(0.010, 0.012, 0.062), flat('#0b2348'), outline=False).xf(Matrix.Translation(q) @ trs((0, 0, 0), (0.25, -sd * 0.35, sd * 0.35)))


both(head_parts)

# The shark's fin: swept back, scalloped behind, gold rays through it
FIN = [(0.290, 0.130, -0.205, 0.040), (0.350, 0.124, -0.218, 0.038), (0.410, 0.104, -0.252, 0.034), (0.440, 0.090, -0.208, 0.032), (0.490, 0.064, -0.202, 0.029), (0.535, 0.038, -0.248, 0.026),
       (0.565, 0.018, -0.196, 0.024), (0.615, -0.016, -0.192, 0.021), (0.660, -0.050, -0.234, 0.018), (0.690, -0.074, -0.186, 0.016), (0.735, -0.112, -0.190, 0.012), (0.785, -0.160, -0.206, 0.006)]
add('fin', 'head', lens(FIN, 8), finpaint('#1c8ad8', '#1b4f96', '#102c5e'), sharp=50, hull=0.8)
rays = [spine_(FIN, [(y, a - 0.006) for y, a, b, w in FIN[:]] + [(0.808, -0.186)], 0.017, 0.004, 0.007)]
for (y, z), (yr, zr), k in (((0.672, -0.250), (0.36, 0.030), 5), ((0.545, -0.268), (0.35, -0.030), 4), ((0.415, -0.274), (0.33, -0.090), 4)):
    rays.append(spine_(FIN, line((yr, zr), (y, z), k, 0.05), 0.012, 0.004))
add('finrays', 'head', merge(rays), gold(0.32, 0.80), hull=0.5)
# A gold keel from the porthole up to the fin
R = []
for i in range(6):
    a = 0.84 + (1.30 - 0.84) * i / 5
    row = []
    for x, g in ((-0.026, -0.010), (-0.026, 0.012), (-0.016, 0.022), (0.016, 0.022), (0.026, 0.012), (0.026, -0.010)):
        q = helm_at(Vector((0, math.sin(a), math.cos(a))), g)
        row.append(HC + Vector((x, q.y, q.z)))
    R.append(row)
add('keel', 'head', loft(R), gold(0.28, 0.44), sharp=40, hull=0.7)

for q in P:
    q.xf(trs(s=(HEAD, HEAD, HEAD)))

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.185), (0.076, 0.212), (0.066, 0.222), (0.076, 0.232), (0.070, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.104, 0.084, 0.0), (-0.098, 0.132, 0.108, 0.0), (-0.070, 0.158, 0.126, 0.004), (-0.030, 0.184, 0.142, 0.008), (0.020, 0.205, 0.154, 0.012),
     (0.070, 0.217, 0.161, 0.012), (0.115, 0.213, 0.156, 0.008), (0.152, 0.188, 0.140, 0.002), (0.178, 0.150, 0.116, 0.0), (0.192, 0.106, 0.090, 0.0)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.5, 20) for y, rx, rz, cz in T]), navy(-0.14, 0.19), sharp=60)
front = onto(Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(T)]), None), fallback=0.05)
# The diver's collar: a gold yoke, bolted down
add('collar', 'chest', lathe([(0.080, 0.146), (0.150, 0.150), (0.163, 0.162), (0.158, 0.180), (0.134, 0.196), (0.110, 0.204), (0.104, 0.219), (0.080, 0.214)], 18, 0, sz=0.88, cap=False), gold(0.13, 0.22), hull=0.8)
R = []
for i in range(10):
    a = TAU * (i + 0.5) / 10
    R.append(((math.sin(a) * 0.145, 0.190, math.cos(a) * 0.145 * 0.88), (math.sin(a), 0.95, math.cos(a))))
add('collarbolts', 'chest', rivets(R, 0.0110), gold(0.15, 0.21), outline=False)

CY = 0.016
disc = lambda r, cx=0.0, cy=CY, n=24: [Vector((cx + math.cos(TAU * i / n) * r, cy + math.sin(TAU * i / n) * r)) for i in range(n)]  # noqa: E731
over = lambda k: (lambda x, y: front(0.0, CY) + k - 0.7 * (x * x + (y - CY) ** 2))  # noqa: E731


def pec(sd, t):
    # Layered like a lobster's shell: a breastplate, two lames under it, each edged in gold
    f = lambda o: [(sd * x, y) for x, y in o]  # noqa: E731
    trimmed(f'lameb{t}', 'chest', f([(0.008, -0.066), (0.080, -0.064), (0.128, -0.056), (0.118, -0.088), (0.080, -0.104), (0.008, -0.110)]), front, sea(-0.14, -0.03), h=0.010, tone=(-0.13, -0.02), rim=0.008, grid=0)
    trimmed(f'lamea{t}', 'chest', f([(0.008, -0.020), (0.100, -0.018), (0.160, -0.012), (0.150, -0.048), (0.104, -0.068), (0.008, -0.074)]), front, sea(-0.10, 0.01), h=0.016, tone=(-0.09, 0.02), rim=0.008, grid=0.04)
    trimmed(f'pec{t}', 'chest', f([(0.008, 0.144), (0.096, 0.148), (0.172, 0.112), (0.190, 0.040), (0.156, -0.012), (0.092, -0.030), (0.008, -0.032)]), front, sea(-0.05, 0.16), h=0.022, tone=(-0.06, 0.17))
    # Two rivets on each breast
    R = [((sd * x, y, front(sd * x, y) + 0.028), (sd * 0.35, 0.1, 1)) for x, y in ((0.150, 0.092), (0.156, 0.028))]
    add(f'pecbolts{t}', 'chest', rivets(R, 0.0105), gold(0.0, 0.12), outline=False)


both(pec)
# The porthole on his chest: light behind glass, a wave breaking in it
add('corering', 'chest', plate(disc(0.086), over(0.030), h=0.018, depth=0.05, bevel=0.010, grid=0), gold(-0.08, 0.11), hull=0.8)
add('corewell', 'chest', plate(disc(0.066), over(0.046), h=0.004, depth=0.004, bevel=0.002, grid=0), flat('#0b2348'), outline=False)
add('core', 'chest', plate(disc(0.060), over(0.049), h=0.005, depth=0.005, bevel=0.003, grid=0.030, dome=0.006),
    lambda v, n, tag, ao, curv: ramp([(0, '#ffffff'), (0.4, '#d4fbff'), (0.8, '#66e2ff'), (1, '#1ea4ea')], math.hypot(v.x - 0.012, v.y - CY - 0.014) / 0.062), glow=True, outline=False)
# (the wave: up the left, over, and its lip curling back down on the right)
w = [(-0.054, -0.034, 0.010), (-0.052, -0.004, 0.0125), (-0.036, 0.024, 0.0135), (-0.008, 0.038, 0.0125), (0.020, 0.030, 0.0095), (0.033, 0.008, 0.0070), (0.022, -0.008, 0.0050), (0.008, -0.002, 0.0025)]
w = [(x, y + CY, r) for x, y, r in spline(w, 2)]
add('wave', 'chest', blade([((x, y, over(0.058)(x, y)), r, 0.008) for x, y, r in w], 5), navy(-0.04, 0.06), outline=False)
o = [(-0.040, -0.014), (-0.014, -0.030), (0.014, -0.020), (0.040, -0.030)] + [(math.cos(a) * 0.0645, -math.sin(a) * 0.0645) for a in (0.35 + (math.pi - 0.70) * i / 9 for i in range(10))]
add('swell', 'chest', plate(curve([(x, y + CY) for x, y in o], 0.03), over(0.054), h=0.009, depth=0.004, bevel=0.0025, grid=0), navy(-0.06, 0.02), outline=False)


# Shoulders: two shells and a gold rim, a fin blade behind, coral grown on top
CORAL = [
    ((0.000, 0.105, 0.030), (0.010, 0.150, 0.034), (0.034, 0.196, 0.040), 0.0170),
    ((0.012, 0.150, 0.034), (-0.012, 0.180, 0.044), (-0.020, 0.222, 0.050), 0.0135),
    ((0.026, 0.176, 0.038), (0.054, 0.192, 0.030), (0.066, 0.226, 0.026), 0.0120),
    ((0.052, 0.098, 0.036), (0.074, 0.128, 0.042), (0.080, 0.164, 0.048), 0.0145),
    ((0.070, 0.124, 0.041), (0.098, 0.134, 0.034), (0.112, 0.160, 0.030), 0.0110),
]


def coral(v, n, tag, ao, curv):
    c = ramp([(0, '#b8281e'), (0.45, '#ff5a3c'), (0.8, '#ff9466'), (1, '#ffe0b8')], tag)
    c = mix(c, rgb('#ffffff'), max(0, n.y * 0.5 - 0.3 * n.x - 0.25) * 0.5)
    return mix(c, rgb('#5a1016'), (1 - ao) * 0.7)


def branch(a, b, c, r, segs=5):
    """A twig of coral from a through b to c, a knob at its end."""
    rows, T_ = [], []
    pts = spline([a, b, c], 2)
    n = len(pts)
    for i, p in enumerate(pts):
        p = Vector(p)
        d = (Vector(pts[min(i + 1, n - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        u = d.cross(Vector((0, 0, 1))).normalized()
        k = d.cross(u)
        t = i / (n - 1)
        w_ = r * (1.12 - 0.35 * t + (0.12 if i % 2 else 0))
        rows.append([p + (u * math.cos(TAU * j / segs) + k * math.sin(TAU * j / segs)) * w_ for j in range(segs)])
        T_ += [t * 0.85] * segs
        if i == n - 1:
            for g, e in ((0.82, 0.55), (0.40, 0.95)):
                rows.append([p + d * r * e + (u * math.cos(TAU * j / segs) + k * math.sin(TAU * j / segs)) * w_ * g for j in range(segs)])
                T_ += [0.93 + 0.07 * e] * segs
    V, F = loft(rows)
    return V, F, T_ + [0.0, 1.0]


BLADE = [(0.00, 0.060, -0.062, 0.016), (0.050, 0.052, -0.074, 0.015), (0.085, 0.040, -0.052, 0.013), (0.120, 0.022, -0.072, 0.011), (0.150, 0.004, -0.050, 0.009), (0.185, -0.022, -0.064, 0.007), (0.225, -0.062, -0.078, 0.004)]


def pauldron(sd, t):
    at = trs((sd * 0.292, 0.092, -0.004), (0, 0, -sd * 0.42))
    under = [(0.0, 0.050), (0.070, 0.044), (0.108, 0.010), (0.124, -0.040), (0.130, -0.072), (0.114, -0.080), (0.0, -0.060)]
    add(f'padlow{t}', 'chest', lathe(under, 18, 0, sz=1.02), navy(-0.02, 0.14), hull=0.8).xf(at)
    add(f'padlowrim{t}', 'chest', lathe([(0.116, -0.086), (0.132, -0.086), (0.138, -0.076), (0.134, -0.062), (0.120, -0.062)], 18, 0, sz=1.02, cap=False), gold(-0.03, 0.10), hull=0.6).xf(at)
    top = at @ trs((sd * 0.002, 0.030, 0))
    add(f'pad{t}', 'chest', lathe([(0.0, 0.082), (0.044, 0.076), (0.084, 0.052), (0.108, 0.014), (0.116, -0.024), (0.0, -0.026)], 18, 0, sz=1.02), sea(0.02, 0.20), hull=0.8).xf(top)
    add(f'padrim{t}', 'chest', lathe([(0.100, -0.036), (0.119, -0.036), (0.126, -0.026), (0.121, -0.012), (0.106, -0.012)], 18, 0, sz=1.02, cap=False), gold(0.0, 0.16), hull=0.6).xf(top)
    R = []
    for i in range(6):
        a = TAU * (i + 0.5) / 6
        R.append(((math.sin(a) * 0.129, -0.050, math.cos(a) * 0.129 * 1.02), (math.sin(a), 0.2, math.cos(a))))
    add(f'padbolts{t}', 'chest', rivets(R, 0.0095), gold(-0.02, 0.12), outline=False).xf(at)
    # The blade: out and back from the shoulder
    m = at @ trs((sd * 0.060, 0.040, -0.052), (-0.62, 0, -sd * 0.26), (1.15, 1.15, 1.15))
    add(f'blade{t}', 'chest', lens(BLADE, 8), finpaint('#1c8ad8', '#1b4f96', '#102c5e'), sharp=50, hull=0.7).xf(m)
    rs = [spine_(BLADE, [(y, a - 0.004) for y, a, b, w_ in BLADE] + [(0.242, -0.076)], 0.010, 0.003, 0.005)]
    for (y, z), (yr, zr) in (((0.192, -0.078), (0.03, 0.010)), ((0.124, -0.088), (0.02, -0.016))):
        rs.append(spine_(BLADE, line((yr, zr), (y, z), 4, 0.05), 0.008, 0.003, 0.004))
    add(f'bladerays{t}', 'chest', merge(rs), gold(0.05, 0.30), hull=0.5).xf(m)
    # Coral
    rows = [branch(*[Vector((sd * q[0], q[1], q[2])) for q in c[:3]], c[3]) for c in CORAL]
    if sd < 0:
        rows = [(V_, [f_[::-1] for f_ in F_], T_) for V_, F_, T_ in rows]
    add(f'coral{t}', 'chest', merge(rows), coral, hull=0.42, thin=0.004).xf(at @ trs((-sd * 0.030, -0.006, 0.012)))


both(pauldron)

# His back: two glass tanks in gold caps on a navy frame, bubbles rising in them
back = trs((0, 0.030, -0.150), (0.10, 0, 0))
add('pack', 'chest', rbox(0.190, 0.190, 0.070, 0.020, 1), navy(-0.08, 0.14)).xf(back)
rng = random.Random(5)


def tank(sd, t):
    m = back @ trs((sd * 0.088, 0.010, -0.066))
    add(f'glass{t}', 'chest', lathe([(0.0, -0.112), (0.060, -0.112), (0.066, -0.098), (0.066, 0.098), (0.060, 0.112), (0.0, 0.112)], 14, 0),
        lambda v, n, tag, ao, curv: mix(ramp([(0, '#1a86d8'), (0.55, '#45c6f8'), (0.80, '#7fe4ff'), (0.82, '#e4fcff'), (1, '#c4f4ff')], (v.y + 0.09) / 0.25), rgb('#ffffff'), max(0, n.dot(Vector((-0.6, 0.2, -0.77))) - 0.86) * 4), glow=True, hull=0.7).xf(m)
    add(f'tankcap{t}', 'chest', lathe([(0.0, 0.096), (0.070, 0.096), (0.074, 0.108), (0.066, 0.130), (0.024, 0.150), (0.018, 0.171), (0.0, 0.172)], 14, 0), gold(0.10, 0.22), hull=0.7).xf(m)
    add(f'tankfoot{t}', 'chest', lathe([(0.0, -0.140), (0.046, -0.138), (0.074, -0.110), (0.070, -0.096), (0.0, -0.096)], 14, 0), gold(-0.14, -0.05), hull=0.7).xf(m)
    add(f'tankband{t}', 'chest', lathe([(0.062, -0.010), (0.071, -0.010), (0.073, 0.000), (0.071, 0.010), (0.062, 0.010)], 14, 0, cap=False), gold(-0.02, 0.08), outline=False).xf(m)
    B = []
    for i in range(6):
        a = math.pi + rng.uniform(-1.2, 1.2) + sd * 0.4
        r = rng.uniform(0.006, 0.013)
        V_, F_ = ellipsoid(r, r, r, 5, 4)
        c = Vector((math.sin(a) * 0.0655, -0.080 + 0.140 * i / 6 + (0.022 if i > 2 else 0) , math.cos(a) * 0.0655))
        B.append(([v + c for v in V_], F_))
    add(f'bubbles{t}', 'chest', merge(B), flat('#f0feff'), glow=True, outline=False).xf(m)
    # A hose from the cap over the shoulder to the collar
    a = m @ Vector((0, 0.160, 0))
    add(f'hose{t}', 'chest', tube([tuple(p) for p in spline([tuple(a), (sd * 0.112, 0.232, -0.170), (sd * 0.128, 0.226, -0.080), (sd * 0.112, 0.186, -0.010)], 4)], 0.0145, 6, 0.10), dark(0.14, 0.26), outline=False)


both(tank)

add('waist', 'spine', lathe([(0.0, -0.080), (0.104, -0.080), (0.112, -0.050), (0.100, -0.036), (0.114, -0.022), (0.116, 0.006), (0.102, 0.018), (0.116, 0.032), (0.114, 0.095)], 12, 0, sz=0.86, cap=False), dark(-0.1, 0.1), sharp=60)
H = [(0.066, 0.136, 0.112), (0.044, 0.156, 0.126), (0.008, 0.162, 0.130), (-0.030, 0.146, 0.124), (-0.064, 0.102, 0.110), (-0.090, 0.060, 0.086), (-0.100, 0.030, 0.050)]
add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 16) for y, rx, rz in H]), navy(-0.12, 0.08), sharp=60)
# The weight belt: a dark strap, lead blocks on it, a gauge for a buckle
add('belt', 'hips', lathe([(0.118, 0.026), (0.160, 0.024), (0.168, 0.034), (0.166, 0.068), (0.152, 0.078), (0.118, 0.078)], 16, 0, sz=0.83, cap=False), dark(0.0, 0.09), hull=0.7)
for i, a in enumerate((-2.35, -1.55, -0.80, 0.80, 1.55, 2.35)):
    q = Vector((math.sin(a) * 0.170, 0.050, math.cos(a) * 0.170 * 0.83))
    add(f'lead{i}', 'hips', rbox(0.062, 0.066, 0.034, 0.009, 1), gold(0.01, 0.09), hull=0.5).xf(trs(tuple(q), (0, a, 0)))
g = trs((0, 0.050, 0.132), (math.pi / 2, 0, 0))
add('gauge', 'hips', lathe([(0.0, -0.01), (0.048, -0.01), (0.052, 0.010), (0.047, 0.026), (0.038, 0.030), (0.035, 0.024), (0.0, 0.024)], 14, 0), gold(0.0, 0.10), hull=0.7).xf(g)
add('dial', 'hips', lathe([(0.0, 0.020), (0.034, 0.022), (0.030, 0.030), (0.0, 0.032)], 12, 0), lambda v, n, tag, ao, curv: ramp(AQUA, 0.2 + math.hypot(v.x, v.y - 0.05) / 0.042), glow=True, outline=False).xf(g)
add('needle', 'hips', box(0.006, 0.030, 0.004), flat('#0b2348'), outline=False).xf(trs((0.006, 0.058, 0.165), (0, 0, -0.6)))

# ── Arms: a trident for each forearm ────────────────────────────────────────

BY = -0.548     # where the bubble hangs in the fork


def arm(sd, t):
    sh, el = f'shoulder{t}', f'elbow{t}'
    add(f'arm{t}', sh, lathe([(0.0, -0.02), (0.060, -0.03), (0.064, -0.088), (0.052, -0.096), (0.062, -0.104), (0.057, -0.215)], 12, 0, cap=False), dark(-0.24, 0.0), hull=0.6)
    add(f'elbowring{t}', el, lathe([(0.0, 0.052), (0.060, 0.052), (0.078, 0.042), (0.080, 0.022), (0.0, 0.018)], 12, 0), gold(0.01, 0.06), hull=0.5)
    add(f'bracer{t}', el, lathe([(0.0, 0.034), (0.068, 0.034), (0.088, 0.022), (0.102, -0.010), (0.108, -0.056), (0.100, -0.108), (0.0, -0.112)], 16, 0), sea(-0.13, 0.05), sharp=45, hull=0.8)
    add(f'cuff{t}', el, lathe([(0.0, -0.092), (0.102, -0.094), (0.113, -0.102), (0.112, -0.124), (0.096, -0.138), (0.078, -0.142), (0.0, -0.144)], 14, 0), gold(-0.15, -0.08), sharp=45, hull=0.8)
    # A fin along the outside of the forearm
    m = trs((sd * 0.086, -0.066, -0.004), (0, sd * math.pi / 2, 0)) @ trs((0, 0, 0), (0, 0, 0), (1, 1, 1))
    rows = [(-0.050, 0.030, -0.030, 0.012), (-0.020, 0.052, -0.030, 0.012), (0.020, 0.062, -0.030, 0.011), (0.056, 0.076, -0.030, 0.009), (0.084, 0.094, 0.010, 0.007), (0.108, 0.112, 0.092, 0.003)]
    add(f'armfin{t}', el, lens(rows, 8), finpaint('#102c5e', '#1b4f96', '#3aa0e4'), sharp=50, hull=0.7).xf(m)
    add(f'armrays{t}', el, merge([spine_(rows, line((-0.036, 0.004), (0.116, 0.114), 5, 0.06), 0.008, 0.003, 0.004), spine_(rows, line((-0.046, 0.000), (0.050, 0.082), 4, 0.05), 0.007, 0.003, 0.004)]), gold(-0.12, 0.05), outline=False).xf(m)
    # The lance: a ribbed gold shaft
    add(f'shaft{t}', el, lathe([(0.072, -0.132), (0.066, -0.170), (0.052, -0.178), (0.058, -0.188), (0.053, -0.232), (0.041, -0.240), (0.047, -0.250), (0.042, -0.292), (0.032, -0.300), (0.038, -0.310), (0.034, -0.374)], 10, 0, cap=False), gold(-0.38, -0.12), sharp=50, hull=0.8)
    # The fork: a hub with a stone of water in it, two bowed prongs, a short one between
    add(f'hub{t}', el, ellipsoid(0.056, 0.040, 0.040, 10, 6), gold(-0.45, -0.35), hull=0.7).xf(trs((0, -0.392, 0)))
    for z in (-1, 1):
        add(f'stone{t}{"b" if z < 0 else "f"}', el, ellipsoid(0.022, 0.024, 0.014, 8, 4), flat('#8ff0ff'), glow=True, outline=False).xf(trs((0, -0.392, z * 0.041)))
    for s in (-1, 1):
        k = 'o' if s == sd else 'i'
        path = [((s * 0.018, -0.396), 0.020, 0.022), ((s * 0.070, -0.402), 0.018, 0.020), ((s * 0.094, -0.424), 0.018, 0.018), ((s * 0.098, -0.470), 0.014, 0.016), ((s * 0.098, -0.560), 0.0125, 0.014),
                ((s * 0.098, -0.568), 0.028, 0.012), ((s * 0.096, -0.604), 0.015, 0.009), ((s * 0.092, -0.652), 0.002, 0.002)]
        add(f'prong{t}{k}', el, blade([((*p, 0.0), a, b) for p, a, b in path], 6), gold(-0.67, -0.38), sharp=40, hull=0.8)
    path = [(-0.420, 0.022, 0.022), (-0.470, 0.015, 0.016), (-0.618, 0.0125, 0.014), (-0.626, 0.032, 0.013), (-0.664, 0.017, 0.010), (-0.716, 0.002, 0.002)]
    add(f'prong{t}m', el, blade([((0, y, 0), a, b) for y, a, b in path], 6), gold(-0.72, -0.40), sharp=40, hull=0.8)
    # The bubble
    add(f'bubble{t}', el, ellipsoid(0.060, 0.060, 0.060, 14, 9), water(0, BY, 0, 0.060), glow=True, hull=0.4).xf(trs((0, BY, 0)))
    B = []
    for x, y, z, r in ((-0.024, 0.030, 0.050, 0.011), (0.026, -0.034, 0.048, 0.007), (-0.024, 0.030, -0.050, 0.011), (0.040, 0.026, 0.040, 0.005)):
        V_, F_ = ellipsoid(r, r * 0.8, r * 0.5, 6, 3)
        d = Vector((x, y, z)).normalized() * 0.0605
        B.append(([v + d + Vector((0, BY, 0)) for v in V_], F_))
    add(f'glints{t}', el, merge(B), flat('#ffffff'), glow=True, outline=False)


both(arm)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee, foot, A = f'hip{t}', f'knee{t}', f'foot{t}', 0.225
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 10, 6), dark(-0.07, 0.07), outline=False)
    add(f'thigh{t}', hip, lathe([(0.0, -0.01), (0.072, -0.02), (0.078, -0.085), (0.064, -0.094), (0.074, -0.103), (0.066, -0.235)], 12, 0, cap=False), dark(-0.26, 0.0), hull=0.6)
    add(f'shin{t}', knee, lathe([(0.0, -0.010), (0.080, -0.010), (0.092, -0.040), (0.098, -0.110), (0.104, -0.180), (0.106, -0.235)], 16, 0, sz=1.03, cap=False), sea(-0.25, 0.0), sharp=45)
    add(f'kneering{t}', knee, lathe([(0.060, 0.030), (0.080, 0.030), (0.090, 0.018), (0.088, 0.000), (0.070, -0.006)], 12, 0, cap=False), dark(-0.02, 0.04), outline=False)
    # Knee: a gold scallop shell, its ribs fanned
    shell_ = lambda x, y: 0.106 - 2.6 * x * x - 0.30 * abs(y - 0.010) + 0.0045 * math.cos(math.atan2(x, y + 0.080) * 15)  # noqa: E731
    o = [(0.022, -0.066), (0.034, -0.040, 's'), (0.070, 0.004, 's'), (0.058, 0.050, 's'), (0.030, 0.070, 's')]
    add(f'kneecap{t}', knee, plate(curve([(0.0, 0.072)] + [(-q[0], *q[1:]) for q in o[::-1]] + o, 0.020), shell_, h=0.026, depth=0.044, bevel=0.009, grid=0.022), gold(-0.08, 0.08), sharp=24, hull=0.35)
    # The boot's gold cuff over the ankle, a light lame above it
    add(f'lame{t}', knee, lathe([(0.086, 0.030), (0.108, 0.026), (0.115, 0.004), (0.112, -0.018), (0.090, -0.020)], 16, 0, cap=False), navy(-0.18, -0.09), hull=0.5).xf(trs((0, -0.138, 0.0), (0.06, 0, 0), (0.97, 1, 1.02)))
    add(f'ankle{t}', knee, lathe([(0.090, -0.014), (0.113, -0.016), (0.122, -0.006), (0.122, 0.008), (0.112, 0.018), (0.090, 0.016)], 16, 0, cap=False), gold(-0.22, -0.16), hull=0.6).xf(trs((0, -0.190, 0.004), (0.16, 0, 0), (0.97, 1, 1.02)))
    # A small fin at the heel's outside
    rows = [(-0.030, 0.036, -0.036, 0.011), (0.004, 0.034, -0.052, 0.010), (0.030, 0.018, -0.056, 0.008), (0.056, -0.012, -0.066, 0.006), (0.084, -0.052, -0.078, 0.003)]
    m = trs((sd * 0.106, -0.118, -0.020), (-0.30, 0, -sd * 0.42))
    add(f'legfin{t}', knee, lens(rows, 8), finpaint('#1c8ad8', '#1b4f96', '#102c5e'), sharp=50, hull=0.7).xf(m)
    add(f'legrays{t}', knee, spine_(rows, [(y, a - 0.003) for y, a, b, w_ in rows] + [(0.096, -0.076)], 0.008, 0.003, 0.004), gold(-0.16, -0.02), outline=False).xf(m)
    B = -0.309
    S = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.102, -0.180), (0.096, 0.104, -0.190), (0.134, 0.101, -0.203),
         (0.170, 0.090, -0.220), (0.196, 0.070, -0.240), (0.212, 0.044, -0.260), (0.217, 0.018, -0.278)]
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, A + B, segs=14) for z, rx, top in S]), navy(A - 0.33, A - 0.17), sharp=60)
    # The toe cap of a diver's boot: gold, two bolts
    S = [(0.118, 0.098, -0.206), (0.124, 0.1065, -0.193), (0.146, 0.1035, -0.202), (0.174, 0.0930, -0.216), (0.199, 0.0745, -0.235), (0.215, 0.048, -0.255), (0.221, 0.020, -0.274)]
    add(f'toe{t}', foot, loft([foot_cut(z, rx, A + top, A + B + 0.010, segs=14) for z, rx, top in S]), gold(A - 0.31, A - 0.18), sharp=60, hull=0.6)
    # (0.955: the two soles stand 4 mm apart, never through each other)
    sole = [(x * 0.955, z) for x, z in ((0.052, -0.122), (0.110, -0.096), (0.112, 0.030), (0.114, 0.130), (0.086, 0.230))]
    o = curve([(x, z, 's') for x, z in sole] + [(-x, z, 's') for x, z in sole[::-1]], 0.075)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n, c0 = len(o), len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), coat('#4a5468', '#2a3140', '#12161f', A - 0.34, A - 0.30))


both(leg)

SC = finish(P, BONES, 'TideMaster', lambda b: 'torso' if b in TORSO else b)
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:14])
