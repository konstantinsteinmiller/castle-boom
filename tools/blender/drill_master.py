"""
The Drill Master, sculpted after promotion/hero/drill-master.jpeg (roadmap
#3d-drill): a miner and his machine at once. Worn brass armour with rivets in
it over dark steel, a miner's helmet with a riveted band, a headlamp and a
drill for a crest, angry amber eyes over a steel mask, shoulder pads with
hazard stripes and spikes, a gear on his chest round a glowing heart, leather
boots, and for each hand a big threaded drill, hot at the tip.
Same skeleton as every Master, so every pose moves him; three bones of his own
turn all the time (the drills).

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/drill_master.py').read(), 'drill', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "DrillMaster" (and touches no other); `export_sculpt.py`
reads the scene, hand edits included (hand it this script's ORDER and EXTRA).
`L` is x < 0.
"""
import sys
import importlib
import math
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit
importlib.reload(sculpt_kit)
import master_parts
importlib.reload(master_parts)
from mathutils import noise
from sculpt_kit import *  # noqa: E402,F403
from master_parts import *  # noqa: E402,F403

P = []
HEAD = 1.13
CREST = (0, 0.385 * HEAD, -0.020 * HEAD)     # the crest drill's foot, in head space
SPUN = [('crest', 'head', CREST), ('bitL', 'elbowL', (0, 0, 0)), ('bitR', 'elbowR', (0, 0, 0))]
ORDER = [b[0] for b in BONES] + [b[0] for b in SPUN]
EXTRA = {'light': [1.30, 1.28, 1.24], 'spin': [3, *CREST, 0, 1, 0, 3.5, 5, 0, 0, 0, 0, 1, 0, 11, 7, 0, 0, 0, 0, 1, 0, 11]}


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

def sheen(base, light, k):
    """Painted light from the upper left in front, a hard edge to it."""
    W = rgb(light)

    def f(v, n, tag, ao, curv):
        c = base(v, n, tag, ao, curv)
        s = 0.60 * n.y - 0.42 * n.x + 0.48 * n.z
        return mix(c, W, k * max(0, min(1, (s - 0.70) * 4.5)) * ao)
    return f


def brass(y0, y1, **k):
    """Worn brass: browner in blotches, bare on the edges."""
    A, B = sheen(coat('#ffcb4e', '#dd9a24', '#80480e', y0, y1, edge='#fff0b4', edge_k=0.75, crease='#2a1404', **k), '#ffe896', 0.55), rgb('#8a5216')

    def f(v, n, tag, ao, curv):
        q = noise.noise(v * 17.0) + 0.5 * noise.noise(v * 41.0)
        return mix(A(v, n, tag, ao, curv), B, 0.55 * max(0, min(1, (q - 0.16) * 2.6)))
    return f


def gun(y0, y1, **k):
    return sheen(coat('#747a86', '#484d57', '#1d1f25', y0, y1, edge='#c4cad4', edge_k=0.7, crease='#0a0b0e', **k), '#c0c5cf', 0.5)


def leather(y0, y1, **k):
    return sheen(coat('#80563a', '#563722', '#28170d', y0, y1, edge='#c09468', edge_k=0.55, crease='#120904', **k), '#a87c54', 0.4)


def dark(y0, y1, **k):
    return coat('#3c3f47', '#25272d', '#101114', y0, y1, edge='#80858f', edge_k=0.5, crease='#060607', **k)


def steel(y0, y1, **k):
    return sheen(coat('#c4c9d2', '#7f858f', '#3c4049', y0, y1, edge='#f4f7fa', edge_k=0.65, crease='#121317', **k), '#ffffff', 0.6)


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


# ── Shapes ──────────────────────────────────────────────────────────────────

def groove(name, bone, spots, w=0.0034, c='#5a300a'):
    """A panel's seam."""
    # (three points across: a seam is seen as a line only)
    V, F, T = tube_on(spots, w=w, proud=0.0036)
    n = len(spots)
    return add(name, bone, ([V[i * 5 + j] for i in range(n) for j in (0, 2, 4)],
                            [(i * 3 + j, i * 3 + j + 1, i * 3 + 4 + j, i * 3 + 3 + j) for i in range(n - 1) for j in range(2)]), flat(c), outline=False)


def glint(name, bone, spots, w=0.0080, c='#fff2bc'):
    """A hard, pale stroke of light, drawn out to a point at both ends."""
    V, F, T = tube_on(spots, w=w, proud=0.0042)
    n = len(spots)
    for i in range(n):
        k = math.sin(math.pi * (i + 0.35) / (n - 0.3)) ** 0.6
        for j in range(5):
            o = Vector(spots[i][0])
            V[i * 5 + j] = o.lerp(V[i * 5 + j], k) if j not in (0, 4) else o + (V[i * 5 + j] - o) * k
    return add(name, bone, ([V[i * 5 + j] for i in range(n) for j in (0, 2, 4)],
                            [(i * 3 + j, i * 3 + j + 1, i * 3 + 4 + j, i * 3 + 3 + j) for i in range(n - 1) for j in range(2)]), flat(c), outline=False)


def mirrored(o):
    return list(o) + [(-q[0], *q[1:]) for q in o[-2:0:-1]]


def turned(p, n):
    """Stand something modelled along +y at p, its top along n."""
    q = Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
    return Matrix.Translation(Vector(p)) @ q


def bolt(r):
    return lathe([(r * 1.05, -r * 0.4), (r * 0.72, r * 0.62)], 5, 0, cap=False)


def bolts(name, bone, spots, r=0.0105, paint=None):
    """Bolt heads on the skin: spots [(point, outward)…]."""
    G = []
    for p, n in spots:
        V, F = moved(bolt(r), turned(p, n))
        V.append(Vector(p) + Vector(n).normalized() * r * 0.80)
        G.append((V, F + [(10, 5 + j, 5 + (j + 1) % 5) for j in range(5)]))
    return add(name, bone, merge(G), paint or flat('#aab0ba'), outline=False)


def port_paint(r, m):
    """Steel on the rim, dark in the well (`m`: where it stands)."""
    A, B, I = steel(-9, 9), rgb('#15171b'), m.inverted()
    return lambda v, n, tag, ao, curv: B if math.hypot((I @ v).x, (I @ v).z) < r * 0.66 else A(v, n, tag, ao, curv)


def port(name, bone, m, r, rim=None):
    """A round fitting: a steel cup, a dark well, a boss in it."""
    add(f'{name}cup', bone, lathe([(r, -0.014), (r * 1.05, 0.006), (r * 0.86, 0.015), (r * 0.62, 0.003), (0.0, 0.002)], 11, 0, cap=False), rim or port_paint(r, m), sharp=40, hull=0.7).xf(m)
    add(f'{name}boss', bone, lathe([(r * 0.42, 0.002), (r * 0.36, 0.012), (0.0, 0.015)], 7, 0, cap=False), flat('#5a5f69'), outline=False).xf(m)


U = 0.225


def patch(name, o, h, paint, seg=0.17, depth=0.012, bevel=0.007, grid=0.20, **k):
    """A plate on the helmet, its outline drawn in (azimuth, elevation)."""
    V, F = plate(curve(o, seg), lambda x, y: 0.0, h=h / U, depth=depth / U, bevel=bevel / U, grid=grid)
    W = []
    for v in V:
        d = Vector((math.sin(v.x) * math.cos(v.y), math.sin(v.y), math.cos(v.x) * math.cos(v.y)))
        W.append(HC + helm_at(d, v.z * U))
    return add(name, 'head', (W, F), paint, sharp=k.pop('sharp', 40), **k)


def beam(stations):
    """A bar along stations (x, z, y low, y high, depth), its long edges bevelled."""
    R = []
    n = len(stations)
    for i, (x, z, y0, y1, d) in enumerate(stations):
        a, b = stations[max(0, i - 1)], stations[min(n - 1, i + 1)]
        t = Vector((b[0] - a[0], 0, b[1] - a[1])).normalized()
        out = Vector((-t.z, 0, t.x))
        if out.dot(Vector((x, 0, z + 0.05))) < 0:
            out = -out
        c = 0.007
        p = Vector((x, 0, z))
        R.append([p + out * q + Vector((0, y, 0)) for q, y in ((-d, y0), (-c, y0), (0, y0 + c), (0, y1 - c), (-c, y1), (-d, y1))])
    return loft(R)


def drill(y0, y1, r0, r1, turns, lo=0.0, hi=1.0, seg=14, depth=0.20, ease=1.0):
    """A threaded cone from (y0, radius r0) to (y1, r1): one ledge winding round
    it. `lo`..`hi`: only that part of its length. Tag 1 in the groove, -1 on
    the ledge's edge."""
    V, F, T = [], [], []
    prof = ((0.0, 1 - depth, 1.0), (0.20, 1.0, -1.0), (0.80, 1.0, 0.0))
    pitch = 1 / turns
    m0, m1 = -seg, math.ceil(turns * seg)
    for m in range(m0, m1 + 1):
        a = TAU * m / seg
        for f, k, tag in prof:
            t = (m / seg + f) * pitch
            c = max(lo, min(hi, t))
            r = (r0 + (r1 - r0) * c ** ease) * (k if c == t else 1 - depth)
            V.append(Vector((math.sin(a) * r, y0 + (y1 - y0) * c, math.cos(a) * r)))
            T.append(tag if c == t else 1.0)
    n = m1 - m0 + 1
    q = lambda i, j: i * 3 + j  # noqa: E731
    for i in range(n - 1):
        for j in range(2):
            F.append((q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)))
        if i + seg + 1 < n:
            F.append((q(i, 2), q(i + 1, 2), q(i + 1 + seg, 0), q(i + seg, 0)))
    return V, F, T


def bit_paint(y0, y1, heat=None):
    """Bright steel ledges, dark grooves; red heat from `heat` on to the tip."""
    G, H = rgb('#1c1f25'), rgb('#ff7a24')
    hi, mid, lo = rgb('#f2f5f8'), rgb('#aab0bb'), rgb('#5a606c')

    def f(v, n, tag, ao, curv):
        s = -0.45 * n.x + 0.45 * n.z + 0.35 * n.y
        c = mix(lo, mid, (s + 0.7) * 1.1) if s < 0.2 else mix(mid, hi, (s - 0.2) * 1.8)
        c = mix(c, G, 0.9 * tag) if tag > 0 else mix(c, rgb('#ffffff'), -0.55 * tag * max(0, min(1, s + 0.55)))
        if heat is not None:
            c = mix(c, H, 0.85 * max(0, min(1, (v.y - heat) / (y1 - heat))) ** 1.6)
        return c
    return f


# ── Head ────────────────────────────────────────────────────────────────────

half = [(0.0, 0.050), (0.080, 0.056), (0.158, 0.050), (0.170, -0.010), (0.150, -0.080), (0.090, -0.150), (0.0, -0.172)]
HG = helmet_geo(half, seg=0.044, steps=7)
SHELL, LOW = brass(0.10, 0.44), gun(-0.06, 0.26)
HELM = add('helmet', 'head', HG, lambda v, n, tag, ao, curv: rgb('#0e0c0a') if tag > 0.5 else (LOW if v.y < 0.30 else SHELL)(v, n, tag, ao, curv), sharp=50)
V, F = ellipsoid(0.188, 0.190, 0.190, 14, 7)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.0)) for v in V], F), coat('#26221f', '#171412', '#0b0908', 0.0, 0.36, edge_k=0.0), outline=False)
face = onto(FACE)


def spot(a, e, lift=0.0):
    p, n = on_helm(a, e)
    return p + n * lift, n


def girth(a, y):
    """The helmet's skin at height y (head space), bearing a: how far out."""
    lo, hi = -1.2, 1.4
    for _ in range(24):
        e = (lo + hi) / 2
        p = helm_at(Vector((math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))))
        lo, hi = (e, hi) if p.y < y - HC.y else (lo, e)
    return math.hypot(p.x, p.z)


# The helmet's band: riveted steel all round, standing out over the eyes
BY0, BY1 = 0.234, 0.306
N = 24
jut = lambda a: 0.020 + 0.020 * max(0, math.cos(a)) ** 1.5  # noqa: E731
R = []
for i in range(N):
    a = TAU * i / N
    row = []
    for out, y in ((-0.014, BY0), (1.0, BY0), (1.22, BY0 + 0.009), (1.10, BY1 - 0.010), (0.75, BY1), (-0.014, BY1 + 0.004)):
        r = girth(a, y) + (out if out < 0 else jut(a) * out)
        row.append(Vector((math.sin(a) * r, y, math.cos(a) * r)))
    R.append(row)
V = [p for r in R for p in r]
F = [(i * 6 + j, ((i + 1) % N) * 6 + j, ((i + 1) % N) * 6 + (j + 1) % 6, i * 6 + (j + 1) % 6) for i in range(N) for j in range(6)]
BAND = Skin(add('band', 'head', (V, F), steel(0.20, 0.33), sharp=36, hull=0.8))
bolts('bandbolts', 'head', [BAND.round(TAU * (i + 0.5) / 12, 0.268) for i in range(12)], 0.0115, flat('#e6e9ee'))
glint('bandshine', 'head', path(BAND.round, [(-0.52, 0.292), (-0.12, 0.292)], 0.10), w=0.0055, c='#ffffff')

# Seams over the dome, dents and rivets in it
for sd, t in ((-1, 'L'), (1, 'R')):
    q = lambda c, seg=0.18: path(lambda a, e: on_helm(sd * a, e), c, seg)  # noqa: E731,B023
    groove(f'seam{t}', 'head', q([(0.46, 0.58), (0.72, 0.86), (1.57, 0.98), (2.40, 0.86), (2.68, 0.58)]))
    groove(f'seamb{t}', 'head', q([(1.57, 0.56), (1.57, 0.94)]))
    groove(f'dent{t}', 'head', q([(1.0, 0.70), (1.22, 0.62)] if sd < 0 else [(1.96, 0.66), (2.12, 0.78), (2.26, 0.70)]), w=0.0055)
    bolts(f'domebolts{t}', 'head', [spot(sd * a, e, 0.001) for a, e in ((0.92, 0.58), (1.36, 0.66), (1.78, 0.66), (2.22, 0.60))], 0.0095, flat('#f0c04a'))
glint('shine1', 'head', path(on_helm, [(-0.70, 0.66), (-0.80, 0.90)], 0.10), w=0.0130)

# The headlamp: a brass housing, a bright ring, a burning glass
lm = trs((0, 0.352, helm_front(0, 0.352) + 0.030), (math.pi / 2 - 0.16, 0, 0))
add('lamphouse', 'head', lathe([(0.040, -0.075), (0.062, -0.050), (0.070, -0.010), (0.066, 0.012)], 14, 0, cap=False), brass(0.28, 0.42), sharp=40, hull=0.7).xf(lm)
add('lampring', 'head', lathe([(0.066, 0.000), (0.078, 0.002), (0.082, 0.016), (0.076, 0.030), (0.064, 0.032), (0.058, 0.018)], 16, 0, cap=False), steel(0.27, 0.44), sharp=40, hull=0.7).xf(lm)
LV = lathe([(0.061, 0.018), (0.048, 0.028), (0.026, 0.035), (0.0, 0.037)], 16, 0, cap=False)
lc = (lm @ Vector((0, 0.03, 0))) * HEAD
add('lens', 'head', LV, lambda v, n, tag, ao, curv: ramp([(0, '#ffffff'), (0.45, '#fff6c8'), (0.8, '#ffdc6a'), (1, '#f6a624')], (v - lc).length / 0.070), glow=True, outline=False).xf(lm)
bolts('lampbolts', 'head', [(lm @ Vector((math.sin(a) * 0.0795, 0.018, math.cos(a) * 0.0795)), lm.to_3x3() @ Vector((math.sin(a), 0.25, math.cos(a)))) for a in (TAU * (i + 0.5) / 6 for i in range(6))], 0.0075)

# The mask: a keel, planes falling away from it, a chin of its own
mask = lambda x, y: helm_front(0, max(y, 0.03)) + 0.022 - 0.46 * abs(x) - 0.22 * max(0, y - 0.085) - 0.35 * max(0, 0.05 - y)  # noqa: E731
o = [(0.0, 0.142), (0.020, 0.136), (0.052, 0.104), (0.122, 0.112), (0.126, 0.056), (0.086, 0.004), (0.042, -0.014), (0.0, -0.016)]
MASK = Skin(add('mask', 'head', plate(curve(mirrored(o), 0.034), mask, h=0.012, depth=0.07, bevel=0.007, grid=0.034), steel(-0.05, 0.17), sharp=22, hull=0.7))
o = [(0.0, 0.040), (0.032, 0.032), (0.046, -0.004), (0.028, -0.032), (0.0, -0.034)]
add('chin', 'head', plate(curve(mirrored(o), 0.03), lambda x, y: mask(x, y) + 0.004, h=0.016, depth=0.05, bevel=0.008, grid=0), steel(-0.07, 0.06), sharp=22, hull=0.6)


def head_parts(sd, t):
    # An angry eye: its lid falls to the nose
    e = [(0.026, 0.150), (0.030, 0.172), (0.136, 0.216), (0.146, 0.194), (0.132, 0.154), (0.092, 0.134), (0.048, 0.136)]
    add(f'eye{t}', 'head', plate(curve([(sd * x, y) for x, y in e], 0.026), lambda x, y: face(x, y) + 0.004, h=0.012, depth=0.012, bevel=0.005, grid=0.022),
        lambda v, n, tag, ao, curv: ramp([(0, '#fffbe6'), (0.40, '#fff0a0'), (0.72, '#ffb52a'), (1, '#f26a0a')], math.hypot((v.x - sd * 0.096) * 0.85, (v.y - 0.194) * 1.35) / 0.056), glow=True, outline=False)
    # Its brow, steel
    b = [(0.012, 0.176), (0.014, 0.196), (0.080, 0.240), (0.156, 0.240), (0.146, 0.226)]
    add(f'brow{t}', 'head', plate(curve([(sd * x, y) for x, y in b], 0.04), lambda x, y: face(x, min(y, 0.225)) + 0.010, h=0.018, depth=0.03, bevel=0.006, grid=0), dark(0.16, 0.25), sharp=30, outline=False)
    # A cheek guard from the ear to the mask
    patch(f'cheek{t}', [(sd * a, e_) for a, e_ in ((0.84, 0.06), (1.30, 0.22), (1.70, 0.16), (1.82, -0.40), (1.40, -0.80), (0.92, -0.86), (0.66, -0.80), (0.76, -0.36))], 0.014, steel(-0.06, 0.26), seg=0.26, grid=0.32, hull=0.7)
    bolts(f'cheekbolt{t}', 'head', [spot(sd * a, e_, 0.014) for a, e_ in ((0.98, -0.06), (0.92, -0.62), (1.56, -0.56))], 0.0085, flat('#e6e9ee'))
    groove(f'maskline{t}', 'head', path(lambda x, y: MASK.front(sd * x, y), [(0.054, 0.082), (0.100, 0.090)], 0.03), w=0.005, c='#2a2d34')
    groove(f'maskline2{t}', 'head', path(lambda x, y: MASK.front(sd * x, y), [(0.056, 0.060), (0.096, 0.064)], 0.03), w=0.005, c='#2a2d34')
    # Ears: a thick disc, a bright ring, a dark well, a hub
    m = trs((sd * 0.226, 0.158, -0.012), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.066, -0.03), (0.078, -0.012), (0.078, 0.024), (0.066, 0.036), (0.050, 0.036), (0.046, 0.020), (0.0, 0.016)], 16, 0, cap=False), steel(0.04, 0.26), sharp=36, hull=0.7).xf(m)
    add(f'well{t}', 'head', lathe([(0.045, 0.0215), (0.0, 0.0185)], 12, 0, cap=False), flat('#17181c'), outline=False).xf(m)
    add(f'earhub{t}', 'head', lathe([(0.026, 0.018), (0.024, 0.032), (0.0, 0.036)], 9, 0, cap=False), brass(0.12, 0.20), outline=False).xf(m)


both(head_parts)
# The back of the skull: a brass neck guard under the band
patch('nape', [(1.98, 0.20), (3.1416, 0.22), (4.3032, 0.20), (4.24, -0.52), (3.70, -0.72), (2.5832, -0.72), (2.04, -0.52)], 0.012, brass(-0.04, 0.30), seg=0.24, grid=0.30, hull=0.7)
bolts('napebolts', 'head', [spot(a, e, 0.012) for a in (2.20, 2.80, 3.4832, 4.0832) for e in (0.06, -0.46)], 0.0095, flat('#ffd66a'))
groove('napeseam', 'head', path(lambda a, e: spot(a, e, 0.012), [(3.1416, 0.16), (3.1416, -0.66)], 0.2))

# The crest's foot: a steel ring on the crown
add('crestfoot', 'head', lathe([(0.150, 0.352), (0.152, 0.376), (0.140, 0.392), (0.110, 0.398), (0.0, 0.398)], 18, 0, cap=False), gun(0.34, 0.42), sharp=40, hull=0.7).xf(trs((0, 0, -0.020)))
for q in P:
    q.xf(trs(s=(HEAD, HEAD, HEAD)))
# The crest: a drill, on a bone of its own
add('crestdrill', 'crest', drill(0.0, 0.385, 0.150, 0.004, 4.8, seg=18, depth=0.17), bit_paint(0.0, 0.385), sharp=32, hull=0.8)

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.170), (0.080, 0.204), (0.068, 0.214), (0.076, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.100, 0.088, 0.0), (-0.098, 0.128, 0.114, 0.0), (-0.070, 0.158, 0.138, 0.004), (-0.030, 0.188, 0.158, 0.008), (0.020, 0.210, 0.170, 0.012),
     (0.070, 0.220, 0.172, 0.012), (0.115, 0.214, 0.160, 0.008), (0.152, 0.188, 0.140, 0.002), (0.178, 0.150, 0.116, 0.0), (0.192, 0.106, 0.090, 0.0)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.3, 16) for y, rx, rz, cz in (T[0], T[1], T[3], T[5], T[7], T[9])]), dark(-0.14, 0.19), sharp=60)
FINE = Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.3, 96) for y, rx, rz, cz in spline(T)]), None)
front = onto(FINE, fallback=0.05)
SK = Skin(FINE)

# One round breastplate, its seams and dents, and a gear round his heart
o = [(0.0, 0.140), (0.080, 0.146, 's'), (0.150, 0.144), (0.192, 0.100), (0.202, 0.034), (0.184, -0.034), (0.136, -0.080), (0.070, -0.100), (0.0, -0.104)]
BREAST = Skin(add('breast', 'chest', plate(curve(mirrored(o), 0.048), front, h=0.026, depth=0.02, bevel=0.010, grid=0.044), brass(-0.12, 0.17), sharp=30, hull=0.8))
bolts('breastbolts', 'chest', [BREAST.front(sd * x, y) for sd in (-1, 1) for x, y in ((0.142, 0.122), (0.176, 0.070), (0.166, -0.024), (0.106, -0.072))], 0.0110, flat('#ffd66a'))
glint('breastshine', 'chest', path(BREAST.front, [(-0.080, 0.122), (-0.112, 0.108), (-0.134, 0.082)], 0.026), w=0.0095)
glint('breastshine2', 'chest', path(BREAST.front, [(-0.158, 0.044), (-0.158, 0.006)], 0.02), w=0.0060)
for sd, t in ((-1, 'L'), (1, 'R')):
    b = lambda x, y: BREAST.front(sd * x, y)  # noqa: E731,B023
    groove(f'breastseam{t}', 'chest', path(b, [(0.0, 0.118), (0.050, 0.116), (0.096, 0.072), (0.186, 0.052)], 0.04))
    groove(f'breastseamb{t}', 'chest', path(b, [(0.084, -0.022), (0.128, -0.044), (0.150, -0.060)], 0.04))
    groove(f'scratch{t}', 'chest', path(b, [(0.120, 0.034), (0.146, 0.016)] if sd > 0 else [(0.112, -0.012), (0.142, 0.002)], 0.03), w=0.0045, c='#fff0b0')
groove('keel', 'chest', path(BREAST.front, [(0.0, -0.072), (0.0, -0.092)], 0.03))
GY = 0.016
o = []
for i in range(9):
    for f, r in ((-0.27, 0.060), (-0.17, 0.081), (0.17, 0.081), (0.27, 0.060)):
        a = TAU * (i + f) / 9
        o.append((math.sin(a) * r, GY + math.cos(a) * r))
gz = lambda x, y: front(0, GY) + 0.020 - 0.25 * abs(x) ** 1.5  # noqa: E731
add('gear', 'chest', plate(curve(o, 0.05), gz, h=0.026, depth=0.03, bevel=0.006, grid=0.05), steel(-0.08, 0.11), sharp=30, hull=0.8)
gm = trs((0, GY, front(0, GY) + 0.044), (math.pi / 2, 0, 0))
add('heartring', 'chest', lathe([(0.046, -0.010), (0.046, 0.006), (0.038, 0.012), (0.033, 0.003)], 14, 0, cap=False), brass(-0.04, 0.07), sharp=40, hull=0.6).xf(gm)
hc = gm @ Vector((0, 0.008, 0))
add('heart', 'chest', lathe([(0.0355, 0.003), (0.024, 0.011), (0.0, 0.015)], 14, 0, cap=False), lambda v, n, tag, ao, curv: ramp([(0, '#ffffff'), (0.5, '#fff0a0'), (1, '#ff9a1e')], (v - hc).length / 0.036), glow=True, outline=False).xf(gm)

for i, (x, y, dx, dy) in enumerate(((-0.060, 0.074, 0.034, -0.012), (-0.120, 0.050, 0.020, 0.012), (0.056, -0.078, 0.026, 0.008), (0.090, 0.128, 0.026, -0.010))):
    groove(f'nick{i}', 'chest', path(BREAST.front, [(x, y), (x + dx, y + dy)], 0.03), w=0.0042, c='#7a4410' if i % 2 else '#fff0b0')

# The collar
add('collar', 'chest', lathe([(0.084, 0.150), (0.142, 0.156), (0.150, 0.174), (0.126, 0.200), (0.112, 0.226), (0.098, 0.228), (0.084, 0.212)], 16, 0, sz=0.92, cap=False), gun(0.14, 0.24), sharp=40, hull=0.7)

def stripes(y0, y1, r0, r1, n=8, lean=0.42, fill=0.5):
    """Slanted bars round a cylinder: closed slabs."""
    G = []
    for i in range(n):
        R = []
        for k in range(2):
            a = TAU * (i + fill * k) / n
            R.append([(math.sin(a + s) * r, y, math.cos(a + s) * r) for r, y, s in ((r0, y0, 0), (r1, y0, 0), (r1, (y0 + y1) / 2, lean / 2), (r1, y1, lean), (r0, y1, lean))])
        G.append(loft(R))
    return merge(G)


def spike(p, n, r, h):
    """A steel spike in its socket."""
    m = turned(p, n)
    return moved(lathe([(r * 1.35, -0.014), (r * 1.35, 0.005), (r, 0.009), (r * 0.52, h * 0.52), (0.0, h)], 8, 0, cap=False), m)


def pauldron(sd, t):
    at = trs((sd * 0.290, 0.086, -0.002), (0, 0, -sd * 0.20))
    D = add(f'pad{t}', 'chest', lathe([(0.0, 0.112), (0.034, 0.110), (0.072, 0.094), (0.102, 0.062), (0.118, 0.018), (0.100, 0.006), (0.0, 0.020)][::-1], 16, 0, sz=1.10, n=2.4), brass(0.0, 0.21), sharp=60, hull=0.8).xf(at)
    # The hazard band: black, yellow bars on it, a brass lip under it
    add(f'hazard{t}', 'chest', lathe([(0.100, 0.022), (0.121, 0.022), (0.128, -0.036), (0.104, -0.038)], 18, 0, sz=1.10, n=2.4, cap=False), dark(0.0, 0.14), sharp=40, hull=0.8).xf(at)
    G = stripes(-0.032, 0.018, 0.112, 0.1, n=9, lean=sd * 0.30)
    W = []
    for v in G[0]:
        # (onto the band's own superellipse, a hair proud of it)
        k = 0.121 + 0.007 * (0.022 - v.y) / 0.058 + (0.0042 if math.hypot(v.x, v.z) < 0.105 else -0.012)
        a = math.atan2(v.z, v.x)
        x, z = sup(a, k, k * 1.10, 2.4)
        W.append(Vector((x, v.y, z)))
    add(f'bars{t}', 'chest', (W, G[1]), coat('#ffd84a', '#f8b81c', '#c07c0a', 0.02, 0.13, edge='#fff0a0', edge_k=0.4, crease='#4a2c04'), sharp=30, outline=False).xf(at)
    add(f'padlip{t}', 'chest', lathe([(0.100, -0.030), (0.130, -0.032), (0.137, -0.040), (0.134, -0.054), (0.108, -0.056)], 16, 0, sz=1.10, n=2.4, cap=False), brass(0.0, 0.08), sharp=40, hull=0.7).xf(at)
    K = Skin(D)
    c = at @ Vector((0, 0.0, 0))
    G = []
    for x, y, z, r, h in ((0.10, 0.9, 0.02, 0.026, 0.092), (0.42, 0.80, 0.58, 0.021, 0.062), (0.42, 0.80, -0.58, 0.021, 0.062), (0.98, 0.42, 0.0, 0.021, 0.070)):
        n = Vector((sd * x, y, z)).normalized()
        p, _ = K.cast(c + n, -n)
        G.append(spike(p, n, r, h))
    add(f'spikes{t}', 'chest', merge(G), steel(0.08, 0.30), sharp=40, hull=0.9)
    x0 = at.to_translation().x
    bolts(f'padbolts{t}', 'chest', [fn(x0 + dx, 0.118) for fn in (K.front, K.back) for dx in (-0.044, 0.044)], 0.0095, flat('#ffd66a'))
    glint(f'padshine{t}', 'chest', path(K.front, [(x0 - 0.050, 0.140), (x0 - 0.026, 0.164)], 0.018), w=0.0080)


both(pauldron)

# His back: a brass plate, a motor in dark steel, two short stacks
o = [(0.0, 0.156), (0.110, 0.150), (0.176, 0.104), (0.188, 0.030), (0.154, -0.040), (0.080, -0.088), (0.0, -0.094)]
bk = lambda x, y: -SK.back(x, y)[0].z  # noqa: E731
turn_ = trs(r=(0, math.pi, 0))
add('backplate', 'chest', plate(curve(mirrored(o), 0.065), bk, h=0.020, depth=0.02, bevel=0.009, grid=0.065), brass(-0.10, 0.17), sharp=30, hull=0.7).xf(turn_)
PACK = Skin(add('pack', 'chest', loft([ring(y, rx, rz, cz, 4.2, 14) for y, rx, rz, cz in ((-0.060, 0.070, 0.030, -0.176), (-0.046, 0.090, 0.050, -0.184), (0.060, 0.104, 0.062, -0.196), (0.128, 0.100, 0.058, -0.196), (0.152, 0.078, 0.036, -0.190))]), gun(-0.06, 0.17), sharp=36, hull=0.8))
for i, y in enumerate((-0.012, 0.020, 0.052)):
    p, n = PACK.back(0, y)
    add(f'louvre{i}', 'chest', rbox(0.104 + 0.008 * i, 0.014, 0.018, 0.004, 1), dark(-0.02, 0.09), outline=False).xf(Matrix.Translation(p) @ trs(r=(0.45, 0, 0)))
bolts('packbolts', 'chest', [PACK.back(sd * x, y) for sd in (-1, 1) for x, y in ((0.072, 0.112), (0.064, -0.034))], 0.0095)
for sd, t in ((-1, 'L'), (1, 'R')):
    add(f'stack{t}', 'chest', lathe([(0.026, 0.120), (0.026, 0.184), (0.032, 0.188), (0.032, 0.202), (0.022, 0.203), (0.020, 0.186), (0.0, 0.185)], 10, 0, cap=False), brass(0.12, 0.21), sharp=36, hull=0.7).xf(trs((sd * 0.066, 0.0, -0.206), (-0.35, 0, -sd * 0.10)))

# The waist: dark lames; the belt and pelvis in brass
add('waist', 'spine', lathe([(0.0, -0.080), (0.098, -0.080), (0.106, -0.040), (0.104, 0.030), (0.112, 0.095)], 14, 0, sz=0.88, cap=False), dark(-0.1, 0.1), sharp=60)
for i, (y, r) in enumerate(((-0.054, 0.114), (-0.010, 0.112), (0.034, 0.116))):
    add(f'lame{i}', 'spine', lathe([(0.094, y - 0.022), (r, y - 0.022), (r + 0.006, y - 0.008), (r + 0.001, y + 0.017), (0.094, y + 0.020)], 18, 0, sz=0.90, n=2.3, cap=False), gun(y - 0.05, y + 0.03), sharp=40, hull=0.5)
HP = [(0.066, 0.134, 0.114), (0.044, 0.156, 0.130), (0.008, 0.164, 0.134), (-0.030, 0.148, 0.128), (-0.064, 0.104, 0.114), (-0.090, 0.062, 0.090), (-0.100, 0.030, 0.054)]
HIP = add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 16) for y, rx, rz in HP]), brass(-0.13, 0.09), sharp=60)
hipf = onto(Piece('finehip', 'hips', *loft([ring(y, rx, rz, 0, 2.4, 72) for y, rx, rz in spline(HP)]), None), fallback=0.03)
BELT = Skin(add('belt', 'hips', lathe([(0.118, 0.026), (0.162, 0.024), (0.175, 0.036), (0.172, 0.070), (0.154, 0.082), (0.118, 0.082)], 18, 0, sz=0.85, cap=False), leather(-0.02, 0.09), sharp=40, hull=0.7))
bolts('beltbolts', 'hips', [BELT.round(a, 0.053) for a in (0.62, 1.10, 1.80, 2.50, 3.7832, 4.4832, 5.1832, 5.6632)], 0.0115, flat('#ffd66a'))
o = [(0.0, 0.088), (0.056, 0.088), (0.066, 0.076), (0.060, 0.022), (0.0, 0.016)]
add('buckle', 'hips', plate(curve(mirrored(o), 0.045), lambda x, y: hipf(x, 0.03) + 0.022 - 0.03 * abs(x), h=0.014, depth=0.03, bevel=0.008, grid=0.040), brass(0.0, 0.10), sharp=26, hull=0.6)
o = [(0.0, 0.006), (0.056, 0.012), (0.080, 0.000), (0.044, -0.062), (0.0, -0.088)]
add('cod', 'hips', plate(curve(mirrored(o), 0.045), lambda x, y: hipf(x * 0.8, max(y, -0.075)) + 0.004, h=0.012, depth=0.03, bevel=0.007, grid=0.04), brass(-0.10, 0.03), sharp=30, hull=0.6)

# ── Arms: a riveted brass collar, a drill for a hand ────────────────────────

TIP = -0.545


def arm(sd, t):
    sh, el, bit = f'shoulder{t}', f'elbow{t}', f'bit{t}'
    add(f'arm{t}', sh, lathe([(0.0, -0.02), (0.060, -0.03), (0.062, -0.060), (0.054, -0.072), (0.056, -0.215)], 12, 0, cap=False), dark(-0.24, 0.0), sharp=40, hull=0.5)
    SL = Skin(add(f'sleeve{t}', sh, lathe([(0.054, -0.080), (0.072, -0.084), (0.077, -0.098), (0.074, -0.150), (0.066, -0.162), (0.050, -0.162)], 14, 0, cap=False), gun(-0.18, -0.06), sharp=40, hull=0.7))
    glint(f'sleeveshine{t}', sh, path(SL.round, [(-0.5, -0.098), (-0.5, -0.146)], 0.015), w=0.0070, c='#dfe3ea')
    add(f'elbowball{t}', el, ellipsoid(0.064, 0.056, 0.064, 11, 5), dark(-0.05, 0.06), hull=0.5)
    # The collar: brass, a steel band of rivets at its mouth
    B = Skin(add(f'gauntlet{t}', el, lathe([(0.044, -0.024), (0.076, -0.026), (0.096, -0.042), (0.110, -0.070), (0.114, -0.126)], 18, 0, cap=False), brass(-0.14, -0.02), sharp=40, hull=0.8))
    glint(f'gauntshine{t}', el, path(B.round, [(-0.55, -0.066), (-0.55, -0.110)], 0.02), w=0.0095)
    groove(f'gauntseam{t}', el, path(lambda a, y: B.round(sd * a, y), [(0.9, -0.040), (0.9, -0.080), (1.5, -0.096)], 0.3))
    C = Skin(add(f'cuff{t}', el, lathe([(0.100, -0.116), (0.120, -0.116), (0.126, -0.124), (0.126, -0.164), (0.119, -0.174), (0.080, -0.176)], 18, 0, cap=False), steel(-0.19, -0.10), sharp=40, hull=0.7))
    bolts(f'cuffbolts{t}', el, [C.round(TAU * i / 9, -0.144) for i in range(9)], 0.0105, flat('#eef1f5'))
    for i, (a, y) in enumerate(((0.35, -0.092), (-1.3, -0.084), (2.4, -0.090))):
        groove(f'gauntnick{i}{t}', el, path(B.round, [(a, y), (a + 0.24, y - 0.014)], 0.3), w=0.0045, c='#7a4410' if i else '#fff0b0')
    # The drill: threaded steel, its last third hot
    n, cut = 5.4, 0.70
    heat = -0.17 + (TIP + 0.17) * 0.48
    q = bit_paint(-0.17, TIP)
    H = rgb('#ff8a2e')
    add(f'drill{t}', bit, drill(-0.160, TIP, 0.112, 0.004, n, 0.0, cut, seg=18), lambda v, nn, tag, ao, curv: mix(q(v, nn, tag, ao, curv), H, 0.8 * max(0, min(1, (heat - v.y) / (heat - (-0.16 + (TIP + 0.16) * cut)))) ** 1.7), sharp=32, hull=0.9)
    add(f'hot{t}', bit, drill(-0.160, TIP, 0.112, 0.004, n, cut, 1.0, seg=18), lambda v, nn, tag, ao, curv: mix(ramp([(0, '#ff7a1c'), (0.5, '#ffa63a'), (1, '#fff0b4')], (-0.16 - v.y) / (-0.16 - TIP) * 3.33 - 2.33), rgb('#d63a08'), 0.75 * max(0, tag) * max(0, min(1, (v.y - TIP) / 0.05))), glow=True, outline=False, sharp=32)


both(arm)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee, foot, A = f'hip{t}', f'knee{t}', f'foot{t}', 0.225
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 10, 5), dark(-0.07, 0.07), outline=False)
    add(f'thighcore{t}', hip, lathe([(0.066, -0.02), (0.060, -0.235)], 12, 0, cap=False), dark(-0.26, 0.0), outline=False)
    B = Skin(add(f'thigh{t}', hip, lathe([(0.060, -0.036), (0.080, -0.040), (0.089, -0.056), (0.087, -0.130), (0.078, -0.164), (0.060, -0.168)], 16, 0, sz=1.04, n=2.2, cap=False), gun(-0.18, -0.02), sharp=40, hull=0.8))
    glint(f'thighshine{t}', hip, path(lambda a, y: B.round(a, y), [(-0.46, -0.060), (-0.46, -0.138)], 0.03), w=0.0095, c='#dfe3ea')
    bolts(f'thighbolts{t}', hip, [B.round(sd * 1.3, y) for y in (-0.072, -0.128)] + [B.round(sd * 0.35, -0.146)], 0.0085)
    # Shin: dark steel, short; the knee a steel plate with bolts
    add(f'shin{t}', knee, lathe([(0.0, -0.014), (0.074, -0.016), (0.084, -0.036), (0.084, -0.120), (0.080, -0.215)], 14, 0, sz=1.05, n=2.2, cap=False), gun(-0.16, 0.0), sharp=45, hull=0.6)
    add(f'kneering{t}', knee, lathe([(0.056, 0.036), (0.074, 0.034), (0.080, 0.018), (0.074, 0.004), (0.060, 0.000)], 12, 0, cap=False), dark(-0.02, 0.04), outline=False)
    cap_ = lambda x, y: 0.118 - 0.75 * max(0, abs(x) - 0.034) - 0.55 * max(0, y - 0.022) - 0.22 * max(0, -0.030 - y)  # noqa: E731
    o = [(0.0, 0.066), (0.048, 0.062), (0.076, 0.026), (0.074, -0.036), (0.046, -0.078), (0.0, -0.082)]
    K = Skin(add(f'kneecap{t}', knee, plate(curve(mirrored(o), 0.036), cap_, h=0.018, depth=0.048, bevel=0.010, grid=0.030), steel(-0.11, 0.09), sharp=24, hull=0.6))
    bolts(f'kneebolts{t}', knee, [K.front(x, y) for x, y in ((-0.046, 0.030), (0.046, 0.030), (-0.040, -0.044), (0.040, -0.044))], 0.0095, flat('#f2f4f7'))
    glint(f'kneeshine{t}', knee, path(K.front, [(-0.018, 0.014), (-0.018, -0.034)], 0.02), w=0.0070, c='#ffffff')
    port(f'kneeport{t}', knee, trs((sd * 0.090, 0.008, -0.006), (0, 0, -sd * math.pi / 2)), 0.040)
    # Leather boots: a shaft with a rolled top, a strap, a steel bolt at the ankle
    S = Skin(add(f'shaft{t}', knee, lathe([(0.080, -0.098), (0.098, -0.098), (0.108, -0.106), (0.108, -0.122), (0.099, -0.130), (0.100, -0.170), (0.106, -0.238)], 16, 0, sz=1.06, n=2.2, cap=False), leather(-0.25, -0.09), sharp=45, hull=0.8))
    glint(f'shaftshine{t}', knee, path(lambda a, y: S.round(a, y), [(-0.60, -0.140), (-0.60, -0.180)], 0.02), w=0.0080, c='#d8a26e')
    groove(f'shaftseam{t}', knee, path(lambda a, y: S.round(sd * a, y), [(0.80, -0.134), (0.80, -0.196)], 0.05), c='#241208')
    port(f'ankleport{t}', knee, trs((sd * 0.1080, -0.186, -0.010), (0, 0, -sd * math.pi / 2)), 0.036)
    F0 = -0.309
    S_ = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.102, -0.180), (0.096, 0.104, -0.190), (0.134, 0.101, -0.203),
          (0.170, 0.090, -0.220), (0.196, 0.070, -0.240), (0.212, 0.044, -0.260), (0.217, 0.018, -0.278)]
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, A + F0, segs=16) for z, rx, top in S_]), leather(A - 0.33, A - 0.17), sharp=60)
    S_ = [(0.034, 0.0990, -0.184), (0.040, 0.1085, -0.170), (0.072, 0.1100, -0.176), (0.080, 0.1030, -0.190)]
    add(f'strap{t}', foot, loft([foot_cut(z, rx, A + top, A + F0 + 0.010, segs=14) for z, rx, top in S_]), dark(A - 0.31, A - 0.16), sharp=40, hull=0.6)
    S_ = [(0.122, 0.098, -0.206), (0.128, 0.1065, -0.191), (0.150, 0.1025, -0.200), (0.176, 0.0925, -0.213), (0.200, 0.0745, -0.232), (0.215, 0.048, -0.252), (0.221, 0.020, -0.272)]
    add(f'toe{t}', foot, loft([foot_cut(z, rx, A + top, A + F0 + 0.010, segs=14) for z, rx, top in S_]), leather(A - 0.29, A - 0.17), sharp=50, hull=0.6)
    glint(f'toeshine{t}', foot, [((-0.046, A - 0.2040, 0.150), (-0.2, 0.9, 0.35)), ((-0.018, A - 0.1990, 0.152), (-0.1, 0.9, 0.35)), ((0.014, A - 0.1990, 0.152), (0, 0.9, 0.35))], w=0.0085, c='#e0ae7c')
    # (0.955: the two soles stand 4 mm apart, never through each other)
    sole = [(x * 0.955, z) for x, z in ((0.052, -0.122), (0.110, -0.096), (0.112, 0.030), (0.114, 0.130), (0.086, 0.230))]
    o = curve([(x, z, 's') for x, z in sole] + [(-x, z, 's') for x, z in sole[::-1]], 0.075)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n, c0 = len(o), len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), dark(A - 0.34, A - 0.30))


both(leg)

GROUP = {'crest': 'head', 'bitL': 'elbowL', 'bitR': 'elbowR'}
SC = finish(P, BONES + SPUN, 'DrillMaster', lambda b: 'torso' if b in TORSO else GROUP.get(b, b))
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:14])
