"""
The Saw Gyro, sculpted (roadmap #3d-saw-gyro) after the promotion picture: a
battle top in worn hazard yellow on a drill's point, a ring of hooked saw teeth
with red-hot edges round its waist, one angry eye under a notched brow, and on
its crown a ball of cyan light in a gimbal, shut under five split armour petals.

What whirls and what does not is the drawn one's: the hull and the cone (`spin`)
and the saw ring (`skirt`) do; the steel belt with the face on it (`body`) looks
at Flux. Of its own: a point that slides into its collar when it squats, a brow
and an eye that move, a second gimbal ring, five petals for three
(src/game/models/figureBones.ts GYRO_BONES). No light is painted on what turns
but from above.

Run like the others; builds the scene "SawGyro". Metres at scale 1.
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
from master_parts import coat, merge, moved, tube, tube_on, Skin, path  # noqa: E402
from android_parts import flat  # noqa: E402

LIGHT = bool(globals().get('LIGHT'))
SAW, CORE, HINGE, PETALS = 0.66, 1.52, (0.372, 1.385), 5
PA = [TAU * (k + 0.5) / PETALS for k in range(PETALS)]      # a gap between two of them over the face
BONES = [
    ('root', None, (0, 0, 0)), ('body', 'root', (0, 0.02, 0)), ('spin', 'body', (0, 0, 0)), ('skirt', 'body', (0, SAW, 0)),
    ('core', 'body', (0, CORE, 0)), ('gimbal', 'core', (0, 0, 0)), ('gimbal2', 'core', (0, 0, 0)), ('tip', 'body', (0, 0, 0)),
    ('eye', 'body', (0, 0.955, 0.9)), ('brow', 'body', (0, 1.08, 0.86)),
    *[(f'petal{k}', 'body', (math.sin(a) * HINGE[0], HINGE[1], math.cos(a) * HINGE[0])) for k, a in enumerate(PA)]
]
ORDER = [b[0] for b in BONES]
THICK = 0.02
FINE = 'eye|brow|core'
EXTRA = {'height': [2.035], 'scale': [1.1], 'light': [1.24, 1.20, 1.16]}
P, CUT = [], []


def add(name, bone, geo, paint, hub=None, **k):
    k.setdefault('thin', 0.003)
    k.setdefault('sharp', 32)
    k.setdefault('hull', 1.0)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    if hub is not None:
        p.hub = Vector(hub)
    P.append(p)
    CUT.append(name)
    return p


# ── Paint ───────────────────────────────────────────────────────────────────

def nz(v, s, q=0.0):
    return 0.5 + 0.25 * (math.sin(v.x * s + q) * math.cos(v.y * s * 1.3 + q * 2) + math.sin(v.z * s * 0.9 - q) * math.cos(v.x * s * 0.7 + v.y * s))


def yellow(y0, y1, still=False):
    """Hazard yellow, worn: every plate its own tone (tag 0..1), pale rims, grime low down."""
    A = coat('#ffd24a', '#f7a81c', '#a85c0e', y0, y1, edge='#fff0b4', edge_k=0.95, crease='#2a1405')
    G, R, W = rgb('#7a4a16'), rgb('#c06f1a'), rgb('#ffe596')
    sun = Vector((-0.5, 0.62, 0.60)).normalized()

    def f(v, n, tag, ao, curv):
        c = mix(A(v, n, tag, ao, curv), R, (1 - (tag or 0)) * 0.42)
        c = mix(c, G, max(0, nz(v, 13, 1.7) - 0.60) * 1.5 * (1 - max(0, curv)))
        return mix(c, W, max(0, n.dot(sun) - 0.62) * 1.3) if still else c
    return f


def steel(y0, y1, k=1.0):
    A = coat('#8f97a7', '#525968', '#282c36', y0, y1, edge='#dbe2ee', edge_k=0.9 * k, crease='#101218')
    G = rgb('#5b4c42')
    return lambda v, n, tag, ao, curv: mix(A(v, n, tag, ao, curv), G, max(0, nz(v, 11, 0.4) - 0.6) * 1.1)


def dark(y0, y1):
    return coat('#5a5d68', '#30323b', '#16171c', y0, y1, edge='#8d919d', edge_k=0.6, crease='#050507')


HEAT = [(0, '#d8260c'), (0.35, '#ff5a1e'), (0.7, '#ff9a2e'), (1, '#ffe58a')]


def hot(v, n, tag, ao, curv):
    return ramp(HEAT, tag or 0)


# ── Shapes ──────────────────────────────────────────────────────────────────

def closed(prof, segs, a0=0.0, a1=TAU, turn=0.0):
    """A closed profile [(radius, y)…] turned round y: a ring, or a bow with ends."""
    full = a1 - a0 > TAU - 1e-6
    n = segs if full else segs + 1
    R = [[Vector((math.sin(a) * r, y, math.cos(a) * r)) for r, y in prof] for a in (a0 + turn + (a1 - a0) * i / segs for i in range(n))]
    if not full:
        return loft(R)
    m = len(prof)
    return [v for r in R for v in r], [(i * m + j, i * m + (j + 1) % m, ((i + 1) % n) * m + (j + 1) % m, ((i + 1) % n) * m + j) for i in range(n) for j in range(m)]


def turned(p, n):
    q = Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
    return Matrix.Translation(Vector(p)) @ q


def bolts(name, bone, spots, r=0.02, paint=None, sides=6):
    """Bolt heads: spots [(point, outward)…]."""
    G = []
    for p, n in spots:
        V = [Vector((math.sin(TAU * i / sides) * q, h, math.cos(TAU * i / sides) * q)) for q, h in ((r, -r * 0.3), (r * 0.72, r * 0.55)) for i in range(sides)] + [Vector((0, r * 0.72, 0))]
        F = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)] + [(2 * sides, sides + i, sides + (i + 1) % sides) for i in range(sides)]
        G.append(moved((V, F), turned(p, n)))
    return add(name, bone, merge(G), paint or steel(-9, 9), outline=False, hub=(0, 0, 0))


class Turned:
    """The skin of something turned round y: a point by way along its profile (0…1), azimuth, height over it."""

    def __init__(self, prof):
        self.p = [Vector(q) for q in prof]
        d = [(b - a).length for a, b in zip(self.p, self.p[1:])]
        self.len = sum(d)
        self.at = [sum(d[:i]) / self.len for i in range(len(self.p))]
        self.n = []
        for i in range(len(self.p)):
            t = (self.p[min(i + 1, len(self.p) - 1)] - self.p[max(0, i - 1)]).normalized()
            self.n.append(Vector((t.y, -t.x)))

    def __call__(self, s, a, h=0.0):
        s = max(0.0, min(1.0, s))
        i = max(0, min(len(self.at) - 2, next((k for k in range(1, len(self.at)) if self.at[k] >= s), len(self.at) - 1) - 1))
        u = (s - self.at[i]) / (self.at[i + 1] - self.at[i])
        q = self.p[i].lerp(self.p[i + 1], u)
        n = self.n[i].lerp(self.n[i + 1], u).normalized()
        r = q.x + n.x * h
        return Vector((math.sin(a) * r, q.y + n.y * h, math.cos(a) * r)), Vector((math.sin(a) * n.x, n.y, math.cos(a) * n.x))


def panel(sk, s0, s1, a0, a1, h=0.014, sink=0.02, bev=0.012, tone=0.5, nu=5, nv=3, cut=0.0):
    """A plate of armour on a turned skin; `cut` strikes its upper corners off."""
    if LIGHT:
        nu, nv = 3, 2
    R = []
    for grow, off in ((0, -sink), (0, h - bev * 0.6), (1, h)):
        row = []
        ds, da = grow * bev / sk.len, grow * bev / 0.7
        edge = [(u / nu, 0) for u in range(nu)] + [(1, v / nv) for v in range(nv)] + [(1 - u / nu, 1) for u in range(nu)] + [(0, 1 - v / nv) for v in range(nv)]
        for u, v in edge:
            w = 1 - cut * max(0, v - 0.45) / 0.55
            uu = 0.5 + (u - 0.5) * w
            row.append(sk(s0 + ds + (s1 - s0 - 2 * ds) * v, a0 + da + (a1 - a0 - 2 * da) * uu, off)[0])
        R.append(row)
    V, F = [p for r in R for p in r], []
    n = len(R[0])
    for i in range(2):
        F += [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for j in range(n)]
    # Its face: rows across
    at = {}
    for i, (u, v) in enumerate([(u, 0) for u in range(nu)] + [(nu, v) for v in range(nv)] + [(nu - u, nv) for u in range(nu)] + [(0, nv - v) for v in range(nv)]):
        at[(u, v)] = 2 * n + i
    ds, da = bev / sk.len, bev / 0.7
    for u in range(1, nu):
        for v in range(1, nv):
            w = 1 - cut * max(0, v / nv - 0.45) / 0.55
            at[(u, v)] = len(V)
            V.append(sk(s0 + ds + (s1 - s0 - 2 * ds) * v / nv, a0 + da + (a1 - a0 - 2 * da) * (0.5 + (u / nu - 0.5) * w), h)[0])
    F += [(at[(u, v)], at[(u + 1, v)], at[(u + 1, v + 1)], at[(u, v + 1)]) for u in range(nu) for v in range(nv)]
    return V, F, [tone] * len(V)


SEG = 20 if LIGHT else 40

# ── The point: a drill ──────────────────────────────────────────────────────
add('point', 'tip', lathe([(0.0, -0.02), (0.088, 0.088), (0.100, 0.108), (0.092, 0.24)], 8 if LIGHT else 12, 0), steel(-0.02, 0.2), sharp=44)
turns, k = 2.6, 9 if LIGHT else 16
spir, tag = [], []
for i in range(int(turns * k) + 1):
    t = i / (turns * k)
    a, r, y = t * turns * TAU, 0.112 + 0.098 * t, 0.082 + 0.150 * t
    o, w = Vector((math.sin(a), 0, math.cos(a))), 0.55 + 0.45 * min(1, t * 6)
    spir.append([o * 0.070 + Vector((0, y - 0.030 * w, 0)), o * r * w + Vector((0, y - 0.006, 0)), o * r * w + Vector((0, y + 0.006, 0)), o * 0.070 + Vector((0, y + 0.030 * w, 0))])
add('thread', 'tip', loft(spir), steel(0.02, 0.26, 1.0), sharp=30, hull=0.7, hub=(0, 0.15, 0))

# ── The collar and the cone ─────────────────────────────────────────────────
add('collar', 'spin', closed([(0.222, 0.236), (0.262, 0.226), (0.284, 0.246), (0.318, 0.342), (0.318, 0.368), (0.290, 0.384), (0.230, 0.374)], 14 if LIGHT else 24), steel(0.20, 0.38), hub=(0, 0.3, 0))
P[-1].hub = None
CONE = Turned([(0.285, 0.360), (0.43, 0.470), (0.61, 0.588), (0.70, 0.622)])
add('cone', 'spin', lathe([(0.10, 0.345), (0.285, 0.360), (0.43, 0.470), (0.61, 0.588), (0.70, 0.620), (0.52, 0.626)], SEG - 6, 0), dark(0.3, 0.7), sharp=50, outline=not LIGHT)
n = 7
for i in range(n):
    a0, a1 = TAU * i / n + 0.022, TAU * (i + 1) / n - 0.022
    add(f'coneplate{i}', 'spin', panel(CONE, 0.05, 0.93, a0, a1, tone=(0.9, 0.45, 0.7, 0.2, 0.8, 0.5, 0.3)[i], nu=5, nv=3), yellow(0.32, 0.66), hub=(0, 0.8, 0))
bolts('collarbolt', 'spin', [(Vector((math.sin(a) * 0.302, 0.296, math.cos(a) * 0.302)), (math.sin(a), -0.3, math.cos(a))) for a in (TAU * i / 8 for i in range(8))], 0.019)

# ── The hull over the saw ───────────────────────────────────────────────────
BAND, IN = 0.842, 0.014 if LIGHT else 0.0      # (its few corners would come through the plates)
DOME = Turned([(0.846, 1.075), (0.80, 1.155), (0.68, 1.262), (0.50, 1.340), (0.455, 1.352)])
add('hull', 'spin', lathe([(0.60, 0.700), (0.775, 0.698), (0.815, 0.725), (BAND, 0.765), (BAND, 0.965), *[(r - IN, y - IN) for r, y in ((0.846, 1.075), (0.80, 1.155), (0.68, 1.262), (0.50, 1.335), (0.40, 1.345))]], SEG, 0), lambda v, n, tag, ao, curv: (YB if v.y < 1.07 else DK)(v, n, 0.75, ao, curv), sharp=34)
YB, DK = yellow(0.62, 1.06), dark(1.0, 1.4)
# Hazard stripes: closed slabs round the band
bars, m = [], 13 if LIGHT else 18
for i in range(m):
    R = []
    for q in range(2):
        a = TAU * (i + 0.5 * q) / m
        R.append([Vector((math.sin(a + s) * r, y, math.cos(a + s) * r)) for r, y, s in ((BAND - 0.02, 0.785, 0), (BAND + 0.010, 0.785, 0), (BAND + 0.010, 0.872, 0.075), (BAND + 0.010, 0.960, 0.15), (BAND - 0.02, 0.960, 0.15))])
    bars.append(loft(R))
add('stripes', 'spin', merge(bars), coat('#3a3733', '#221f1e', '#141212', 0.7, 1.0, edge='#6d675f', edge_k=0.6), outline=False, hub=(0, 0.87, 0))
# Five plates on the shoulder, a hatch on two of them
n = 6
for i in range(n):
    a0, a1 = TAU * i / n + 0.018, TAU * (i + 1) / n - 0.018
    add(f'domeplate{i}', 'spin', panel(DOME, 0.045, 0.90, a0, a1, h=0.018, tone=(0.95, 0.4, 0.75, 0.25, 0.85, 0.55)[i], nu=6, nv=4), yellow(1.0, 1.36), hub=(0, 0.9, 0))
    if i % 2 == 0:
        add(f'hatch{i}', 'spin', panel(DOME, 0.30, 0.76, a0 + 0.24, a1 - 0.24, h=0.034, bev=0.010, tone=1.0 - 0.2 * (i // 2), nu=3, nv=2, cut=0.30), yellow(1.06, 1.34), hub=(0, 0.9, 0), outline=not LIGHT)
bolts('domebolt', 'spin', [DOME(s, TAU * i / n + d, 0.017) for i in range(n) for s, d in ((0.16, 0.075), (0.16, TAU / n - 0.075), (0.74, 0.10), (0.74, TAU / n - 0.10))], 0.0155, flat('#74501c'), sides=5)
# Boxes bolted to its foot
boxes, studs = [], []
for i in range(6):
    a = TAU * (i + 0.5) / 6
    M = trs((math.sin(a) * 0.845, 0.752, math.cos(a) * 0.845), (0, a, 0))
    boxes.append(moved(master_parts.box(0.186, 0.102, 0.108) if LIGHT else rbox(0.190, 0.106, 0.110, 0.014, 1), M @ trs(r=(0.10, 0, 0))))
    studs += [(M @ trs(r=(0.10, 0, 0)) @ Vector((x, y, 0.054)), (math.sin(a), 0.1, math.cos(a))) for x in (-0.066, 0.066) for y in (-0.026, 0.026)]
add('boxes', 'spin', merge(boxes), steel(0.69, 0.81), hub=(0, 0.75, 0))
bolts('boxbolt', 'spin', studs, 0.0115, flat('#34373f'), sides=5)

# ── The neck, the well, the core ────────────────────────────────────────────
add('neck', 'spin', closed([(0.385, 1.300), (0.480, 1.318), (0.492, 1.338), (0.468, 1.388), (0.440, 1.402), (0.405, 1.402), (0.385, 1.385)], SEG - 8), steel(1.29, 1.41))
P[-1].hub = None
bolts('neckbolt', 'spin', [(Vector((math.sin(a) * 0.481, 1.363, math.cos(a) * 0.481)), (math.sin(a), 0.42, math.cos(a))) for a in (TAU * i / 12 for i in range(12))], 0.017)
WELL = [(0, '#dffcff'), (0.45, '#3fd4f0'), (1, '#0d3a58')]
add('well', 'spin', (lambda g: ([Vector((v.x, 3 * 0.0 + v.y, v.z)) for v in g[0]], g[1], [min(1, math.hypot(v.x, v.z) / 0.39) for v in g[0]]))(lathe([(0.0, 1.235), (0.20, 1.245), (0.33, 1.290), (0.392, 1.360), (0.392, 1.20), (0.0, 1.19)], SEG - 12, 0)), lambda v, n, tag, ao, curv: ramp(WELL, tag), glow=True, outline=False)
V, F = ellipsoid(0.24, 0.24, 0.24, 14 if LIGHT else 22, 9 if LIGHT else 13)


def swirl(v, n, tag, ao, curv):
    """Light going round in it: pale bands on cyan."""
    a, y = math.atan2(v.x, v.z), v.y / 0.24
    s = 0.5 + 0.5 * math.sin(a * 2 + y * 5.2 + 0.9 * math.sin(a * 3 + y * 3))
    return ramp([(0, '#1698d8'), (0.4, '#46dcff'), (0.75, '#a8f6ff'), (1, '#ffffff')], 0.15 + 0.85 * s)


add('core', 'core', (V, F), swirl, glow=True, outline=False)
for nm, r, w, tilt in (('gimbal', 0.300, 0.017, (0.0, 0, 0.35)), ('gimbal2', 0.274, 0.014, (1.2, 0, -0.3))):
    M = trs(r=tilt)
    add(nm, nm, moved(closed([(r - 0.010, -w), (r + 0.008, -w), (r + 0.014, 0), (r + 0.008, w), (r - 0.010, w)], 12 if LIGHT else 28), M), steel(-0.3, 0.3), outline=False)
    knob = [moved(rbox(0.034, 0.052, 0.046, 0.007, 1), M @ trs((math.sin(a) * r, 0, math.cos(a) * r), (0, a + math.pi / 2, 0))) for a in (0, math.pi)]
    add(nm + 'knob', nm, merge(knob), dark(-0.3, 0.3), outline=False)

# ── The petals ──────────────────────────────────────────────────────────────
BUD = Turned([(0.372, 1.385), (0.398, 1.470), (0.392, 1.560), (0.345, 1.665), (0.262, 1.765), (0.150, 1.860), (0.040, 1.935)])


def petal(a):
    """A tall shield with a slit in it, bent to the bud: rings from the rim to the slit, outside and in."""
    def wide(t):
        r = math.hypot(*[BUD(t, 0)[0][i] for i in (0, 2)])
        return min(0.93 * math.pi * r / PETALS, 0.118 + 0.36 * t) if t < 0.36 else 0.93 * math.pi * r / PETALS
    ts = [0.0, 0.34, 0.60, 0.84] if LIGHT else [0.0, 0.17, 0.34, 0.50, 0.68, 0.86]
    half = [(wide(t), t) for t in ts]
    rim = [*([] if LIGHT else [(-0.045, 0.0), (0.045, 0.0)]), *half, (0.004, 1.0), (-0.004, 1.0), *[(-x, t) for x, t in half[::-1]]]
    n = len(rim)
    # The slit: a lens on its point, the same number of corners
    c = (0, 0.46)
    slit = []
    for x, t in rim:
        u = max(0.20, min(0.76, 0.20 + (t - 0.05) * 0.66))
        w = 0.034 * math.sin(math.pi * (u - 0.20) / 0.56) ** 0.8
        slit.append((math.copysign(max(w, 0.0025), x), u))
    # (two corners of one point would leave a hole in the bend)
    lay = lambda q, h: BUD(q[1], a + q[0] / max(0.05, math.hypot(*[BUD(q[1], 0)[0][i] for i in (0, 2)])), h)[0]  # noqa: E731
    mid = lambda k: [(x0 + (x1 - x0) * k, t0 + (t1 - t0) * k) for (x0, t0), (x1, t1) in zip(rim, slit)]  # noqa: E731
    R = [([lay(q, 0.016) for q in mid(0.0)], 0.9), ([lay(q, 0.030) for q in mid(0.14)], 1.0), ([lay(q, 0.030) for q in mid(0.80)], 0.7), ([lay(q, 0.018) for q in mid(1.0)], 0.35),
         ([lay(q, 0.0) for q in mid(1.0)], 0.0), ([lay(q, 0.0) for q in mid(0.0)], 0.0)]
    V = [p - Vector((math.sin(a) * HINGE[0], HINGE[1], math.cos(a) * HINGE[0])) for r, _ in R for p in r]
    m = len(R)
    return V, [(i * n + j, i * n + (j + 1) % n, ((i + 1) % m) * n + (j + 1) % n, ((i + 1) % m) * n + j) for i in range(m) for j in range(n)], [t for r, t in R for _ in r]


PY = yellow(-0.1, 0.60)
INNER = rgb('#1d3440'), rgb('#4aa3b8')


def petalpaint(tone):
    def f(v, n, tag, ao, curv):
        if tag < 0.2:
            # Its inside: dark steel in the core's light
            return mix(*INNER, max(0, 0.75 - abs(v.y - 0.16) * 1.6))
        return mix(PY(v, n, tone, ao, curv), rgb('#5d3408'), 0.55 if tag < 0.5 else 0)
    return f


for k, a in enumerate(PA):
    add(f'petal{k}', f'petal{k}', petal(a), petalpaint((0.95, 0.55, 0.8, 0.4, 0.7)[k]), sharp=34, hub=(-math.sin(a) * 0.36, 0.14, -math.cos(a) * 0.36))
    P[-1].hub = None
    o = Vector((math.sin(a), 0, math.cos(a)))
    at = lambda s, x, h: BUD(s, a + x, h)[0] - Vector((o.x * HINGE[0], HINGE[1], o.z * HINGE[0]))  # noqa: E731
    add(f'hinge{k}', f'petal{k}', moved(rbox(0.150, 0.050, 0.056, 0.010, 1), trs(o * 0.012 + Vector((0, 0.022, 0)), (0, a, 0))), steel(-0.03, 0.07), outline=False)
    if not LIGHT:
        bolts(f'petalbolt{k}', f'petal{k}', [(at(s, x, 0.029), BUD(s, a + x)[1]) for s, x in ((0.24, 0.40), (0.24, -0.40), (0.66, 0.24), (0.66, -0.24))], 0.0115, flat('#6a4413'), sides=5)
        P[-1].hub = None

# ── The saw ring ────────────────────────────────────────────────────────────
TEETH, RING = 14, 1.055
# Round one tooth: out of the round bite, up its back to the point, back under the hook;
# the third number is where on the ring that corner's skin starts
TOOTH = [(0.02, -0.035, 0.02), (0.16, -0.012, 0.14), (0.24, 0.045, 0.26), (0.62, 0.115, 0.50), (1.08, 0.158, 0.70), (0.96, 0.075, 0.78), (0.885, 0.028, 0.84), (0.90, -0.015, 0.91)]
if LIGHT:
    TOOTH = [TOOTH[0], TOOTH[2], TOOTH[4], TOOTH[6]]
edge = [(TAU * (i + u) / TEETH, RING + r, TAU * (i + w) / TEETH) for i in range(TEETH) for u, r, w in TOOTH]


def pt(a, r, y):
    return Vector((math.sin(a) * r, y, math.cos(a) * r))


def thick(r):
    # Ground thin toward a tooth's point
    return 0.025 - 0.013 * max(0, min(1, (r - RING) / 0.15))


W = len(edge)
rows = [[pt(w, 0.935, -0.027) for a, q, w in edge], [pt(w, RING - 0.05, -0.027) for a, q, w in edge], [pt(a, q, -thick(q)) for a, q, w in edge], [pt(a, q, thick(q)) for a, q, w in edge],
        [pt(w, RING - 0.05, 0.031) for a, q, w in edge], [pt(w, 0.945, 0.031) for a, q, w in edge], [pt(w, 0.930, 0.018) for a, q, w in edge]]
m = len(rows)
RINGP = steel(-0.03, 0.03)
add('sawring', 'skirt', ([p for r in rows for p in r], [(i * W + j, i * W + (j + 1) % W, ((i + 1) % m) * W + (j + 1) % W, ((i + 1) % m) * W + j) for i in range(m) for j in range(W)]),
    lambda v, n, tag, ao, curv: mix(RINGP(v, n, tag, ao, curv), rgb('#8a3216'), max(0, min(1, (math.hypot(v.x, v.z) - 1.05) * 7)) * 0.7), sharp=36, hull=0.99 if LIGHT else 1.0, thin=0.004)
# What of every tooth glows: its back near the point, the point, and the hook's cutting edge
HOT = [((0.36, 0.069), (0.36, 0.058)), ((0.62, 0.119), (0.63, 0.084)), ((1.088, 0.163), (0.86, 0.100)), ((0.965, 0.077), (0.845, 0.066)), ((0.888, 0.031), (0.825, 0.030)), ((0.898, -0.014), (0.850, -0.022))]
if LIGHT:
    HOT = [HOT[0], HOT[2], HOT[4]]
G = []
for i in range(TEETH):
    R, T = [], []
    for k, ((u0, r0), (u1, r1)) in enumerate(HOT):
        a0, a1 = TAU * (i + u0) / TEETH, TAU * (i + u1) / TEETH
        e0, e1 = thick(RING + r0) + 0.006, thick(RING + r1) + 0.006
        R.append([pt(a1, RING + r1, -e1), pt(a0, RING + r0 + 0.004, -e0), pt(a0, RING + r0 + 0.004, e0), pt(a1, RING + r1, e1)])
        T += [0.0, 0.7, 0.7, 0.0] if r0 < 0.15 else [0.35, 1.0, 1.0, 0.35]
    V, F = loft(R)
    G.append((V, F, T + [0.2, 0.2]))
add('hotedge', 'skirt', merge(G), hot, glow=True, outline=False, hub=(0, 0, 0))
# The hot track between the hull and the ring: brighter and darker round it
g = 24 if LIGHT else 48
V, F = closed([(0.60, -0.018), (0.95, -0.018), (0.95, 0.010), (0.905, 0.017), (0.86, 0.013), (0.60, 0.013)], g)
T = []
for i in range(g):
    f = 0.5 + 0.5 * math.sin(i * TAU * (3 if LIGHT else 7) / g + 1.3 * math.sin(i * TAU * 2 / g))
    T += [0.0, 0.25, 0.10 + 0.3 * f, 0.35 + 0.65 * f ** 1.5, 0.05 + 0.4 * (1 - f), 0.0]
add('hottrack', 'skirt', (V, F, T), hot, glow=True, outline=False)

# ── The belt and the face: they do not whirl ────────────────────────────────
FACE = 0.63
add('belt', 'body', closed([(0.835, 0.985), (0.878, 0.985), (0.892, 1.000), (0.892, 1.062), (0.876, 1.078), (0.825, 1.088)], 16 if LIGHT else 30, FACE, TAU - FACE), steel(0.97, 1.09), hub=(0, 1.03, 0))
bolts('beltbolt', 'body', [(Vector((math.sin(a) * 0.890, 1.031, math.cos(a) * 0.890)), (math.sin(a), 0, math.cos(a))) for a in (FACE + 0.30 + (TAU - 2 * FACE - 0.60) * i / 10 for i in range(11))], 0.021)


def base(y):
    """What the face lies on: the band, then in with the shoulder."""
    return 0.852 if y < 1.07 else 0.852 - (y - 1.07) * 0.62


def onface(geo, dx=0.0, dy=0.0, dz=0.0):
    """(x along the belt, y, out of it) → its place round the hull, off a bone at (0, dy, dz)."""
    W = []
    for v in geo[0]:
        r = base(v.y) + v.z
        a = v.x / 0.86
        W.append(Vector((math.sin(a) * r, v.y - dy, math.cos(a) * r - dz)))
    return (W, *geo[1:])


def sym(half):
    return half + [(-q[0], *q[1:]) for q in half[::-1] if q[0] > 1e-6]


flatf = lambda x, y: 0.0  # noqa: E731
SG = 0.10 if not LIGHT else 0.16
# The dark round the eye
add('socket', 'body', onface(plate(curve(sym([(0.0, 0.832), (0.24, 0.842), (0.42, 0.900), (0.470, 0.985), (0.440, 1.100), (0.0, 1.090)]), SG), flatf, h=0.026, depth=0.03, bevel=0.010, grid=0.13)), dark(0.84, 1.10), sharp=40, outline=False, hub=(0, 0.96, 0))
# The eye: a bowl of light, flat-topped, its brow line dipping in the middle
EYE = curve(sym([(0.0, 0.852), (0.15, 0.856, 's'), (0.330, 0.905, 's'), (0.385, 1.018), (0.200, 1.004), (0.0, 0.972)]), 0.07 if not LIGHT else 0.12)
V, F = plate(EYE, flatf, h=0.040, depth=0.0, bevel=0.012, grid=0.07 if not LIGHT else 0.12, dome=0.022)
T = [max(0, min(1, (v.y - 0.850) / 0.13)) * (1 - 0.45 * min(1, abs(v.x) / 0.40) ** 2) for v in V]
add('eye', 'eye', onface((V, F, T), dy=0.955, dz=0.9), lambda v, n, tag, ao, curv: ramp([(0, '#ff7a12'), (0.25, '#ffa41e'), (0.55, '#ffd648'), (0.9, '#fff6b8')], tag), glow=True, outline=False, hub=(0, 0, -0.9))
# The lip under it, up to the clamps
add('lip', 'body', onface(plate(curve([(0.0, 0.802), (0.26, 0.808), (0.47, 0.866), (0.535, 0.960), (0.446, 0.968), (0.400, 0.908), (0.250, 0.856), (0.0, 0.838), (-0.250, 0.856), (-0.400, 0.908), (-0.446, 0.968), (-0.535, 0.960), (-0.47, 0.866), (-0.26, 0.808)], SG), flatf, h=0.058, depth=0.02, bevel=0.012, grid=0)), yellow(0.80, 1.0, True), sharp=36, hub=(0, 0.9, 0))
# The brow: a broad notched plate frowning over it, a ridge down its middle, a second plate up the shoulder
MB = yellow(-0.12, 0.17, True)
V, F = plate(curve([(0.0, 0.985), (0.100, 1.012), (0.235, 1.040), (0.420, 1.072), (0.500, 1.095), (0.470, 1.160), (0.300, 1.178), (0.110, 1.170), (0.055, 1.135), (0.0, 1.120), (-0.055, 1.135), (-0.110, 1.170), (-0.300, 1.178), (-0.470, 1.160), (-0.500, 1.095), (-0.420, 1.072), (-0.235, 1.040), (-0.100, 1.012)], SG), flatf, h=0.082, depth=0.0, bevel=0.016, grid=0.09 if not LIGHT else 0)
V = [Vector((v.x, v.y, v.z + (0.020 * max(0, 1 - abs(v.x) / 0.16) if v.z > 0.03 else 0))) for v in V]
add('brow', 'brow', onface((V, F, [0.95] * len(V)), dy=1.08, dz=0.86), MB, sharp=30, hub=(0, 0.02, -0.86))
add('visor', 'body', onface(plate(curve(sym([(0.0, 1.085), (0.130, 1.090), (0.420, 1.110), (0.350, 1.235), (0.190, 1.262), (0.0, 1.255)]), SG), flatf, h=0.050, depth=0.02, bevel=0.012, grid=0.12 if not LIGHT else 0)), (lambda q: lambda v, n, tag, ao, curv: q(v, n, 0.35, ao, curv))(yellow(1.08, 1.27, True)), sharp=36, hub=(0, 1.1, 0))
# The clamps the belt ends in
for sd in (-1, 1):
    a = sd * (FACE - 0.005)
    M = trs((math.sin(a) * 0.878, 1.015, math.cos(a) * 0.878), (0, a, 0))
    add(f'clamp{sd}', 'body', moved(rbox(0.150, 0.185, 0.085, 0.018, 1), M), steel(0.92, 1.11), hub=None)
    bolts(f'clampbolt{sd}', 'body', [(M @ Vector((0, 0, 0.043)), (math.sin(a), 0, math.cos(a)))], 0.034, sides=6)
if not LIGHT:
    # Where the paint is scraped off to the metal, on what stands still
    def scratch(pts, w=0.0045):
        S = [onface(([Vector((x, y, z))], []))[0][0] for x, y, z in pts]
        out = [Vector((p.x, 0.15, p.z)).normalized() for p in S]
        return tube_on(list(zip(S, out)), w, 0.0035)
    add('scratches', 'body', merge([scratch(q) for q in ([(0.255, 1.205, 0.050), (0.31, 1.225, 0.050)], [(-0.10, 1.185, 0.050), (-0.17, 1.215, 0.050)], [(-0.30, 0.850, 0.058), (-0.345, 0.868, 0.058)], [(0.10, 0.828, 0.058), (0.165, 0.838, 0.058)])]), flat('#fff0c0'), outline=False, hub=(0, 1, 0))

finish(P, BONES, 'SawGyro', lambda b: 'petal' if b[:5] == 'petal' else 'crown' if b in ('core', 'gimbal', 'gimbal2') else 'saw' if b == 'skirt' else 'hull')
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'

# ── What is ever seen of it ─────────────────────────────────────────────────
AT, TURN = {}, {f'petal{k}': a for k, a in enumerate(PA)}
for name, parent, p in BONES:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(p)


def posed(open_=0.0, flare=0.0, tilt=0.0, scale=1.0, **r):
    M = {}
    for name, parent, p in BONES:
        q = Matrix.Translation(Vector(p) + (Vector((0, 0.12 * flare, 0)) if name == 'tip' else Vector()))
        if name in TURN:
            R = Matrix.Rotation(TURN[name], 4, 'Y')
            q = q @ R @ Matrix.Rotation(open_, 4, 'X') @ R.inverted()
        elif name == 'body':
            q = q @ Matrix.Rotation(tilt, 4, 'X')
        elif name == 'skirt':
            q = q @ Matrix.Diagonal((1 + 0.16 * flare, 1, 1 + 0.16 * flare, 1))
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ q @ trs(r=r.get(name, (0, 0, 0)))
    return {n: M[n] @ AT[n].inverted() for n in M}


SEEN = [
    posed(),
    posed(0.08, 1.0, -0.28, spin=(0, 0.7, 0), skirt=(0, 0.3, 0), brow=(0, 0, 0)),
    posed(1.05, 0.0, 0.17, spin=(0, 1.6, 0), skirt=(0, 0.1, 0), gimbal=(0.8, 0.5, 0), gimbal2=(-0.7, 0.3, 0)),
    posed(1.05, 0.0, -0.17, spin=(0, 2.6, 0), skirt=(0, 0.2, 0), gimbal=(1.9, 1.5, 0), gimbal2=(-1.7, 1.3, 0))
]
UNDER, LOW = -30.0, 0.02
