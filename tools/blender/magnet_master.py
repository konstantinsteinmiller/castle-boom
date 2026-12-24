"""
The Magnet Master, sculpted after the reference painting
(promotion/hero/magnet-master.jpeg, roadmap #3d-magnet): cobalt armour in
riveted silver trim, the two poles of a magnet for horns, one red and one blue,
a horseshoe magnet for each hand, a bar magnet on each shoulder and a core that
is half red, half blue. Same skeleton as every Master, so every pose moves him.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/magnet_master.py').read(), 'magnet', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "MagnetMaster" (and touches no other); `export_sculpt.py`
reads the scene, hand edits included (hand it this script's EXTRA).
`L` is x < 0: his red side.
"""
import sys
import importlib
import math
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit
importlib.reload(sculpt_kit)
import master_parts
importlib.reload(master_parts)
from sculpt_kit import *  # noqa: E402,F403
from master_parts import *  # noqa: E402,F403

P = []
# `arcs`: where lightning crackles off him, drawn live by src/game/fx/arcs.ts
# (bone, middle, radius, which way, how far, how many)
# (`light`: his body lit this much more, or his silver goes grey in the shade)
EXTRA = {'light': [1.36, 1.38, 1.46], 'arcs': []}
HEAD = 1.13


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


def cobalt(y0, y1, **k):
    return coat('#6488f4', '#2443b6', '#0f1652', y0, y1, edge='#c4d6ff', edge_k=0.5, crease='#0d1340', **k)


def silver(y0, y1, **k):
    base = coat('#d3dce8', '#7f8ca2', '#364158', y0, y1, edge='#ffffff', edge_k=0.6, crease='#1c2438', **k)
    W, D = rgb('#ffffff'), rgb('#2c3750')

    def f(v, n, tag, ao, curv):
        # Polished: the sky in what looks up and left, a dark horizon under it
        c = base(v, n, tag, ao, curv)
        s_ = 0.62 * n.y - 0.40 * n.x + 0.45 * n.z
        c = mix(c, W, 0.80 * max(0, min(1, (s_ - 0.50) * 3.2)))
        return mix(c, D, 0.55 * max(0, min(1, (0.10 - s_) * 1.7)))
    return f


def dark(y0, y1, **k):
    return coat('#667184', '#3a4252', '#181c27', y0, y1, edge='#a3b0c2', edge_k=0.5, **k)


def pole(sd, y0, y1):
    """The paint of a magnet's leg: red on his L side, blue on his R."""
    if sd < 0:
        return coat('#ff4a34', '#ea1410', '#8a0612', y0, y1, edge='#ffb08c', edge_k=0.5, crease='#4a0810')
    return coat('#5cc4ff', '#1480f6', '#0a35a4', y0, y1, edge='#d0f0ff', edge_k=0.5, crease='#0c2460')


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


RED = [(0, '#fff4ee'), (0.4, '#ff9a86'), (0.75, '#ff3b34'), (1, '#c4141c')]
BLUE = [(0, '#ffffff'), (0.4, '#b4ecff'), (0.75, '#4db4ff'), (1, '#1f6fe0')]


def glare(sd, r, cx, cy):
    """A lamp of his red or his blue side."""
    return lambda v, n, tag, ao, curv: ramp(RED if sd < 0 else BLUE, math.hypot(v.x - cx, v.y - cy) / r)


def bar(path, across, w, d, cut=0.010, end=0.0):
    """A square bar along `path`, its edges cut: `across` (at a right angle to
    the path) is the way of its depth `d`, `w` the other way. `end` rounds off
    both ends. Tag: how far along."""
    path, across = [Vector(p) for p in path], Vector(across).normalized()
    n = len(path)
    rows = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)]).normalized()
        rows.append((p, t, across.cross(t).normalized(), 0.0))
    if end:
        p, t, a, _ = rows[0]
        q, u, b, _ = rows[-1]
        rows = [(p, t, a, end), (p + t * end, t, a, 0.0)] + rows[1:-1] + [(q - u * end, u, b, 0.0), (q, u, b, end)]
    R, T = [], []
    for i, (p, t, a, k) in enumerate(rows):
        x, y = w / 2 - k, d / 2 - k
        c = cut if not k else cut * 0.8
        R.append([p + a * i_ + across * j_ for i_, j_ in ((x, -y + c), (x, y - c), (x - c, y), (-x + c, y), (-x, y - c), (-x, -y + c), (-x + c, -y), (x - c, -y))])
        T += [i / (len(rows) - 1)] * 8
    V, F = loft(R)
    return V, F, T + [0.0] * (len(V) - len(T))


# ── Head ────────────────────────────────────────────────────────────────────

HG = helmet_geo([(0, 0.004), (0.086, 0.046), (0.160, 0.072), (0.172, 0.014), (0.160, -0.060), (0.104, -0.096), (0.096, -0.150), (0.064, -0.190), (0.0, -0.200)], steps=9)
SHELL, LIP = cobalt(-0.06, 0.44), rgb('#5f7ff0')
MASK = rgb('#0c1018')


def shell(v, n, tag, ao, curv):
    # Under the mask the black runs on over the rim, down to the throat
    if abs(v.x) < 0.110 and v.y < 0.030 and v.z > 0.05:
        return MASK
    return mix(LIP, rgb('#1b2a80'), max(0, 0.2 - v.y) * 3) if tag > 0.5 else SHELL(v, n, tag, ao, curv)


add('helmet', 'head', HG, shell, sharp=50)
V, F = ellipsoid(0.19, 0.192, 0.196, 18, 10)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.002)) for v in V], F), coat('#1c2230', '#0f131c', '#07090f', 0.0, 0.36, edge='#2c3446', edge_k=0.5), outline=False)
face = onto(FACE)

# The mask: a dark steel wedge with an edge down its middle and two slots
snout = lambda x, y: face(0, 0.06) + 0.038 - 0.50 * abs(x) - 0.16 * (0.06 - y)  # noqa: E731
o = [(0.0, 0.136), (0.082, 0.098), (0.094, 0.046), (0.072, -0.016), (0.030, -0.040), (0.0, -0.042)]
V, F = plate(curve(o + [(-x, y) for x, y in o[-2:0:-1]], 0.032), snout, h=0.014, depth=0.075, bevel=0.009, grid=0.030)
add('mask', 'head', (V, F), dark(-0.05, 0.15), sharp=30, hull=0.7)
S = []
for sd in (-1, 1):
    q = [(sd * 0.031, 0.074), (sd * 0.049, 0.068), (sd * 0.046, 0.006), (sd * 0.031, 0.000)]
    S.append(plate(curve(q, 0.05), snout, h=0.0170, depth=0.0, bevel=0.0015, grid=0))
add('slots', 'head', merge(S), flat('#07090e'), outline=False)

brow = lambda x, y: 0.250 - 2.3 * x * x - 0.30 * max(0, y - 0.31) - 0.35 * max(0, 0.27 - y)  # noqa: E731


def head_parts(sd, t):
    # Eyes: half moons of light, cut off flat by the brow
    e = [(0.026, 0.158), (0.060, 0.116, 's'), (0.106, 0.104, 's'), (0.146, 0.138, 's'), (0.158, 0.220), (0.090, 0.194)]
    add(f'eye{t}', 'head', plate(curve([(sd * q[0], *q[1:]) for q in e], 0.018), face, h=0.012, depth=0.012, bevel=0.005, grid=0.022),
        lambda v, n, tag, ao, curv: ramp([(0, '#ffffff'), (0.5, '#e4f8ff'), (0.8, '#8fdcff'), (1, '#3aa8f0')], math.hypot(v.x - sd * 0.106, v.y - 0.180) / 0.076), glow=True, outline=False)
    # Cheek guards: cobalt, cut straight, from the ear down to the chin
    g = [(0.100, 0.076), (0.162, 0.118), (0.200, 0.118), (0.194, 0.040), (0.156, -0.030), (0.092, -0.050), (0.098, 0.020)]
    add(f'cheek{t}', 'head', plate(curve([(sd * x, y) for x, y in g], 0.034), helm_front, h=0.024, depth=0.02, bevel=0.009, grid=0.030), cobalt(-0.08, 0.15), hull=0.6)
    # Ears: a heavy silver drum, hollow, four bolts round a dark bore
    m = trs((sd * 0.212, 0.170, -0.012), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.0, -0.02), (0.086, -0.02), (0.096, 0.004), (0.094, 0.026), (0.078, 0.044), (0.058, 0.048), (0.050, 0.030), (0.0, 0.030)], 18, 0), silver(0.08, 0.28)).xf(m)
    add(f'bore{t}', 'head', lathe([(0.0, 0.020), (0.047, 0.022), (0.047, 0.035), (0.036, 0.038), (0.030, 0.029), (0.0, 0.028)], 16, 0), dark(0.11, 0.24), outline=False).xf(m)
    add(f'earbolt{t}', 'head', lathe([(0.0, 0.018), (0.017, 0.022), (0.016, 0.040), (0.0, 0.044)], 8, 0), silver(0.15, 0.20), outline=False).xf(m)
    # The horns: a pole of a magnet each, square, out of the skull and up
    path = curve_path([(sd * 0.120, 0.330), (sd * 0.190, 0.420), (sd * 0.226, 0.510), (sd * 0.228, 0.590), (sd * 0.212, 0.660)], 4)
    path = [(x, y, -0.030 - 0.10 * max(0, y - 0.36)) for x, y in path]
    add(f'horn{t}', 'head', bar(path, (0, 0.10, 1), 0.088, 0.092, 0.011), pole(sd, 0.36, 0.66), sharp=35)
    a, b = Vector(path[-2]), Vector(path[-1])
    d = (b - a).normalized()
    add(f'horntip{t}', 'head', bar([b - d * 0.012, b + d * 0.040, b + d * 0.090], (0, 0.10, 1), 0.097, 0.101, 0.012, end=0.007), silver(0.62, 0.78), sharp=35)
    for i in (5, 9):
        q = Vector(path[i]) * HEAD
        EXTRA['arcs'] += [3, *(round(x, 4) for x in q), 0.050, sd * 0.25, 0.8, 0.45, 0.13, 2]


def curve_path(pts, k):
    """A smooth line through these points."""
    return [tuple(r) for r in spline([tuple(p) for p in pts], k)]


both(head_parts)

# The brow: one heavy silver chevron, high outside and down between the eyes
o = [(0.0, 0.272), (0.060, 0.300), (0.168, 0.354), (0.194, 0.330), (0.186, 0.256), (0.150, 0.244), (0.0, 0.176)]
add('brow', 'head', plate(curve(o + [(-x, y) for x, y in o[-2:0:-1]], 0.034), brow, h=0.020, depth=0.088, bevel=0.010, grid=0.036), silver(0.17, 0.37), sharp=40, hull=1.0, thin=-0.004)


def strap(w, a0, a1, up, n):
    """A band over the crown from front to nape, `w` to each side."""
    R = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        row = []
        for x, g in ((-w, -0.012), (-w, up - 0.005), (-w + 0.008, up), (0.0, up), (w - 0.008, up), (w, up - 0.005), (w, -0.012)):
            q = helm_at(Vector((0, math.sin(a), math.cos(a))), g)
            row.append(HC + Vector((x, q.y, q.z)))
        R.append(row)
    return loft(R)


add('strap', 'head', strap(0.056, 0.22, 3.30, 0.020, 15), silver(0.10, 0.44), sharp=45, hull=0.7)
R = []
for a in (0.96, 1.50, 2.05, 2.60):
    for x in (-0.040, 0.040):
        q = helm_at(Vector((0, math.sin(a), math.cos(a))), 0.020)
        R.append((HC + Vector((x, q.y, q.z)), (0, math.sin(a), math.cos(a))))
add('straprivets', 'head', rivets(R, 0.0085), silver(0.2, 0.46), outline=False)

for q in P:
    q.xf(trs(s=(HEAD, HEAD, HEAD)))

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.185), (0.074, 0.212), (0.064, 0.222), (0.074, 0.232), (0.070, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.104, 0.084, 0.0), (-0.098, 0.132, 0.108, 0.0), (-0.070, 0.158, 0.126, 0.004), (-0.030, 0.184, 0.142, 0.008), (0.020, 0.205, 0.154, 0.012),
     (0.070, 0.217, 0.161, 0.012), (0.115, 0.213, 0.156, 0.008), (0.152, 0.188, 0.140, 0.002), (0.178, 0.150, 0.116, 0.0), (0.192, 0.106, 0.090, 0.0)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.5, 26) for y, rx, rz, cz in T]), cobalt(-0.14, 0.19), sharp=60)
front = onto(Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(T)]), None), fallback=0.05)
# A broad riveted collar
add('collar', 'chest', lathe([(0.080, 0.140), (0.158, 0.146), (0.170, 0.160), (0.164, 0.180), (0.136, 0.202), (0.100, 0.216), (0.080, 0.204)], 24, 0, sz=0.88, cap=False), silver(0.13, 0.22))
R = []
for i in range(12):
    a = TAU * (i + 0.5) / 12
    R.append(((math.sin(a) * 0.152, 0.191, math.cos(a) * 0.152 * 0.88), (math.sin(a), 0.95, math.cos(a))))
add('collarrivets', 'chest', rivets(R, 0.0105), silver(0.15, 0.21), outline=False)

CY = 0.004
STUD = (0.112, 0.078)
disc = lambda r, cx=0.0, cy=CY, n=24: [Vector((cx + math.cos(TAU * i / n) * r, cy + math.sin(TAU * i / n) * r)) for i in range(n)]  # noqa: E731
over = lambda k, cx=0.0, cy=CY: (lambda x, y: front(cx, cy) + k - 0.7 * ((x - cx) ** 2 + (y - cy) ** 2))  # noqa: E731


def pec(sd, t):
    # The breastplate's halves, a panel line between them, a lower plate under each
    o = [(0.010, 0.140), (0.096, 0.146), (0.172, 0.110), (0.188, 0.036), (0.150, -0.022), (0.090, -0.036), (0.010, -0.040)]
    add(f'pec{t}', 'chest', plate(curve([(sd * x, y) for x, y in o], 0.03), front, h=0.016, depth=0.016, bevel=0.007, grid=0.036), cobalt(-0.08, 0.17), hull=0.5)
    o = [(0.010, -0.050), (0.088, -0.046), (0.146, -0.034), (0.140, -0.066), (0.104, -0.094), (0.010, -0.100)]
    add(f'rib{t}', 'chest', plate(curve([(sd * x, y) for x, y in o], 0.034), front, h=0.013, depth=0.016, bevel=0.006, grid=0.04), cobalt(-0.13, -0.01), hull=0.5)
    # A lamp in a dark socket up on the breast, lit lines from it to the core
    q = front(sd * STUD[0], STUD[1])
    m = trs((sd * STUD[0], STUD[1], q), (math.pi / 2 - 0.10, 0, 0)) @ trs((0, 0, 0), (0, 0, -sd * 0.42))
    add(f'socket{t}', 'chest', lathe([(0.0, -0.01), (0.032, -0.01), (0.034, 0.030), (0.029, 0.038), (0.022, 0.038), (0.020, 0.030), (0.0, 0.030)], 16, 0), dark(0.04, 0.12), outline=False).xf(m)
    add(f'lamp{t}', 'chest', lathe([(0.0, 0.024), (0.021, 0.026), (0.021, 0.042), (0.014, 0.052), (0.0, 0.056)], 14, 0), flat('#ff6a58' if sd < 0 else '#8fe0ff'), glow=True, outline=False).xf(m)
    L = []
    for a, b, w in (((0.054, 0.034), (0.090, 0.062), 0.0052), ((0.060, -0.018), (0.100, -0.030), 0.0036), ((0.100, -0.030), (0.140, -0.004), 0.0030)):
        a, b = Vector((sd * a[0], a[1])), Vector((sd * b[0], b[1]))
        d = (b - a).normalized()
        s = Vector((-d.y, d.x)) * w
        L.append(plate([a + s, a.lerp(b, 0.5) + s, b + s, b - s, a.lerp(b, 0.5) - s, a - s], front, h=0.0205, depth=0.003, bevel=0.0012, grid=0))
    add(f'lines{t}', 'chest', merge(L), flat('#ff4a40' if sd < 0 else '#6fd0ff'), glow=True, outline=False)
    add(f'node{t}', 'chest', plate(disc(0.0095, sd * 0.142, -0.002, 10), front, h=0.0225, depth=0.004, bevel=0.0025, grid=0), flat('#ff8a78' if sd < 0 else '#b4ecff'), glow=True, outline=False)


both(pec)
# The core: both poles in one lens, white where they meet
add('corering', 'chest', plate(disc(0.075), over(0.012), h=0.016, depth=0.04, bevel=0.008, grid=0), dark(-0.08, 0.09), hull=0.7)


def halo(v, n, tag, ao, curv):
    return rgb('#ff4038') if v.x < -0.002 else rgb('#58c0ff') if v.x > 0.002 else rgb('#ffffff')


def core(v, n, tag, ao, curv):
    r = math.hypot(v.x, v.y - CY) / 0.047
    c = ramp(RED if v.x < 0 else BLUE, 0.25 + 0.75 * r)
    return mix(rgb('#ffffff'), c, min(1, abs(v.x) / 0.016 + 0.1))


add('corehalo', 'chest', plate(disc(0.063), over(0.027), h=0.005, depth=0.01, bevel=0.003, grid=0), halo, glow=True, outline=False)
add('coregap', 'chest', plate(disc(0.054), over(0.031), h=0.005, depth=0.004, bevel=0.002, grid=0), flat('#141a30'), outline=False)
add('core', 'chest', plate(disc(0.047), over(0.034), h=0.006, depth=0.006, bevel=0.004, grid=0.014, dome=0.008), core, glow=True, outline=False)


def pauldron(sd, t):
    # A cobalt block over the shoulder in a broad silver frame, a bar magnet on it
    at = trs((sd * 0.298, 0.098, -0.004), (0, 0, -sd * 0.20))
    o = [(-0.080, 0.050), (0.020, 0.066), (0.078, 0.042), (0.112, -0.020), (0.120, -0.092), (0.020, -0.086), (-0.052, -0.070)]
    o = [(sd * x, y) for x, y in o]
    for z, nm in ((1, 'f'), (-1, 'b')):
        # (two halves, back to back: front and back are the same plate)
        m = at @ trs(s=(1, 1, z))
        V, F = plate(curve(o, 0.05), lambda x, y: 0.094, h=0.012, depth=0.108, bevel=0.012, grid=0.05)
        if z < 0:
            F = [f[::-1] for f in F]
        add(f'pad{t}{nm}', 'chest', (V, F), cobalt(-0.02, 0.19), hull=0.7).xf(m)
        ring_ = [(x, y, 0.094) for x, y in o]
        loop = [Vector(p) for p in ring_] + [Vector(ring_[0])]
        fine = []
        for a, b in zip(loop, loop[1:]):
            fine += [a.lerp(b, 0.15), a.lerp(b, 0.85)]
        V, F, T_ = bar(fine + [fine[0]], (0, 0, 1), 0.026, 0.036, 0.007)
        if z < 0:
            F = [f[::-1] for f in F]
        add(f'padrim{t}{nm}', 'chest', (V, F), silver(-0.02, 0.18), sharp=40, hull=0.7).xf(m)
    # …and along the outer edge from front to back
    add(f'padsill{t}', 'chest', bar([(sd * 0.119, -0.084, -0.090), (sd * 0.119, -0.084, 0.0), (sd * 0.119, -0.084, 0.090)], (0, 1, 0), 0.030, 0.034, 0.007), silver(-0.02, 0.04), sharp=40, hull=0.6).xf(at)
    R = [((sd * x, y, 0.106), (0, 0, 1)) for x, y in ((0.010, -0.030), (0.066, -0.036))] + [((sd * x, y, -0.106), (0, 0, -1)) for x, y in ((0.010, -0.030), (0.066, -0.036))]
    add(f'padrivets{t}', 'chest', rivets(R, 0.015), silver(0.02, 0.10), outline=False).xf(at)
    b = at @ trs((sd * 0.006, 0.090, 0.0), (0, 0, -sd * 0.06))
    add(f'magbar{t}', 'chest', bar([(0, 0, -0.080), (0, 0, 0), (0, 0, 0.080)], (0, 1, 0), 0.062, 0.062, 0.008), pole(-1, 0.14, 0.24), sharp=35, hull=0.8).xf(b)
    for z in (-1, 1):
        add(f'magend{t}{"b" if z < 0 else "f"}', 'chest', bar([(0, 0, z * 0.052), (0, 0, z * 0.085), (0, 0, z * 0.118)], (0, 1, 0), 0.070, 0.070, 0.009, end=0.006), silver(0.14, 0.24), sharp=35, hull=0.8).xf(b)


both(pauldron)

# His back: a cobalt housing with an electromagnet in it, copper round an iron core
back = trs((0, 0.046, -0.158), (0.08, 0, 0))
add('pack', 'chest', rbox(0.226, 0.200, 0.080, 0.022), cobalt(-0.06, 0.15)).xf(back)
wheel = back @ trs((0, 0.0, -0.036), (-math.pi / 2, 0, 0))
add('coilring', 'chest', lathe([(0.0, -0.01), (0.090, -0.01), (0.094, 0.016), (0.084, 0.030), (0.074, 0.028), (0.070, 0.014), (0.0, 0.012)], 20, 0), silver(-0.05, 0.14), hull=0.7).xf(wheel)
pr = [(0.0, 0.008)]
for i in range(3):
    r = 0.066 - 0.0140 * i
    pr += [(r, 0.010 + 0.004 * i), (r - 0.002, 0.021 + 0.004 * i), (r - 0.0115, 0.021 + 0.004 * i)]
add('coil', 'chest', lathe(pr + [(0.0, 0.030)], 18, 0), coat('#ffbe84', '#cf7038', '#6a2c14', -0.03, 0.11, edge='#ffe2c0', edge_k=0.6), outline=False, sharp=50).xf(wheel)
add('coilcore', 'chest', lathe([(0.0, 0.020), (0.023, 0.022), (0.022, 0.044), (0.014, 0.050), (0.0, 0.052)], 14, 0), lambda v, n, tag, ao, curv: halo(v, n, tag, ao, curv), glow=True, outline=False).xf(wheel)
R = [((x * 0.094, y * 0.080, -0.036), (0, 0, -1)) for x in (-1, 1) for y in (-1, 1)]
add('packrivets', 'chest', rivets(R, 0.012), silver(-0.05, 0.14), outline=False).xf(back)

add('waist', 'spine', lathe([(0.0, -0.080), (0.104, -0.080), (0.112, -0.050), (0.100, -0.036), (0.114, -0.022), (0.116, 0.006), (0.102, 0.018), (0.116, 0.032), (0.114, 0.095)], 16, 0, sz=0.86, cap=False), dark(-0.1, 0.1), sharp=60)
o = [(0.040, 0.034), (0.058, 0.004), (0.044, -0.052)]
add('belly', 'spine', plate(curve(o + [(-x, y) for x, y in o[::-1]], 0.03), lambda x, y: 0.096 - 1.8 * x * x, h=0.014, depth=0.03, bevel=0.006, grid=0.04), dark(-0.09, 0.06), hull=0.5)
H = [(0.066, 0.136, 0.112), (0.044, 0.156, 0.126), (0.008, 0.162, 0.130), (-0.030, 0.146, 0.124), (-0.064, 0.102, 0.110), (-0.090, 0.060, 0.086), (-0.100, 0.030, 0.050)]
add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 22) for y, rx, rz in H]), cobalt(-0.12, 0.08), sharp=60)
add('belt', 'hips', lathe([(0.118, 0.022), (0.160, 0.020), (0.172, 0.032), (0.169, 0.070), (0.152, 0.082), (0.118, 0.082)], 24, 0, sz=0.83, cap=False), silver(0.0, 0.09), hull=0.7)
R = []
for i in range(12):
    a = TAU * (i + 0.5) / 12
    if abs(math.sin(a)) > 0.3 or math.cos(a) < 0:
        R.append(((math.sin(a) * 0.1705, 0.051, math.cos(a) * 0.1705 * 0.83), (math.sin(a), 0, math.cos(a))))
add('beltrivets', 'hips', rivets(R, 0.0095), silver(0.02, 0.08), outline=False)
o = [(0.050, 0.090), (0.056, 0.060), (0.034, 0.006)]
add('buckle', 'hips', plate(curve(o + [(-x, y) for x, y in o[::-1]], 0.03), lambda x, y: 0.142 - 1.2 * x * x, h=0.020, depth=0.04, bevel=0.010, grid=0.04, dome=0.004), silver(0.0, 0.10), hull=0.7)
o = [(0.032, 0.072), (0.035, 0.056), (0.020, 0.024)]
add('buckleslot', 'hips', plate(curve(o + [(-x, y) for x, y in o[::-1]], 0.03), lambda x, y: 0.142 - 1.2 * x * x, h=0.0275, depth=0.0, bevel=0.003, grid=0), dark(0.02, 0.08), outline=False)

# ── Arms: a horseshoe magnet for a hand ─────────────────────────────────────

MR, MY = 0.106, -0.268     # the arch's radius, and how far down its middle lies


def arm(sd, t):
    sh, el = f'shoulder{t}', f'elbow{t}'
    add(f'arm{t}', sh, lathe([(0.0, -0.02), (0.060, -0.03), (0.064, -0.088), (0.052, -0.096), (0.062, -0.104), (0.057, -0.215)], 16, 0, cap=False), dark(-0.24, 0.0), hull=0.6)
    add(f'elbowring{t}', el, lathe([(0.0, 0.052), (0.060, 0.052), (0.078, 0.042), (0.080, 0.022), (0.0, 0.018)], 16, 0), dark(0.01, 0.06), hull=0.5)
    # The forearm: a cobalt bell, a riveted silver cuff
    add(f'bracer{t}', el, lathe([(0.0, 0.034), (0.068, 0.034), (0.090, 0.022), (0.104, -0.010), (0.112, -0.060), (0.112, -0.112), (0.0, -0.114)], 20, 0), cobalt(-0.14, 0.05), sharp=45, hull=0.8)
    add(f'cuff{t}', el, lathe([(0.0, -0.090), (0.112, -0.092), (0.122, -0.100), (0.123, -0.134), (0.112, -0.146), (0.0, -0.148)], 20, 0), silver(-0.16, -0.08), sharp=45, hull=0.8)
    R = [((math.sin(a) * 0.1215, -0.117, math.cos(a) * 0.1215), (math.sin(a), 0, math.cos(a))) for a in (TAU * (i + 0.5) / 10 for i in range(10))]
    add(f'cuffrivets{t}', el, rivets(R, 0.0095), silver(-0.14, -0.09), outline=False)
    # A round port on the outside of the forearm
    m = trs((sd * 0.100, -0.036, 0.0), (0, 0, -sd * (math.pi / 2 - 0.16)))
    add(f'port{t}', el, lathe([(0.0, -0.01), (0.042, -0.01), (0.044, 0.014), (0.034, 0.024), (0.024, 0.020), (0.020, 0.012), (0.0, 0.012)], 16, 0), silver(-0.09, 0.02), hull=0.6).xf(m)
    # The magnet: open away from him, its poles before and behind (up and down once he lifts it)
    leg_ = 0.050
    path = [(0, MY - leg_, MR), (0, MY - leg_ / 2, MR)] + [(0, MY + math.sin(math.pi * i / 12) * MR, math.cos(math.pi * i / 12) * MR) for i in range(13)] + [(0, MY - leg_ / 2, -MR), (0, MY - leg_, -MR)]
    add(f'magnet{t}', el, bar(path, (1, 0, 0), 0.074, 0.084, 0.011), pole(sd, MY - 0.06, MY + 0.15), sharp=35, hull=0.9)
    for z in (-1, 1):
        a = Vector((0, MY - 0.030, z * MR))
        add(f'tip{t}{"b" if z < 0 else "f"}', el, bar([a, a + Vector((0, -0.038, 0)), a + Vector((0, -0.076, 0))], (1, 0, 0), 0.083, 0.093, 0.012, end=0.007), silver(MY - 0.12, MY - 0.02), sharp=35, hull=0.9)
        # Lightning leaps between the poles
        EXTRA['arcs'] += [5 if sd < 0 else 7, 0.0, round(MY - 0.078, 4), round(z * MR * 0.9, 4), 0.040, 0.0, -0.25, -z * 1.0, 0.17, 3]
    # The clamp that holds it
    add(f'clamp{t}', el, bar([(0, MY + 0.150, 0), (0, MY + 0.100, 0), (0, MY + 0.044, 0)], (1, 0, 0), 0.066, 0.112, 0.012, end=0.007), silver(MY + 0.03, MY + 0.15), sharp=35, hull=0.8)
    for s in (-1, 1):
        o = [(-0.017, MY + 0.120), (0.017, MY + 0.120), (0.013, MY + 0.076), (-0.013, MY + 0.076)]
        add(f'clampslot{t}{"i" if s < 0 else "o"}', el, plate(curve(o, 0.05), lambda x, y: 0.056, h=0.0025, depth=0.0, bevel=0.0015, grid=0), dark(MY + 0.06, MY + 0.13), outline=False).xf(trs((0, 0, 0), (0, s * math.pi / 2, 0)))


both(arm)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee, foot, A = f'hip{t}', f'knee{t}', f'foot{t}', 0.225
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 14, 8), dark(-0.07, 0.07), hull=0.5)
    add(f'thigh{t}', hip, lathe([(0.0, -0.01), (0.072, -0.02), (0.078, -0.085), (0.064, -0.094), (0.074, -0.103), (0.066, -0.235)], 16, 0, cap=False), dark(-0.26, 0.0), hull=0.6)
    add(f'shin{t}', knee, lathe([(0.0, -0.010), (0.080, -0.010), (0.094, -0.040), (0.102, -0.110), (0.108, -0.180), (0.108, -0.235)], 18, 0, sz=1.03, cap=False), cobalt(-0.27, 0.0), sharp=45)
    # The boot's silver cuff
    add(f'bootcuff{t}', knee, lathe([(0.076, -0.044), (0.106, -0.046), (0.114, -0.034), (0.110, -0.010), (0.098, 0.002), (0.076, -0.004)], 18, 0, sz=1.03, cap=False), silver(-0.06, 0.01), hull=0.6)
    add(f'kneering{t}', knee, lathe([(0.060, 0.030), (0.080, 0.030), (0.090, 0.018), (0.088, 0.000), (0.070, -0.006)], 14, 0, cap=False), dark(-0.02, 0.04), hull=0.5)
    # Knee: a cut silver block
    o = [(0.052, 0.062), (0.070, 0.026), (0.062, -0.040), (0.034, -0.074)]
    add(f'kneecap{t}', knee, plate(curve(o + [(-x, y) for x, y in o[::-1]], 0.036), lambda x, y: 0.108 - 0.55 * max(0, abs(x) - 0.026) - 0.16 * abs(y - 0.012), h=0.026, depth=0.044, bevel=0.012, grid=0.026), silver(-0.09, 0.08), sharp=26, hull=0.7)
    # The ring over the ankle, a round bolt on its outside
    add(f'ankle{t}', knee, lathe([(0.090, -0.012), (0.114, -0.014), (0.121, -0.006), (0.121, 0.006), (0.114, 0.014), (0.090, 0.012)], 18, 0, cap=False), silver(-0.22, -0.16), hull=0.5).xf(trs((0, -0.190, 0.004), (0.20, 0, 0), (1, 1, 1.02)))
    m = trs((sd * 0.108, -0.158, 0.0), (0, 0, -sd * math.pi / 2))
    add(f'stud{t}', knee, lathe([(0.0, -0.01), (0.040, -0.01), (0.042, 0.016), (0.032, 0.024), (0.024, 0.019), (0.018, 0.012), (0.0, 0.012)], 16, 0), silver(-0.21, -0.11), hull=0.6).xf(m)
    B = -0.309
    S = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.102, -0.180), (0.096, 0.104, -0.190), (0.134, 0.101, -0.203),
         (0.170, 0.090, -0.220), (0.196, 0.070, -0.240), (0.212, 0.044, -0.260), (0.217, 0.018, -0.278)]
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, A + B) for z, rx, top in S]), cobalt(A - 0.33, A - 0.17), sharp=60)
    # The toe cap: a second shell over the front, its edge the line across the boot
    S = [(0.088, 0.100, -0.196), (0.094, 0.1085, -0.184), (0.134, 0.1055, -0.197), (0.170, 0.0945, -0.214), (0.198, 0.0745, -0.235), (0.215, 0.048, -0.255), (0.221, 0.020, -0.274)]
    add(f'toe{t}', foot, loft([foot_cut(z, rx, A + top, A + B + 0.010) for z, rx, top in S]), coat('#7496f8', '#2c50cc', '#121b60', A - 0.31, A - 0.18, edge='#c4d6ff', edge_k=0.5, crease='#0d1340'), sharp=60, hull=0.6)
    # (0.955: the two soles stand 4 mm apart, never through each other)
    sole = [(x * 0.955, z) for x, z in ((0.052, -0.122), (0.110, -0.096), (0.112, 0.030), (0.114, 0.130), (0.086, 0.230))]
    o = curve([(x, z, 's') for x, z in sole] + [(-x, z, 's') for x, z in sole[::-1]], 0.052)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n, c0 = len(o), len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), coat('#4a5468', '#2a3140', '#12161f', A - 0.34, A - 0.30))


both(leg)

SC = finish(P, BONES, 'MagnetMaster', lambda b: 'torso' if b in TORSO else b)
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:14])
