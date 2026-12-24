"""
The Blaze Master, sculpted: every piece in the space of its bone on the
Masters' own skeleton (src/game/models/bosses.ts `masterRig`), so every pose
the game already plays moves it.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/blaze_master.py').read(), 'blaze', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "BlazeMaster" (and touches no other). Edit the pieces by
hand from there if you like: `export_sculpt.py` reads the scene, not this file
(but for EXTRA, which goes along with it).

`L` is x < 0: the side a viewer in front of him sees on the left (the fist);
`R` carries the flame cannon, the arm his volleys open with.
"""
import sys
import importlib
import math
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit as K
importlib.reload(K)
from sculpt_kit import *  # noqa: E402,F403

BONES = [
    ('hips', None, (0, 0.62, 0)), ('spine', 'hips', (0, 0.1, 0)), ('chest', 'spine', (0, 0.16, 0)), ('head', 'chest', (0, 0.22, 0)),
    ('shoulderL', 'chest', (-0.28, 0.08, 0)), ('elbowL', 'shoulderL', (0, -0.2, 0)),
    ('shoulderR', 'chest', (0.28, 0.08, 0)), ('elbowR', 'shoulderR', (0, -0.2, 0)),
    ('hipL', 'hips', (-0.11, -0.05, 0)), ('kneeL', 'hipL', (0, -0.22, 0)),
    ('hipR', 'hips', (0.11, -0.05, 0)), ('kneeR', 'hipR', (0, -0.22, 0)),
    ('footL', 'kneeL', (0, -0.225, 0)), ('footR', 'kneeR', (0, -0.225, 0))
]
P = []


# ── Paint ───────────────────────────────────────────────────────────────────

def coat(hi, base, lo, y0, y1, edge='#ffffff', edge_k=0.35, crease='#2a0a12', heat=None, ao_k=0.75):
    """Vertex paint: a three-tone gradient up the part (y0 low … y1 high),
    worn light on proud edges, dark where parts meet, and the fire's glow
    (`heat(v, n)` 0..1) on what faces it."""
    H, B, L, E, C, W = rgb(hi), rgb(base), rgb(lo), rgb(edge), rgb(crease), rgb('#ffb347')

    def f(v, n, tag, ao, curv):
        t = (v.y - y0) / max(1e-6, y1 - y0)
        c = mix(L, B, t * 2) if t < 0.5 else mix(B, H, t * 2 - 1)
        # A little sky on top faces, a little floor shade under
        c = mix(c, H, max(0, n.y) * 0.25)
        c = mix(c, L, max(0, -n.y) * 0.45)
        if curv > 0.12:
            c = mix(c, E, min(1, (curv - 0.12) * 1.5) * edge_k)
        c = mix(c, C, (1 - ao) ** 0.9 * ao_k)
        if heat:
            c = mix(c, W, heat(v, n))
        return c
    return f


def red(y0, y1, **k):
    return coat('#f04a26', '#d62c1c', '#981a1a', y0, y1, edge='#ff9a5c', **k)


def crimson(y0, y1, **k):
    return coat('#c22a20', '#a11a1c', '#6a1018', y0, y1, edge='#f0603c', **k)


def gold(y0, y1, **k):
    return coat('#ffd061', '#f5a42c', '#c4661c', y0, y1, edge='#fff0b0', edge_k=0.55, crease='#5a1e10', **k)


def dark(y0, y1, **k):
    return coat('#5b4350', '#40303c', '#271c28', y0, y1, edge='#8d6c74', **k)


def bronze(y0, y1, **k):
    return coat('#a87350', '#7d523e', '#4e3230', y0, y1, edge='#e0a878', **k)


def flame(stops):
    def f(v, n, tag, ao, curv):
        return ramp(stops, tag)
    return f


FIRE_OUT = [(0, '#ffb52e'), (0.3, '#ff8a1f'), (0.65, '#f4581a'), (1, '#d92f14')]
FIRE_MID = [(0, '#ffe36a'), (0.35, '#ffbf34'), (0.7, '#ff8d20'), (1, '#f2601a')]
FIRE_IN = [(0, '#fff6b8'), (0.45, '#ffe25e'), (0.8, '#ffba30'), (1, '#ff9524')]


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Head ────────────────────────────────────────────────────────────────────

HC = Vector((0, 0.185, 0.0))     # the skull's middle, in head space
HR = (0.228, 0.226, 0.226)


def helm_at(d, grow=0.0):
    """The helmet's skin along direction d: a rounded box-ish egg with a jaw."""
    d = d.normalized()
    n = 2.35
    rx, ry, rz = (r + grow for r in HR)
    jaw = max(0, -d.y)
    rx *= 1 - 0.16 * jaw ** 1.6
    rz *= 1 - 0.05 * jaw
    r = (abs(d.x / rx) ** n + abs(d.y / ry) ** n + abs(d.z / rz) ** n) ** (-1 / n)
    return d * r


def helmet():
    # The face opening, seen from the front (relative to the skull's middle)
    half = [(0, 0.075), (0.09, 0.085), (0.158, 0.09), (0.178, 0.03), (0.17, -0.052), (0.092, -0.082), (0.086, -0.15), (0.0, -0.165)]
    out = curve(half + [(-x, y) for x, y in half[-2:0:-1]], 0.042)
    dirs = []
    for q in out:
        # Lift the outline onto the skin: march z until the skin's (x, y) fits
        z = 0.2
        for _ in range(30):
            s = helm_at(Vector((q.x, q.y, z)))
            z = max(0.02, z + (s.z - z) * 0.6 + ((s.x - q.x) * q.x + (s.y - q.y) * q.y) * 2)
        dirs.append(Vector((q.x, q.y, z)).normalized())
    n = len(dirs)
    cent = Vector((0, -0.05, 1)).normalized()
    rear = -cent
    rings_ = []
    # Lip: from inside the opening, out over a rounded edge
    for grow, pull in ((-0.05, 0.0), (-0.012, 0.0), (-0.002, 0.012), (0.0, 0.03)):
        rings_.append([helm_at(d.slerp(rear, pull * 0.6), grow) for d in dirs])
    steps = 10
    a0 = math.atan2(dirs[0].x, dirs[0].y)
    del a0
    for i in range(1, steps + 1):
        t = i / (steps + 1)
        row = []
        for d in dirs:
            ang = cent.angle(d)
            az = (d - cent * d.dot(cent)).normalized()
            a = ang + (math.pi - ang) * (0.03 + 0.97 * t)
            row.append(helm_at(cent * math.cos(a) + az * math.sin(a)))
        rings_.append(row)
    V, F = loft(rings_, False, True)
    V[-1] = helm_at(rear)
    heat = lambda v, nr: 0.55 * max(0, (v.y - 0.27) / 0.16) * max(0, nr.y)  # noqa: E731
    shade = red(-0.04, 0.42, heat=heat)
    lip = 3 * n

    def paint(v, nr, tag, ao, curv):
        return ramp([(0, '#e8842c'), (1, '#ffb648')], (v.y - 0.02) / 0.25) if tag > 0.5 else shade(v, nr, tag, ao, curv)
    tags = [1.0 if i < lip else 0.0 for i in range(len(V))]
    p = add('helmet', 'head', ([v + HC for v in V], F, tags), paint, sharp=50)
    return p


HELM = helmet()


def helm_front(x, y):
    """The helmet's front skin at (x, y) in head space: exact, not the facets."""
    X, Y = x - HC.x, y - HC.y
    lo, hi = 0.0, 0.3
    for _ in range(26):
        z = (lo + hi) / 2
        d = Vector((X, Y, z))
        if d.length < helm_at(d).length:
            lo = z
        else:
            hi = z
    return lo + HC.z


# The face: a dark mask behind the opening, a ridge down its middle
V, F = ellipsoid(0.19, 0.192, 0.196, 20, 12)
for v in V:
    if v.z > 0:
        v.z += 0.014 * math.exp(-(v.x / 0.022) ** 2) * (1 if v.y < 0.03 else 0.4)
        if v.y < -0.04:
            v.z += 0.012 * math.exp(-(v.x / 0.06) ** 4)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.002)) for v in V], F), coat('#3a2632', '#241823', '#150d16', 0.0, 0.36, edge='#5a3b48', edge_k=0.6), outline=False)
face = onto(FACE)


def head_parts(sd, t):
    # Eyes: hard, angry wedges, lit
    e = [(0.030, 0.158), (0.075, 0.137), (0.128, 0.152), (0.152, 0.196), (0.140, 0.226), (0.082, 0.196)]
    V, F = plate(curve([(sd * x, y) for x, y in e], 0.02), face, h=0.012, depth=0.012, bevel=0.005, grid=0.022)
    c = Vector((sd * 0.098, 0.178))

    def eye(v, n, tag, ao, curv):
        return ramp([(0, '#fffbd0'), (0.45, '#fff08a'), (0.8, '#ffd52e'), (1, '#ffae1c')], (Vector((v.x, v.y)) - c).length / 0.068)
    add(f'eye{t}', 'head', (V, F), eye, glow=True, outline=False)
    # Cheek guards over the helmet's jaw, from the ear to the chin
    g = [(0.094, 0.098), (0.160, 0.130), (0.178, 0.118), (0.172, 0.060), (0.140, 0.010), (0.094, 0.004)]
    add(f'cheek{t}', 'head', plate(curve([(sd * x, y) for x, y in g], 0.034), helm_front, h=0.013, depth=0.02, bevel=0.007, grid=0.035), red(-0.02, 0.15), hull=0.5)
    # Ear discs: a gold ring, a lit dome in it
    m = trs((sd * 0.214, 0.180, -0.012), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.0, -0.02), (0.078, -0.02), (0.080, 0.022), (0.070, 0.036), (0.052, 0.036), (0.046, 0.026)], 18, 0.006), gold(0.1, 0.26)).xf(m)
    add(f'earcap{t}', 'head', lathe([(0.0, 0.0), (0.040, 0.012), (0.038, 0.032), (0.022, 0.044), (0.0, 0.047)], 12, 0.007), coat('#ff9a3c', '#ee6a24', '#b83a1a', 0.14, 0.22, edge='#ffd48a'), outline=False).xf(m)


both(head_parts)

# Chin guard
add('chin', 'head', plate(curve([(-0.05, 0.062), (0.05, 0.062), (0.066, 0.034), (0.052, -0.008), (-0.052, -0.008), (-0.066, 0.034)], 0.026), lambda x, y: 0.196 - 2.2 * x * x + 0.35 * min(0, y - 0.03), h=0.018, depth=0.05, bevel=0.008, grid=0.04), gold(-0.02, 0.07))


# The crest: a gold V along the brow that sweeps up into two horns
def brow(x, y):
    return 0.226 - 2.5 * x * x - 0.75 * max(0, y - 0.27) - 0.9 * max(0, y - 0.38) * (1 - min(1, abs(x) / 0.2))


c = [(0, 0.196), (0.075, 0.228), (0.150, 0.250), (0.214, 0.262, 's'), (0.276, 0.330, 's'), (0.304, 0.425, 's'), (0.292, 0.560),
     (0.236, 0.455, 's'), (0.182, 0.388, 's'), (0.112, 0.340, 's'), (0.060, 0.334), (0, 0.300)]
CREST = add('crest', 'head', plate(curve(c + [(-q[0], *q[1:]) for q in c[-2:0:-1]], 0.034), brow, h=0.020, depth=0.030, bevel=0.010, grid=0.09, back=True), gold(0.2, 0.54, heat=lambda v, n: 0.3 * max(0, (v.y - 0.36) / 0.15)))


def gem():
    # A long ruby, cut in facets round a ridge
    o = [(0, 0.160), (0.056, 0.300), (0.034, 0.375), (0, 0.445), (-0.034, 0.375), (-0.056, 0.300)]
    at = lambda y: 0.232 - 0.36 * max(0, y - 0.25)  # noqa: E731
    V = [Vector((x, y, at(y) - 0.030)) for x, y in o] + [Vector((x * 1.04, 0.3 + (y - 0.3) * 1.03, at(y) + 0.024)) for x, y in o]
    V += [Vector((x * 0.42, 0.3 + (y - 0.3) * 0.55, at(y) + 0.060)) for x, y in o]
    F = []
    for a, b in ((0, 6), (6, 12)):
        F += [(a + i, a + (i + 1) % 6, b + (i + 1) % 6, b + i) for i in range(6)]
    F += [(12, 13, 17), (13, 14, 16, 17), (14, 15, 16)]
    # Each facet its own tone: split the faces so the paint is flat on each
    VV, FF, T = [], [], []
    tone = [0.55, 0.75, 0.95, 1.0, 0.6, 0.35, 0.45, 0.65, 1.0, 0.85, 0.5, 0.25, 0.62, 0.8, 0.95]
    for f, k in zip(F, tone):
        FF.append(tuple(range(len(VV), len(VV) + len(f))))
        VV += [V[i] for i in f]
        T += [k] * len(f)
    return VV, FF, T


GEM = gem()

# ── The burning hair ────────────────────────────────────────────────────────
hair = []


def lick(name, x, z, length, width, lean=0.0, back=0.0, bend=0.1, phase=0.0, curl=0.0, kind=FIRE_OUT, y=0.31, yaw=0.0, outline=True, flat=0.72):
    s = Vector((math.cos(yaw), 0, -math.sin(yaw)))
    V, F, T = tongue(Vector((x, y, z)), (lean, 1, back), s, length * 0.84, width, bend, phase, flat, curl=curl)
    hair.append(add(name, 'head', (V, F, T), flame(kind), glow=True, outline=outline, hull=0.62, thin=0.010))


# The bed they rise from: a cap of fire over the top and the back of the helmet
V, F = ellipsoid(0.206, 0.140, 0.206, 24, 8)
add('hairbed', 'head', (V, F), lambda v, n, tag, ao, curv: ramp([(0, '#ff8a1f'), (0.45, '#ffb52e'), (1, '#ffd84e')], (v.y - 0.24) / 0.15), glow=True, hull=0.4).xf(trs((0, 0.300, -0.050), (-0.42, 0, 0), (0.97, 1.12, 1.03)))

# Behind: the tall silhouette
lick('hairA1', -0.140, -0.050, 0.370, 0.082, -0.30, -0.12, 0.10, 0.4, -0.10)
lick('hairA2', -0.080, -0.070, 0.520, 0.098, -0.16, -0.10, 0.09, 2.6, 0.05)
lick('hairA3', 0.005, -0.060, 0.650, 0.112, 0.02, -0.08, 0.075, 0.2, -0.05)
lick('hairA4', 0.090, -0.070, 0.540, 0.098, 0.17, -0.10, 0.09, 3.4, -0.03)
lick('hairA5', 0.145, -0.050, 0.385, 0.080, 0.32, -0.12, 0.10, 2.8, 0.10)
lick('hairA6', -0.150, -0.110, 0.300, 0.070, -0.62, -0.42, 0.12, 0.6, -0.16)
lick('hairA7', 0.150, -0.110, 0.315, 0.070, 0.62, -0.42, 0.12, 2.6, 0.16)
# Middle
lick('hairB1', -0.105, 0.020, 0.325, 0.070, -0.20, 0.0, 0.10, 0.5, -0.05, FIRE_MID)
lick('hairB2', -0.040, 0.026, 0.445, 0.080, -0.05, -0.03, 0.09, 2.9, 0.05, FIRE_MID)
lick('hairB3', 0.050, 0.026, 0.395, 0.078, 0.08, -0.03, 0.09, 0.4, -0.03, FIRE_MID)
lick('hairB4', 0.112, 0.020, 0.300, 0.066, 0.22, 0.0, 0.10, 2.7, 0.06, FIRE_MID)
# In front: the hot core
lick('hairC1', -0.075, 0.080, 0.215, 0.052, -0.12, -0.04, 0.10, 2.8, 0.0, FIRE_IN, outline=False)
lick('hairC2', -0.012, 0.088, 0.290, 0.058, 0.0, -0.08, 0.10, 0.4, 0.0, FIRE_IN, outline=False)
lick('hairC3', 0.070, 0.082, 0.230, 0.052, 0.10, -0.04, 0.10, 0.5, 0.0, FIRE_IN, outline=False)
# The nape: it burns down the back of the helmet
lick('hairD1', -0.110, -0.110, 0.370, 0.086, -0.26, -0.50, 0.10, 0.6, 0.0, FIRE_OUT, 0.27)
lick('hairD2', 0.000, -0.130, 0.470, 0.104, 0.0, -0.46, 0.08, 2.9, 0.0, FIRE_OUT, 0.26)
lick('hairD3', 0.112, -0.110, 0.360, 0.086, 0.28, -0.50, 0.10, 2.6, 0.0, FIRE_OUT, 0.27)
lick('hairD4', -0.060, -0.165, 0.270, 0.070, -0.14, -1.05, 0.10, 0.4, 0.0, FIRE_MID, 0.21)
lick('hairD5', 0.062, -0.165, 0.280, 0.070, 0.14, -1.05, 0.10, 2.8, 0.0, FIRE_MID, 0.21)

add('gem', 'head', GEM, lambda v, n, tag, ao, curv: ramp([(0, '#7a0f1c'), (0.5, '#c81f22'), (0.8, '#ef3f2a'), (1, '#ff8a5a')], tag), sharp=5, hull=1.0)

# He is all head: grow it about the neck
for q in P:
    q.xf(trs(s=(1.13, 1.13, 1.13)))

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.185), (0.074, 0.212), (0.064, 0.222), (0.074, 0.232), (0.070, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.100, 0.080, 0.0), (-0.098, 0.128, 0.104, 0.0), (-0.070, 0.152, 0.120, 0.004), (-0.030, 0.176, 0.134, 0.008), (0.020, 0.199, 0.148, 0.012),
     (0.070, 0.214, 0.156, 0.012), (0.115, 0.212, 0.152, 0.008), (0.152, 0.188, 0.136, 0.002), (0.178, 0.150, 0.114, 0.0), (0.192, 0.106, 0.090, 0.0)]
CHEST = add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.5, 24) for y, rx, rz, cz in T]), red(-0.1, 0.19), sharp=60)


def spline(rows, k=5):
    out = []
    for i in range(len(rows) - 1):
        a, b, c_, d = rows[max(0, i - 1)], rows[i], rows[i + 1], rows[min(len(rows) - 1, i + 2)]
        for j in range(k):
            t = j / k
            out.append(tuple(0.5 * (2 * q + (r_ - p) * t + (2 * p - 5 * q + 4 * r_ - s_) * t * t + (3 * q - p - 3 * r_ + s_) * t ** 3) for p, q, r_, s_ in zip(a, b, c_, d)))
    return out + [rows[-1]]


front = onto(Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(T)]), None), fallback=0.05)
add('collar', 'chest', lathe([(0.080, 0.160), (0.128, 0.172), (0.124, 0.198), (0.094, 0.212), (0.080, 0.200)], 24, 0.006, sz=0.88, cap=False), crimson(0.16, 0.22))


def pec(sd, t):
    o = [(0.012, 0.142), (0.090, 0.146), (0.158, 0.118), (0.170, 0.062), (0.112, 0.034), (0.062, 0.058), (0.012, 0.058)]
    add(f'pec{t}', 'chest', plate(curve([(sd * x, y) for x, y in o], 0.03), front, h=0.013, depth=0.015, bevel=0.007, grid=0.04), red(0.0, 0.16), hull=0.5)


both(pec)
# The gold belt: down from the ribs, up and over the buckle
b = [(0.186, -0.040), (0.108, -0.018), (0.070, 0.044), (0, 0.044)]
w = [(0, 0.012), (0.052, 0.012), (0.090, -0.050), (0.170, -0.076)]
add('belt', 'chest', plate(curve(b + [(-x, y) for x, y in b[-2::-1]] + [(-x, y) for x, y in w[:0:-1]] + w, 0.028), front, h=0.018, depth=0.02, bevel=0.007, grid=0), gold(-0.08, 0.05), hull=0.6)
add('buckle', 'chest', plate(curve([(-0.034, 0.004), (0.034, 0.004), (0.062, -0.038), (0.034, -0.082), (-0.034, -0.082), (-0.062, -0.038)], 0.03), lambda x, y: 0.140 + 0.25 * (y + 0.04) - 1.2 * x * x, h=0.026, depth=0.05, bevel=0.012, grid=0.04, dome=0.005), gold(-0.09, 0.01))


def blaze(sd, t):
    # Shoulders on fire, as his head is: licks that lean out and back, so an arm
    # thrown overhead passes in front of them
    V, F = ellipsoid(0.094, 0.066, 0.088, 12, 5)
    add(f'embers{t}', 'chest', (V, F), lambda v, n, tag, ao, curv: ramp([(0, '#ff8a1f'), (0.45, '#ffb52e'), (1, '#ffd84e')], (v.y - 0.05) / 0.12), glow=True, hull=0.4).xf(trs((sd * 0.262, 0.105, -0.040), (-0.20, 0, -sd * 0.45)))
    for i, (x, y, z, length, width, lean, back, phase, curl, kind) in enumerate((
            (0.268, 0.105, -0.062, 0.440, 0.080, 0.30, -0.26, 0.4, 0.06, FIRE_OUT),
            (0.322, 0.090, -0.050, 0.330, 0.066, 0.66, -0.22, 2.7, 0.12, FIRE_OUT),
            (0.212, 0.120, -0.070, 0.300, 0.062, 0.02, -0.34, 2.9, -0.06, FIRE_OUT),
            (0.286, 0.090, -0.112, 0.300, 0.066, 0.42, -0.78, 0.6, 0.06, FIRE_OUT),
            (0.284, 0.112, -0.008, 0.270, 0.058, 0.38, -0.10, 0.5, 0.05, FIRE_MID),
            (0.264, 0.112, 0.022, 0.160, 0.042, 0.20, -0.02, 0.4, 0.0, FIRE_IN))):
        geo = tongue(Vector((sd * x, y, z)), (sd * lean, 1, back), Vector((1, 0, 0)), length * 0.84, width, 0.10, phase + (0 if sd > 0 else math.pi), 0.72, curl=sd * curl)
        add(f'blaze{i}{t}', 'chest', geo, flame(kind), glow=True, outline=kind is not FIRE_IN, hull=0.62, thin=0.010)


both(blaze)

# His back: a burner pack with three lit slits
add('pack', 'chest', rbox(0.200, 0.185, 0.070, 0.022), crimson(-0.04, 0.14)).xf(trs((0, 0.050, -0.158), (0.10, 0, 0)))
for i in range(3):
    add(f'slit{i}', 'chest', rbox(0.116 - 0.014 * i, 0.018, 0.02, 0.006, 1), lambda v, n, tag, ao, curv: ramp([(0, '#fff0a0'), (1, '#ff9a24')], abs(v.x) / 0.06), glow=True, outline=False).xf(trs((0, 0.050, -0.158), (0.10, 0, 0)) @ trs((0, 0.046 - 0.044 * i, -0.031)))

# Waist: ribbed dark bellows, then the hips
add('waist', 'spine', lathe([(0.0, -0.080), (0.100, -0.080), (0.105, -0.040), (0.091, -0.030), (0.105, -0.018), (0.108, 0.022), (0.094, 0.032), (0.108, 0.044), (0.110, 0.095), (0.0, 0.100)], 18, 0.004, sz=0.86), dark(-0.08, 0.1), sharp=60)
H = [(0.072, 0.106, 0.090), (0.066, 0.132, 0.110), (0.044, 0.152, 0.124), (0.008, 0.158, 0.128), (-0.030, 0.142, 0.122), (-0.064, 0.100, 0.108), (-0.090, 0.060, 0.086), (-0.100, 0.030, 0.050)]
PELVIS = add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 24) for y, rx, rz in H]), red(-0.1, 0.08), sharp=60)
add('codpiece', 'hips', plate(curve([(-0.052, 0.048), (0.052, 0.048), (0.066, 0.010), (0.026, -0.076), (-0.026, -0.076), (-0.066, 0.010)], 0.03), onto(PELVIS, fallback=0.07), h=0.013, depth=0.02, bevel=0.007, grid=0.04), crimson(-0.08, 0.06), hull=0.5)

# ── Arms ────────────────────────────────────────────────────────────────────


def upper(sd, t):
    add(f'ball{t}', f'shoulder{t}', ellipsoid(0.074, 0.074, 0.074, 14, 9), dark(-0.08, 0.08))
    add(f'arm{t}', f'shoulder{t}', lathe([(0.0, -0.02), (0.056, -0.03), (0.056, -0.088), (0.048, -0.096), (0.056, -0.104), (0.053, -0.215), (0.0, -0.225)], 13, 0.005), dark(-0.22, 0.0), hull=0.6)


both(upper)


def gaunt(t, prof, sq=2.0, segs=20):
    return add(f'gauntlet{t}', f'elbow{t}', lathe(prof, segs, 0.007, n=sq), red(-0.24, 0.02), sharp=45)


# L: the fist. A red barrel, a double gold cuff, a hand of blocks
gaunt('L', [(0.0, 0.032), (0.070, 0.032), (0.084, 0.012), (0.098, -0.060), (0.112, -0.150), (0.112, -0.170)])
add('elbowringL', 'elbowL', lathe([(0.042, 0.052), (0.074, 0.050), (0.081, 0.042), (0.081, 0.012)], 18, 0.005, cap=False), crimson(-0.01, 0.05), hull=0.5)
add('cuffL', 'elbowL', lathe([(0.0, -0.142), (0.121, -0.142), (0.128, -0.156), (0.128, -0.178), (0.119, -0.187), (0.131, -0.196), (0.132, -0.228), (0.120, -0.237), (0.092, -0.237), (0.090, -0.222), (0.0, -0.222)], 18, 0.004), gold(-0.24, -0.14), sharp=45)
add('palmL', 'elbowL', rbox(0.120, 0.110, 0.166, 0.028), dark(-0.34, -0.22), hull=0.5).xf(trs((-0.004, -0.272, 0)))
for i in range(4):
    z = (i - 1.5) * 0.045
    k = (0.94, 1.0, 1.0, 0.90)[i]
    # Knuckle block, then the finger folded back under the palm
    add(f'knuckle{i}', 'elbowL', rbox(0.112 * k, 0.058, 0.043, 0.015), red(-0.38, -0.29), hull=0.5).xf(trs((-0.010, -0.336, z), (0, 0, 0.10)))
    add(f'finger{i}', 'elbowL', rbox(0.052, 0.096 * k, 0.041, 0.016), red(-0.36, -0.24), hull=0.5).xf(trs((0.058, -0.300, z), (0, 0, -0.10)))
add('thumb1', 'elbowL', rbox(0.056, 0.086, 0.046, 0.018), red(-0.32, -0.22), hull=0.5).xf(trs((0.020, -0.270, 0.098), (0.10, 0, 0.55)))
add('thumb2', 'elbowL', rbox(0.050, 0.070, 0.042, 0.017), red(-0.34, -0.25), hull=0.5).xf(trs((0.066, -0.312, 0.092), (0.10, 0, 0.15)))

for q in P:
    if q.name in ('palmL', 'thumb1', 'thumb2') or q.name.startswith(('knuckle', 'finger')):
        q.xf(trs((0, -0.225, 0)) @ trs(s=(1.22, 1.16, 1.22)) @ trs((0, 0.225, 0)))

# R: the flame cannon. A gold collar, a fat red barrel, a bronze muzzle
gaunt('R', [(0.0, 0.030), (0.068, 0.030), (0.086, 0.010), (0.108, -0.050), (0.120, -0.110), (0.122, -0.216), (0.112, -0.230), (0.0, -0.230)])
add('elbowringR', 'elbowR', lathe([(0.042, 0.050), (0.073, 0.048), (0.080, 0.040), (0.080, 0.010)], 18, 0.005, cap=False), crimson(-0.01, 0.05), hull=0.5)
add('cuffR', 'elbowR', lathe([(0.100, -0.046), (0.114, -0.040), (0.124, -0.056), (0.127, -0.084), (0.118, -0.094), (0.100, -0.094)], 20, 0.005, cap=False), gold(-0.1, -0.03), hull=0.5)
add('muzzleR', 'elbowR', lathe([(0.0, -0.214), (0.116, -0.214), (0.124, -0.224), (0.122, -0.262), (0.114, -0.270), (0.130, -0.312), (0.133, -0.350), (0.124, -0.362), (0.106, -0.362), (0.096, -0.350), (0.090, -0.292), (0.0, -0.290)], 20, 0.005), bronze(-0.36, -0.21, heat=lambda v, n: 0.7 if math.hypot(v.x, v.z) < 0.104 and v.y < -0.29 else 0.0), sharp=45)
add('panelR', 'elbowR', rbox(0.030, 0.128, 0.086, 0.010), crimson(-0.22, -0.09), hull=0.5).xf(trs((0.120, -0.158, 0)))
add('panelL', 'elbowL', rbox(0.026, 0.086, 0.070, 0.009), crimson(-0.14, -0.04), hull=0.5).xf(trs((-0.098, -0.080, 0), (0, 0, -0.13)))
add('emberR', 'elbowR', ellipsoid(0.088, 0.034, 0.088, 16, 8), lambda v, n, tag, ao, curv: ramp([(0, '#fffbd2'), (0.6, '#ffe05a'), (1, '#ff9d22')], math.hypot(v.x, v.z) / 0.088), glow=True, outline=False).xf(trs((0, -0.300, 0)))
# (The fire out of it is no sculpt: it burns, src/game/fx/muzzleFire.ts. Ten numbers:
# the bone, where, how wide, which way, how far, how many puffs)
EXTRA = {'fires': [7, 0, -0.318, 0, 0.082, 0, -1, 0, 0.5, 80]}

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee = f'hip{t}', f'knee{t}'
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 14, 8), dark(-0.07, 0.07), hull=0.5)
    add(f'thigh{t}', hip, lathe([(0.0, -0.01), (0.066, -0.02), (0.067, -0.085), (0.058, -0.094), (0.066, -0.103), (0.060, -0.235), (0.0, -0.24)], 13, 0.005), dark(-0.24, 0.0), hull=0.6)
    shin = add(f'shin{t}', knee, lathe([(0.0, -0.004), (0.074, -0.004), (0.080, 0.012), (0.092, 0.010), (0.096, -0.010), (0.090, -0.034), (0.088, -0.100), (0.097, -0.170), (0.099, -0.235), (0.0, -0.240)], 16, 0.006, sz=1.03), red(-0.24, 0.02), sharp=45)
    del shin
    # Knee guard
    o = [(-0.036, 0.062), (0.036, 0.062), (0.060, 0.018), (0.042, -0.052), (0, -0.078), (-0.042, -0.052), (-0.060, 0.018)]
    add(f'kneecap{t}', knee, plate(curve(o, 0.03), lambda x, y: 0.092 - 4.2 * x * x + 0.06 * y, h=0.024, depth=0.036, bevel=0.010, grid=0.04, dome=0.004), gold(-0.08, 0.07), hull=0.6)
    # Ankle disc on the outside
    add(f'disc{t}', knee, lathe([(0.0, -0.02), (0.044, -0.02), (0.044, 0.012), (0.034, 0.020), (0.028, 0.014), (0.0, 0.018)], 14, 0.005), gold(-0.17, -0.08), hull=0.6).xf(trs((sd * 0.088, -0.122, -0.006), (0, 0, -sd * math.pi / 2)))

    # Foot: a big rounded boot on a dark sole, a separate toe cap. Drawn from
    # the knee, hung on the ankle
    foot, A = f'foot{t}', 0.225
    down = Matrix.Translation((0, A, 0))
    def cut(z, rx, top, bot, grow=0.0, n=2.5, segs=16):
        cy, ry = (top + bot) / 2, (top - bot) / 2
        out = []
        for j in range(segs):
            x, y = sup(TAU * j / segs, rx + grow, ry + grow, n)
            out.append((x, max(bot - grow * 0.2, cy + y), z))
        return out
    B = -0.309
    S = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.100, -0.180), (0.100, 0.101, -0.196), (0.128, 0.099, -0.206)]
    add(f'boot{t}', foot, loft([cut(z, rx, top, B) for z, rx, top in S]), red(A - 0.31, A - 0.18), sharp=60).xf(down)
    Q = [(0.082, 0.092, -0.200), (0.084, 0.103, -0.188), (0.094, 0.105, -0.186), (0.130, 0.103, -0.194), (0.168, 0.092, -0.210), (0.196, 0.070, -0.232), (0.212, 0.044, -0.254), (0.217, 0.018, -0.274)]
    add(f'toe{t}', foot, loft([cut(z, rx, top, B - 0.001, 0.004) for z, rx, top in Q]), coat('#ff6a34', '#de3420', '#9c1c1a', A - 0.31, A - 0.19, edge='#ffb27a'), sharp=50).xf(down)
    sole = [(0.050, -0.120, 's'), (0.108, -0.095, 's'), (0.108, 0.030, 's'), (0.112, 0.130, 's'), (0.084, 0.228, 's')]
    o = curve([(x, z, 's') for x, z, _ in sole] + [(-x, z, 's') for x, z, _ in sole[::-1]], 0.052)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n = len(o)
    c0 = len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), dark(A - 0.34, A - 0.30))


both(leg)

TORSO = {'hips', 'spine', 'chest'}
SC = finish(P, BONES, 'BlazeMaster', lambda b: 'torso' if b in TORSO else b)
tris = sum(sum(len(f) - 2 for f in p.faces) for p in P)
print('pieces', len(P), 'triangles', tris)
top = sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:16]
print(top)
