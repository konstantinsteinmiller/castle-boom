"""
The Scrapyard Master, sculpted after the reference painting
(promotion/hero/scrapper.jpeg, roadmap #3d-scrapper): a riveted ochre barrel
with a furnace behind a grille, a small dome helmet with a scowling slot, a
siren, crane hooks and a smokestack on his shoulders, a horseshoe magnet on his
left arm and a studded drum hammer in his right fist. New: the engine on his
back, where his weak spot always was. His own skeleton (bosses.ts,
`SCRAPPER_BONES`), so every pose moves him.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/scrap_master.py').read(), 'scrap', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "Scrapper" (and touches no other) and leaves ORDER, THICK,
EXTRA and SEEN for `export_sculpt.py`. `L` is x < 0.
"""
import sys
import importlib
import json
import math
import random
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit
importlib.reload(sculpt_kit)
import master_parts
importlib.reload(master_parts)
from mathutils import noise  # noqa: E402
from sculpt_kit import *  # noqa: E402,F403
from master_parts import coat, foot_cut, spline  # noqa: E402

THICK = 0.024
UNDER, LOW = -70.0, 0.0      # he leaps over a wall: seen from below as well
EXTRA = {'height': [2.6]}
ANKLE = 0.44
BONES = [('hips', None, (0, 1.14, 0)), ('chest', 'hips', (0, 0.4, 0)), ('head', 'chest', (0, 0.55, 0.12))]
for sd, t in ((-1, 'L'), (1, 'R')):
    BONES += [(f'shoulder{t}', 'chest', (sd * 0.72, 0.28, 0)), (f'elbow{t}', f'shoulder{t}', (0, -0.5, 0))]
for sd, t in ((-1, 'L'), (1, 'R')):
    BONES += [(f'hip{t}', 'hips', (sd * 0.28, -0.1, 0)), (f'knee{t}', f'hip{t}', (0, -0.42, 0)), (f'foot{t}', f'knee{t}', (0, -ANKLE, 0))]
ORDER = [b[0] for b in BONES]

P = []


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint: old machine enamel, rusting through ──────────────────────────────

RUST, RUST_D, GRIME = rgb('#a3501f'), rgb('#6d2f16'), '#24120c'


def worn(base, amount, scale, seed, low=0.0):
    """Rust eating through a coat: patches by noise, more of it in corners (and
    towards the part's foot, `low` = the height it starts under)."""
    def f(v, n, tag, ao, curv):
        c = base(v, n, tag, ao, curv)
        q = v * scale + Vector((seed * 3.7, seed * 1.3, -seed * 2.1))
        k = noise.noise(q) + 0.45 * noise.noise(q * 2.3) + (1 - ao) * 0.5 + max(0, low - v.y) * 1.6
        k = (k - (1 - amount)) / 0.16
        if k > 0:
            c = mix(c, mix(RUST, RUST_D, noise.noise(q * 1.7) + 0.4), min(1, k) * 0.85)
        return c
    return f


def ochre(y0, y1, amount=0.42, scale=4.2, seed=1, low=-9):
    return worn(coat('#ffd95c', '#f0aa1e', '#ad6410', y0, y1, edge='#fff0a8', edge_k=0.5, crease=GRIME, ao_k=0.8), amount, scale, seed, low)


def steel(y0, y1, amount=0.25, seed=2, **k):
    return worn(coat('#b4b8c4', '#7d8494', '#474c5e', y0, y1, edge='#eef2fa', edge_k=0.6, crease='#14121c', **k), amount, 5.0, seed)


def iron(y0, y1, **k):
    return coat('#646a7e', '#424759', '#262a3a', y0, y1, edge='#98a2bc', edge_k=0.5, crease='#0e0d16', **k)


def rusty(y0, y1, seed=3):
    """The bolted-on scrap plates: bare rusted sheet."""
    b = coat('#b8693a', '#8c4826', '#552818', y0, y1, edge='#eab080', edge_k=0.55, crease='#1c0d0a')

    def f(v, n, tag, ao, curv):
        k = noise.noise(v * 5.5 + Vector((seed, 0, seed * 2)))
        return mix(b(v, n, tag, ao, curv), rgb('#7b7f8e') if k > 0 else rgb('#4a2012'), min(0.5, abs(k) * 0.9))
    return f


def brass(y0, y1):
    return coat('#ffe27a', '#dba32c', '#8a5a14', y0, y1, edge='#fff6c8', edge_k=0.6, crease=GRIME)


def flat(h):
    c = rgb(h)
    return lambda v, n, tag, ao, curv: c


BLACK = iron(-9, 9)


# ── Small parts ─────────────────────────────────────────────────────────────

def upto(p, n, spin=0.0):
    """Stands a part made along +y on a surface point, along its normal."""
    n = Vector(n).normalized()
    q = Vector((0, 1, 0)).rotation_difference(n)
    return Matrix.Translation(p) @ q.to_matrix().to_4x4() @ Matrix.Rotation(spin, 4, 'Y')


def rivets(name, bone, places, r=0.018, paint=None):
    """A row of round heads, one piece. `places`: [(point, normal)…]."""
    V, F = [], []
    for p, n in places:
        m = upto(p, n)
        b = len(V)
        V += [m @ Vector((math.cos(TAU * j / 6) * r * 1.1, -0.2 * r, math.sin(TAU * j / 6) * r * 1.1)) for j in range(6)]
        V.append(m @ Vector((0, 0.75 * r, 0)))
        F += [(b + 6, b + j, b + (j + 1) % 6) for j in range(6)]
    return add(name, bone, (V, F), paint or (lambda v, n, tag, ao, curv: mix(rgb('#5c6172'), rgb('#d9deea'), n.y * 0.5 + 0.5)), outline=False, sharp=95)


def screw(name, bone, p, n, r, spin):
    m = upto(p, n, spin)
    add(name, bone, lathe([(0.0, -0.3 * r), (r, -0.3 * r), (r, 0.24 * r), (0.72 * r, 0.42 * r), (0.0, 0.46 * r)], 10, 0), steel(-9, 9, 0.1), hull=0.6).xf(m)
    add(name + 'slot', bone, rbox(r * 1.42, 0.12 * r, 0.26 * r, 0.03 * r, 1), flat('#1b1a26'), outline=False).xf(m @ Matrix.Translation((0, 0.46 * r, 0)))


def tube(pts, r, sides=8, cap0=True, cap1=True):
    """A pipe through points; r a number or one for each."""
    pts = [Vector(p) for p in pts]
    R = [r] * len(pts) if not hasattr(r, '__len__') else r
    rings, side = [], None
    for i, p in enumerate(pts):
        d = (pts[min(len(pts) - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        if side is None:
            side = d.cross(Vector((0.3, 0.2, 1))).normalized()
        side = (side - d * side.dot(d)).normalized()
        o = d.cross(side)
        rings.append([p + (side * math.cos(TAU * j / sides) + o * math.sin(TAU * j / sides)) * R[i] for j in range(sides)])
    return loft(rings, cap0, cap1)


def arc(c, r, a0, a1, n, plane='xy'):
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        u, w = math.cos(a) * r, math.sin(a) * r
        out.append(Vector(c) + (Vector((u, w, 0)) if plane == 'xy' else Vector((0, w, u))))
    return out


def cog(r, teeth, w, tooth=0.2):
    """A gear wheel round y, w thick."""
    n = teeth * 4
    rad = [r if j % 4 in (1, 2) else r * (1 - tooth) for j in range(n)]
    P2 = [(math.cos(TAU * j / n) * q, math.sin(TAU * j / n) * q) for j, q in enumerate(rad)]
    return loft([[(x * k, y, z * k) for x, z in P2] for y, k in ((-w / 2, 1.0), (w / 2, 1.0))])


def rect(w, h, r=0.0, cx=0.0, cy=0.0, seg=0.09):
    """A rectangle's outline, corners cut by r."""
    x, y = w / 2, h / 2
    c = [(x, y - r), (x - r, y), (-x + r, y), (-x, y - r), (-x, -y + r), (-x + r, -y), (x - r, -y), (x, -y + r)] if r else [(x, y), (-x, y), (-x, -y), (x, -y)]
    return curve([(cx + a, cy + b) for a, b in c], seg)


# ── The barrel ──────────────────────────────────────────────────────────────

B = [(-0.43, 0.285, 0.25), (-0.375, 0.40, 0.335), (-0.28, 0.515, 0.425), (-0.15, 0.605, 0.490), (0.0, 0.650, 0.525), (0.14, 0.655, 0.530), (0.27, 0.620, 0.505),
     (0.38, 0.550, 0.455), (0.465, 0.460, 0.390), (0.515, 0.370, 0.325)]
SEAMS = (-0.215, 0.315)


def barrel():
    """The hull, with a dark groove run round it at each seam (tag 1)."""
    fine = spline(B, 12)

    def at(y):
        for a, b in zip(fine, fine[1:]):
            if y <= b[0]:
                k = (y - a[0]) / max(1e-6, b[0] - a[0])
                return tuple(p + (q - p) * k for p, q in zip(a, b))
        return fine[-1]
    R, T = [], []
    ys = sorted([b[0] for b in B] + [s + d for s in SEAMS for d in (-0.010, 0.0, 0.010)])
    for y in ys:
        _, rx, rz = at(y)
        deep = any(abs(y - s) < 0.004 for s in SEAMS)
        R.append(ring(y, rx - 0.014 * deep, rz - 0.014 * deep, 0, 2.15, 28))
        T += [1.0 if deep else 0.0] * 28
    V, F = loft(R)
    return V, F, T + [0.0, 0.0]


def enamel(v, n, tag, ao, curv, coat_=ochre(-0.42, 0.52, 0.40, 3.6, 5, low=-0.22)):
    return rgb('#3a1c10') if tag > 0.5 else coat_(v, n, 0, ao, curv)


BODY = add('barrel', 'chest', barrel(), enamel, sharp=60, hull=0.6)
SKIN = Piece('skin', 'chest', *loft([ring(y, rx, rz, 0, 2.15, 96) for y, rx, rz in spline(B, 5)]), None)
TREE = SKIN.bvh()
front = onto(SKIN, fallback=0.2)


def skin(deg, y):
    """The hull at `deg` round from the front, height y: point and normal."""
    a = math.radians(deg)
    d = Vector((math.sin(a), 0, math.cos(a)))
    p, n, *_ = TREE.ray_cast(Vector((0, y, 0)) + d * 2, -d)
    return p, n if n.dot(d) > 0 else -n


def decal(outline, deg, cy, **k):
    """A plate laid on the hull `deg` round from the front; its outline is flat, around (0, cy)."""
    turn = Matrix.Rotation(math.radians(deg), 4, 'Y')
    inv = turn.inverted()
    o, d = turn @ Vector((0, 0, 2)), turn @ Vector((0, 0, -1))

    def surf(x, y):
        h = TREE.ray_cast(turn @ Vector((x, y, 2)), d)[0]
        return (inv @ h).z if h else 0.3
    V, F = plate(outline, surf, **k)
    return [turn @ v for v in V], F


def chip(name, bone, place, r, seed):
    """A flake of enamel gone: a jagged patch of rust. `place(outline)` lays it."""
    rng = random.Random(seed)
    n = 8
    o = [Vector((math.cos(TAU * i / n) * r * rng.uniform(0.45, 1.25) * 1.3, math.sin(TAU * i / n) * r * rng.uniform(0.45, 1.2))) for i in range(n)]
    cx, cy = sum(p.x for p in o) / n, sum(p.y for p in o) / n
    add(name, bone, place(o), lambda v, nr, tag, ao, curv: mix(rgb('#8a4520'), rgb('#5b2a16'), noise.noise(v * 22) + 0.5), outline=False, sharp=80)


# (Paint lies a centimetre proud: millimetres flicker from across the room)
CH = dict(h=0.010, depth=0.010, bevel=0.002, grid=0)
for i, (d, y, r) in enumerate([(-21, 0.275, 0.042), (17, 0.395, 0.034), (47, 0.085, 0.040), (-52, 0.125, 0.052), (-30, -0.185, 0.036), (36, -0.315, 0.040), (-12, -0.300, 0.050), (75, 0.235, 0.046), (-80, -0.02, 0.055),
                                (125, -0.06, 0.070), (-132, 0.05, 0.060), (165, -0.29, 0.065), (-150, -0.13, 0.050), (100, 0.40, 0.045), (-104, 0.33, 0.050)]):
    chip(f'chip{i}', 'chest', lambda o, d=d, y=y: decal([p + Vector((0, y)) for p in o], d, 0, **CH), r, i)

# The furnace: a steel frame, fire behind it, bars in front
GY = 0.035
add('hatch', 'chest', plate(rect(0.54, 0.37, 0.045, 0, GY), front, h=0.022, depth=0.03, bevel=0.010, grid=0.12), steel(-0.16, 0.24, 0.32, 7), hull=0.6)
add('fire', 'chest', plate(rect(0.405, 0.235, 0.03, 0, GY, 0.07), front, h=0.028, depth=0.01, bevel=0.003, grid=0.055),
    lambda v, n, tag, ao, curv: ramp([(0, '#fff3a0'), (0.35, '#ffc531'), (0.7, '#ff7a1c'), (1, '#d8330f')],
                                     min(1, math.hypot(v.x / 0.23, (v.y - GY + 0.045) / 0.17) + 0.25 * noise.noise(v * 16))), glow=True, outline=False)
for i in range(6):
    x = (i - 2.5) * 0.069
    add(f'bar{i}', 'chest', plate(rect(0.026, 0.262, 0.0, x, GY, 0.14), front, h=0.054, depth=-0.018, bevel=0.007, grid=0), iron(-0.1, 0.17), outline=False)
for k, (w, h, y) in enumerate([(0.47, 0.034, GY + 0.131), (0.47, 0.034, GY - 0.131)]):
    add(f'rail{k}', 'chest', plate(rect(w, h, 0.0, 0, y, 0.12), front, h=0.060, depth=0.01, bevel=0.008, grid=0), steel(-0.1, 0.2, 0.2), hull=0.7)
rivets('hatchrivets', 'chest', [(Vector((x, y, front(x, y) + 0.022)), (x * 0.6, 0, 1)) for x in (-0.236, 0.236) for y in (GY - 0.145, GY - 0.05, GY + 0.05, GY + 0.145)], 0.015)

# Big slotted screws, hazard stripes on both flanks, seams down the plating
for i, (d, y, r, s) in enumerate([(-34, 0.225, 0.058, 0.5), (34, 0.225, 0.058, -0.7), (-44, -0.265, 0.050, 1.1), (44, -0.265, 0.050, 0.2)]):
    screw(f'screw{i}', 'chest', *skin(d, y), r, s)


def flank(sd, t):
    for i in range(4):
        x = (i - 1.5) * 0.078
        o = [(x - 0.052, -0.165), (x - 0.014, -0.165), (x + 0.052, 0.005), (x + 0.014, 0.005)]
        add(f'stripe{i}{t}', 'chest', decal(curve([(sd * a, b) for a, b in o], 0.09), sd * 52, 0, h=0.012, depth=0.008, bevel=0.002, grid=0), worn(coat('#35333c', '#24232c', '#17161e', -0.2, 0.1, edge_k=0.0), 0.2, 6, i), outline=False)
    for i, (d, y0, y1) in enumerate([(25, 0.335, 0.47), (62, -0.195, 0.30), (118, -0.195, 0.30)]):
        add(f'seam{i}{t}', 'chest', decal(rect(0.010, y1 - y0, 0, 0, (y0 + y1) / 2, 0.11), sd * d, 0, h=0.008, depth=0.008, bevel=0.001, grid=0), flat('#3a1c10'), outline=False)
    rivets(f'rimrivets{t}', 'chest', [skin(sd * d, y) for d, y in ((10, 0.355), (40, 0.355), (56, 0.355), (24, -0.17), (72, 0.27), (72, 0.10), (72, -0.06), (72, -0.17), (14, -0.255), (30, -0.255), (60, -0.255), (78, 0.355), (104, 0.355), (128, 0.355))])


both(flank)

# The ring his head turns in
add('gorget', 'chest', lathe([(0.250, 0.440), (0.372, 0.440), (0.372, 0.520), (0.340, 0.548), (0.250, 0.548)], 18, 0, sz=0.95, cap=False), iron(0.42, 0.56), sharp=50, outline=False).xf(Matrix.Translation((0, 0, 0.060)))

# ── His back: the engine, his weak spot ─────────────────────────────────────
E = Matrix.Translation((0, 0.36, -0.56))
add('engine', 'chest', rbox(0.62, 0.50, 0.36, 0.05, 1), steel(0.10, 0.62, 0.38, 9), hull=1).xf(E)
add('enginebase', 'chest', rbox(0.46, 0.20, 0.26, 0.04, 1), iron(0.0, 0.2), hull=1).xf(Matrix.Translation((0, 0.05, -0.53)))
D = Matrix.Translation((0, 0.40, -0.735)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')
add('enginering', 'chest', lathe([(0.140, -0.02), (0.215, -0.02), (0.222, 0.030), (0.200, 0.062), (0.160, 0.062), (0.146, 0.030)], 16, 0, cap=False), brass(0.18, 0.62), sharp=50, hull=0.6).xf(D)
add('core', 'chest', lathe([(0.0, 0.0), (0.156, 0.0), (0.150, 0.030), (0.100, 0.062), (0.0, 0.078)], 14, 0), lambda v, n, tag, ao, curv: ramp([(0, '#fff6b0'), (0.4, '#ffd040'), (0.75, '#ff7d1e'), (1, '#c92a0c')], math.hypot(v.x, v.y - 0.40) / 0.158), glow=True, outline=False).xf(D)
for i in range(3):
    add(f'guard{i}', 'chest', rbox(0.030, 0.030, 0.36, 0.008, 1), iron(0.2, 0.6), outline=False).xf(D @ Matrix.Rotation(i * math.pi / 3, 4, 'Y') @ Matrix.Translation((0, 0.086, 0)))
rivets('enginerivets', 'chest', [(Vector((sx * 0.262, y, -0.742)), (0, 0, -1)) for sx in (-1, 1) for y in (0.16, 0.34, 0.56)], 0.022)
for sd in (-1, 1):
    # Cylinders in a V on top, finned
    m = Matrix.Translation((sd * 0.17, 0.60, -0.54)) @ Matrix.Rotation(-sd * 0.35, 4, 'Z') @ Matrix.Rotation(-0.25, 4, 'X')
    prof = [(0.0, -0.04), (0.070, -0.04)]
    for j in range(2):
        y = 0.012 + j * 0.062
        prof += [(0.070, y), (0.096, y + 0.006), (0.096, y + 0.030), (0.070, y + 0.036)]
    add(f'cylinder{"LR"[sd > 0]}', 'chest', lathe(prof + [(0.074, 0.150), (0.058, 0.172), (0.0, 0.172)], 10, 0), iron(0.56, 0.80), sharp=30, hull=0.5).xf(m)
    # A hose from the engine round to his flank
    t = 'LR'[sd > 0]
    p0, p1 = Vector((sd * 0.29, 0.22, -0.54)), skin(sd * 84, -0.20)[0]
    pts = [p0, p0 + Vector((sd * 0.10, -0.02, 0.01)), Vector((sd * 0.56, 0.04, -0.44)), Vector((sd * 0.69, -0.14, -0.22)), Vector((sd * 0.68, -0.24, -0.04)), p1 + Vector((-sd * 0.03, -0.01, 0.02))]
    fine = [Vector(q) for q in spline([tuple(p) for p in pts], 2)]
    add(f'hose{t}', 'chest', tube(fine, 0.032, 6), lambda v, n, tag, ao, curv: mix(rgb('#3a3d4e'), rgb('#6a6f84'), 0.5 + 0.5 * math.sin((v.y - v.z) * 90)), hull=0.6)

# ── The scrap heap on his shoulders ─────────────────────────────────────────


def crane(name, foot, lean, s, flip):
    """A jib of flat bars with a hook on top."""
    m = trs(foot, lean, (s, s, s))
    add(f'{name}arm', 'chest', rbox(0.066, 0.23, 0.036, 0.010, 1), steel(0.4, 0.9, 0.42, 11)).xf(m @ Matrix.Translation((0, 0.09, 0)))
    add(f'{name}knee', 'chest', lathe([(0.0, -0.036), (0.044, -0.036), (0.044, 0.036), (0.0, 0.036)], 9, 0), brass(0.5, 0.9), hull=0.7).xf(m @ Matrix.Translation((0, 0.20, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    add(f'{name}link', 'chest', rbox(0.050, 0.16, 0.030, 0.008, 1), rusty(0.5, 0.9)).xf(m @ Matrix.Translation((flip * 0.028, 0.275, 0)) @ Matrix.Rotation(-flip * 0.35, 4, 'Z'))
    c = Vector((flip * 0.030, 0.44, 0))
    h = [Vector((flip * 0.055, 0.335, 0))] + [Vector((c.x + flip * math.sin(a) * 0.078, c.y - math.cos(a) * 0.078, 0)) for a in (0.75, 1.5, 2.25, 3.0, 3.75, 4.5, 5.0)]
    add(f'{name}hook', 'chest', tube(h, [0.026, 0.028, 0.030, 0.030, 0.029, 0.027, 0.020, 0.006], 6), steel(0.8, 1.15, 0.15), hull=0.8).xf(m)


crane('jibA', (-0.27, 0.46, -0.22), (-0.18, 0, 0.34), 1.0, -1)
crane('jibB', (0.20, 0.50, -0.27), (-0.22, 0, -0.10), 1.05, 1)


def stack(name, x, z, r, h, lean):
    m = trs((x, 0.44, z), lean)
    add(f'{name}pipe', 'chest', lathe([(0.0, 0.0), (r * 1.18, 0.0), (r * 1.18, 0.05), (r, 0.06), (r, h - 0.05), (r * 1.22, h - 0.04), (r * 1.22, h), (r * 0.86, h), (r * 0.80, h - 0.05), (0.0, h - 0.05)], 10, 0), worn(iron(0.4, 0.5 + h), 0.5, 5, 3), sharp=40, hull=0.6).xf(m)
    # Its burn holes
    rows = [(0.42 + 0.2 * k, TAU * (j + 0.5 * k) / 6) for k in range(2) for j in range(6)]
    rivets(f'{name}holes', 'chest', [(m @ Vector((math.sin(a) * r, h * y, math.cos(a) * r)), m.to_3x3() @ Vector((math.sin(a), 0, math.cos(a)))) for y, a in rows], 0.014, flat('#ff8a2a'))
    P[-1].glow = True


stack('chimney', 0.37, -0.20, 0.062, 0.42, (-0.12, 0, -0.20))
# A bent exhaust on the other side, and a short one behind the hammer arm
add('elbowpipe', 'chest', tube([(-0.43, 0.36, -0.20), (-0.46, 0.50, -0.21), (-0.49, 0.60, -0.21), (-0.545, 0.655, -0.20), (-0.64, 0.675, -0.19)], [0.044, 0.044, 0.046, 0.046, 0.046], 7), steel(0.4, 0.7, 0.45, 5), hull=0.7)
add('pipecap', 'chest', lathe([(0.0, -0.05), (0.066, -0.05), (0.066, 0.05), (0.0, 0.05)], 10, 0.010), rusty(0.6, 0.75), hull=0.7).xf(Matrix.Translation((-0.645, 0.676, -0.19)) @ Matrix.Rotation(math.pi / 2 - 0.2, 4, 'Z'))
add('stub', 'chest', tube([(0.50, 0.34, -0.16), (0.535, 0.48, -0.17), (0.585, 0.555, -0.17), (0.655, 0.60, -0.16)], 0.032, 6), steel(0.4, 0.62, 0.35), hull=0.7)

# ── Head: a dome with a slot to scowl through ───────────────────────────────
HEAD0 = len(P)
H = [(-0.135, 0.255, 0.250), (-0.05, 0.272, 0.268), (0.05, 0.272, 0.266), (0.125, 0.250, 0.244), (0.190, 0.202, 0.196), (0.232, 0.138, 0.134), (0.252, 0.062, 0.060)]
HELM = add('helm', 'head', loft([ring(y, rx, rz, 0.0, 2.05, 22) for y, rx, rz in H]), ochre(-0.12, 0.25, 0.36, 5.5, 8), sharp=60)
fine = Piece('fine', 'head', *loft([ring(y, rx, rz, 0.0, 2.05, 80) for y, rx, rz in spline(H, 5)]), None)
helm = onto(fine, fallback=0.05)
slot = [(0, 0.030), (0.112, 0.082), (0.208, 0.088), (0.226, 0.010), (0.200, -0.062), (0.090, -0.076), (0, -0.078)]
add('slot', 'head', plate(curve(slot + [(-x, y) for x, y in slot[-2:0:-1]], 0.055), helm, h=0.010, depth=0.012, bevel=0.003, grid=0.07), coat('#2a2230', '#17131d', '#0c0a10', -0.08, 0.09, edge_k=0.0), outline=False)


def eyes(sd, t):
    # Slits of ember, cut off by the brow
    e = [(0.040, 0.022), (0.150, 0.068), (0.168, 0.028, 's'), (0.146, -0.022, 's'), (0.088, -0.034, 's'), (0.044, -0.014, 's')]
    c = Vector((sd * 0.104, 0.012))
    add(f'eye{t}', 'head', plate(curve([(sd * q[0], *q[1:]) for q in e], 0.026), helm, h=0.021, depth=0.012, bevel=0.004, grid=0.03),
        lambda v, n, tag, ao, curv: ramp([(0, '#fff0b0'), (0.3, '#ffb347'), (0.65, '#ff4d26'), (1, '#e01a18')], (Vector((v.x, v.y)) - c).length / 0.066), glow=True, outline=False)
    # The scowl: a steel brow, drawn down to the nose
    b = [(0.0, 0.026), (0.110, 0.080), (0.226, 0.090), (0.232, 0.142), (0.110, 0.150), (0.0, 0.100)]
    add(f'brow{t}', 'head', plate(curve([(sd * x * 0.985 + sd * 0.002, y) for x, y in b], 0.055), helm, h=0.034, depth=0.02, bevel=0.010, grid=0.06), steel(0.0, 0.16, 0.22, 6 + sd), hull=0.7)
    rivets(f'browrivets{t}', 'head', [(Vector((sd * x, y, helm(sd * x, y) + 0.033)), (sd * x * 2.4, 0.1, 1)) for x, y in ((0.052, 0.090), (0.118, 0.116), (0.184, 0.118))], 0.013)
    m = Matrix.Translation((sd * 0.262, 0.020, -0.01)) @ Matrix.Rotation(-sd * math.pi / 2, 4, 'Z')
    add(f'ear{t}', 'head', lathe([(0.0, -0.03), (0.078, -0.03), (0.078, 0.022), (0.058, 0.040), (0.036, 0.040), (0.030, 0.056), (0.0, 0.056)], 11, 0), steel(-0.06, 0.1, 0.25, 12), hull=0.6).xf(m)


both(eyes)
add('jaw', 'head', lathe([(0.240, -0.180), (0.290, -0.176), (0.322, -0.150), (0.316, -0.085), (0.296, -0.066), (0.250, -0.070)], 18, 0, sz=0.985, cap=False), steel(-0.18, -0.06, 0.3, 13), sharp=50, hull=0.6)
rivets('jawrivets', 'head', [(Vector((math.sin(a) * 0.320, -0.115, math.cos(a) * 0.316)), (math.sin(a), 0.1, math.cos(a))) for a in (math.radians(d) for d in range(-120, 121, 24))], 0.016)
add('crest', 'head', tube([(0, 0.110, 0.240), (0, 0.192, 0.186), (0, 0.240, 0.090), (0, 0.240, -0.07), (0, 0.192, -0.186), (0, 0.060, -0.256)], 0.019, 5), ochre(-0.1, 0.25, 0.3, 6, 2), outline=False)
S = Matrix.Translation((0, 0.246, -0.01))
add('sirenbase', 'head', lathe([(0.0, 0.0), (0.094, 0.0), (0.098, 0.030), (0.078, 0.044), (0.0, 0.044)], 12, 0), steel(0.24, 0.3, 0.2), hull=0.7).xf(S)
add('siren', 'head', lathe([(0.0, 0.040), (0.066, 0.040), (0.066, 0.108), (0.054, 0.140), (0.028, 0.156), (0.0, 0.158)], 11, 0), lambda v, n, tag, ao, curv: ramp([(0, '#ff9a7a'), (0.35, '#ff3b30'), (1, '#c8101c')], abs(v.y - 0.335) / 0.07), glow=True, hull=0.7).xf(S)

UP = Vector((0, 0.105, 0.01))      # built around the slot, worn this much higher
for q in P[HEAD0:]:
    q.xf(Matrix.Translation(UP))
    q.paint = (lambda f: lambda v, *a: f(v - UP, *a))(q.paint)

# ── Hips ────────────────────────────────────────────────────────────────────
G = [(-0.20, 0.10, 0.15), (-0.155, 0.225, 0.225), (-0.08, 0.300, 0.262), (0.00, 0.352, 0.288), (0.055, 0.360, 0.295), (0.085, 0.335, 0.275)]
add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.7, 18) for y, rx, rz in G]), steel(-0.2, 0.09, 0.35, 15), sharp=50, hull=0.7)
gf = onto(P[-1], fallback=0.2)
add('apron', 'hips', plate(curve([(-0.20, 0.045), (0.20, 0.045), (0.165, -0.075), (0.075, -0.165), (-0.075, -0.165), (-0.165, -0.075)], 0.09), gf, h=0.020, depth=0.03, bevel=0.009, grid=0.1), rusty(-0.2, 0.06, 5), hull=0.7)
rivets('apronrivets', 'hips', [(Vector((x, y, gf(x, y) + 0.02)), (x, 0, 1)) for x, y in ((-0.15, 0.010), (0.15, 0.010), (-0.115, -0.075), (0.115, -0.075), (0, -0.125))], 0.016)

# ── Arms ────────────────────────────────────────────────────────────────────


def bent(outline, R, **k):
    """A plate bent round the shoulder's own axis (x): turning the arm slides it."""
    V, F = plate(outline, lambda x, y: 0.0, back=True, **k)
    return [Vector((v.x, math.cos(v.y / R) * (R + v.z), math.sin(v.y / R) * (R + v.z))) for v in V], F


def arm(sd, t):
    sh, el = f'shoulder{t}', f'elbow{t}'
    add(f'ball{t}', sh, ellipsoid(0.185, 0.185, 0.185, 14, 7), iron(-0.18, 0.18), hull=0.6)
    add(f'axle{t}', sh, lathe([(0.0, -0.22), (0.110, -0.22), (0.110, 0.13), (0.0, 0.13)], 11, 0.012), steel(-0.1, 0.1, 0.2), hull=0.7).xf(Matrix.Rotation(sd * math.pi / 2, 4, 'Z'))
    add(f'piston{t}', sh, lathe([(0.0, -0.10), (0.105, -0.11), (0.112, -0.20), (0.084, -0.215), (0.084, -0.30), (0.112, -0.315), (0.112, -0.40), (0.0, -0.42)], 11, 0), steel(-0.42, -0.1, 0.3, 17), sharp=45, hull=0.6)
    # Torn sheet over the shoulder, a second one bolted on top
    o = [(-0.185, -0.30), (-0.06, -0.335), (0.02, -0.285), (0.13, -0.32), (0.235, -0.24), (0.255, -0.05), (0.225, 0.02), (0.260, 0.13), (0.215, 0.285), (0.09, 0.325), (0.0, 0.275), (-0.10, 0.315), (-0.185, 0.27)]
    add(f'pauldron{t}', sh, bent(curve([(sd * x, y) for x, y in o], 0.10), 0.245, h=0.016, depth=0.014, bevel=0.006, grid=0.105), rusty(-0.1, 0.27, 7 + sd), hull=0.7)
    o = [(-0.10, -0.16), (0.12, -0.19), (0.155, 0.02), (0.13, 0.17), (-0.04, 0.20), (-0.12, 0.06)]
    add(f'patch{t}', sh, bent(curve([(sd * x, y) for x, y in o], 0.11), 0.262, h=0.022, depth=0.006, bevel=0.007, grid=0.11), steel(0.1, 0.3, 0.45, 20 + sd), hull=0.7)
    pl = [(x, y, 0.284) for x, y in ((-0.075, -0.11), (0.095, -0.14), (0.10, 0.12), (-0.045, 0.145))] + [(x, y, 0.262) for x, y in ((0.19, -0.18), (0.20, 0.20), (-0.15, -0.22), (-0.14, 0.21))]
    rivets(f'padrivets{t}', sh, [(Vector((sd * x, math.cos(y / 0.25) * r, math.sin(y / 0.25) * r)), (0, math.cos(y / 0.25), math.sin(y / 0.25))) for x, y, r in pl], 0.019)
    # Elbow, and the big enamelled gauntlet
    add(f'joint{t}', el, lathe([(0.0, -0.135), (0.088, -0.135), (0.096, -0.10), (0.096, 0.10), (0.088, 0.135), (0.0, 0.135)], 11, 0), iron(-0.1, 0.1), hull=0.6).xf(Matrix.Rotation(math.pi / 2, 4, 'Z'))
    add(f'gauntlet{t}', el, lathe([(0.0, -0.045), (0.105, -0.045), (0.150, -0.075), (0.182, -0.150), (0.196, -0.250), (0.190, -0.318), (0.0, -0.322)], 16, 0), ochre(-0.33, -0.04, 0.42, 5, 21 + sd), sharp=45, hull=0.7)
    add(f'wrist{t}', el, lathe([(0.150, -0.292), (0.204, -0.292), (0.214, -0.310), (0.212, -0.350), (0.196, -0.366), (0.150, -0.366)], 14, 0, cap=False), steel(-0.37, -0.29, 0.25, 23), hull=0.6)
    rivets(f'wristrivets{t}', el, [(Vector((math.sin(a) * 0.212, -0.330, math.cos(a) * 0.212)), (math.sin(a), 0, math.cos(a))) for a in (TAU * (i + 0.5) / 8 for i in range(8))], 0.015)
    screw(f'armscrew{t}', el, Vector((sd * 0.190, -0.200, 0.02)), (sd, 0.10, 0), 0.042, 0.4)


both(arm)

# The magnet, hung a little down from the wrist so its shape shows from the front
M = Matrix.Translation((0, -0.355, 0.0)) @ Matrix.Rotation(0.50, 4, 'X')
add('mount', 'elbowL', lathe([(0.0, -0.13), (0.080, -0.13), (0.092, -0.09), (0.092, 0.03), (0.0, 0.05)], 10, 0), iron(-0.5, -0.3), hull=0.7).xf(M)
Rm, Wm, Tm = 0.215, 0.088, 0.072      # its bow: middle radius, half width, half depth


def bow():
    pts = [Vector((-Rm, -0.50, 0))] + arc((0, -0.335, 0), Rm, math.pi, 0, 10) + [Vector((Rm, -0.50, 0))]
    rings = []
    for i, p in enumerate(pts):
        d = (pts[min(len(pts) - 1, i + 1)] - pts[max(0, i - 1)]).normalized()
        o = Vector((0, 0, 1)).cross(d)
        c = 0.024
        sec = [(Wm, Tm - c), (Wm - c, Tm), (-Wm + c, Tm), (-Wm, Tm - c), (-Wm, -Tm + c), (-Wm + c, -Tm), (Wm - c, -Tm), (Wm, -Tm + c)]
        rings.append([p + o * a + Vector((0, 0, b)) for a, b in sec])
    return loft(rings)


add('magnet', 'elbowL', bow(), worn(coat('#ff6a5c', '#dc2f33', '#8c1524', -1.0, -0.4, edge='#ffb8a6', edge_k=0.55, crease='#2a0810'), 0.03, 5, 31), sharp=30, hull=1).xf(M)
for sd in (-1, 1):
    add(f'pole{"LR"[sd > 0]}', 'elbowL', rbox(0.192, 0.135, 0.160, 0.018, 1), coat('#ffffff', '#cdd3e0', '#8790a6', -1.0, -0.8, edge='#ffffff', edge_k=0.6, crease='#1c1c2a')).xf(M @ Matrix.Translation((sd * Rm, -0.548, 0)))
add('clamp', 'elbowL', rbox(0.120, 0.215, 0.190, 0.022, 1), steel(-0.65, -0.4, 0.2, 33)).xf(M @ Matrix.Translation((0, -0.120, 0)))
screw('clampscrew', 'elbowL', M @ Vector((0, -0.115, 0.095)), M.to_3x3() @ Vector((0, 0, 1)), 0.046, 0.8)

# The hammer: a shaft gripped across the fist, a studded drum on it
HF = Matrix.Translation((0, -0.455, 0.0))
add('palm', 'elbowR', rbox(0.215, 0.150, 0.250, 0.035, 1), steel(-0.55, -0.35, 0.12, 35), hull=1).xf(HF @ Matrix.Translation((0, 0.030, -0.005)))
for i in range(4):
    # Fingers round the shaft, one beside the other along it
    z = -0.093 + i * 0.060
    c = [Vector((math.cos(a) * 0.082, -0.030 + math.sin(a) * 0.082, z)) for a in (math.radians(q) for q in (-200, -158, -112, -68, -22, 20))]
    add(f'finger{i}', 'elbowR', tube([(-0.080, 0.050, z)] + c, [0.031, 0.033, 0.033, 0.034, 0.034, 0.033, 0.028], 6), coat('#d9dde8', '#9aa1b2', '#5c6276', -0.62, -0.40, edge='#ffffff', edge_k=0.5, crease='#14121c'), hull=0.7).xf(HF)
SH = HF @ Matrix.Translation((0, -0.030, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')      # y runs up the shaft (local +z)
add('shaft', 'elbowR', lathe([(0.0, -0.250), (0.034, -0.250), (0.034, 0.44), (0.0, 0.44)], 9, 0), coat('#a86a3c', '#7a4524', '#4a2614', -9, 9, edge_k=0.0, crease='#1c0d0a'), hull=0.8).xf(SH)
add('pommel', 'elbowR', lathe([(0.0, -0.285), (0.050, -0.285), (0.054, -0.225), (0.0, -0.215)], 9, 0), brass(-9, 9), hull=0.7).xf(SH)
add('neckring', 'elbowR', lathe([(0.0, 0.250), (0.056, 0.250), (0.060, 0.330), (0.0, 0.335)], 9, 0), steel(-9, 9, 0.1), hull=0.7).xf(SH)
# y along the drum, and that along the forearm: its two faces are what strikes.
# Arm hanging, a face looks at the floor; held ready, straight ahead
DR = SH @ Matrix.Translation((0, 0.500, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'X')


def drumcoat(fn):
    """Paint by the height it is carried at: the drum's own upper side light."""
    return lambda v, n, tag, ao, curv: fn(Vector((0, (v.z - 0.5) * 1.0, v.x)), Vector((n.x, n.z, 0)), tag, ao, curv)


add('drum', 'elbowR', lathe([(0.0, -0.175), (0.178, -0.175), (0.178, 0.175), (0.0, 0.175)], 18, 0), drumcoat(steel(-0.2, 0.2, 0.12, 37)), sharp=50, hull=0.7).xf(DR)
for sd in (-1, 1):
    t = 'LR'[sd > 0]
    add(f'rim{t}', 'elbowR', lathe([(0.150, 0.0), (0.206, 0.0), (0.214, 0.014), (0.214, 0.084), (0.202, 0.100), (0.150, 0.100)], 18, 0, cap=False), drumcoat(brass(-0.2, 0.2)), sharp=45, hull=0.7).xf(DR @ Matrix.Translation((0, sd * 0.150 - 0.05, 0)))
    m = DR @ Matrix.Translation((0, sd * 0.185, 0)) @ Matrix.Rotation(0 if sd > 0 else math.pi, 4, 'X')
    add(f'cog{t}', 'elbowR', cog(0.140, 9, 0.050), drumcoat(steel(-0.2, 0.2, 0.3, 39)), sharp=30, hull=0.9).xf(m)
    add(f'hub{t}', 'elbowR', lathe([(0.0, 0.0), (0.062, 0.0), (0.058, 0.052), (0.034, 0.066), (0.0, 0.066)], 9, 0), drumcoat(brass(-0.2, 0.2)), hull=0.7).xf(m)
    rivets(f'rimrivet{t}', 'elbowR', [(DR @ Vector((math.cos(a) * 0.213, sd * 0.150, math.sin(a) * 0.213)), DR.to_3x3() @ Vector((math.cos(a), 0, math.sin(a)))) for a in (TAU * i / 10 for i in range(10))], 0.017)
for i in range(7):
    # The studs that do the work (none where the shaft goes in)
    a = math.pi / 2 + TAU * (i + 1) / 8
    m = DR @ Matrix.Rotation(-a, 4, 'Y') @ Matrix.Translation((0.176, 0, 0)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z')
    add(f'stud{i}', 'elbowR', loft([[(x * k, y, z * k) for x, z in ((1, 1), (-1, 1), (-1, -1), (1, -1))] for y, k in ((-0.01, 0.050), (0.018, 0.046), (0.062, 0.018))]), coat('#eef1f8', '#a9b0c0', '#666c80', -9, 9, edge='#ffffff', edge_k=0.6, crease='#14121c'), sharp=20, hull=1).xf(m)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee = f'hip{t}', f'knee{t}'
    add(f'hipball{t}', hip, ellipsoid(0.150, 0.140, 0.150, 12, 6), BLACK, hull=0.6)
    add(f'thigh{t}', hip, lathe([(0.0, -0.055), (0.118, -0.060), (0.164, -0.095), (0.172, -0.160), (0.166, -0.265), (0.135, -0.310), (0.0, -0.315)], 14, 0), ochre(-0.32, -0.05, 0.42, 5, 41 + sd), sharp=45, hull=0.6)
    add(f'rod{t}', hip, lathe([(0.0, -0.29), (0.088, -0.29), (0.088, -0.42), (0.0, -0.42)], 8, 0), BLACK, outline=False)
    # Knee: a steel guard on a wheel
    add(f'wheel{t}', knee, lathe([(0.0, -0.172), (0.084, -0.172), (0.092, -0.160), (0.092, 0.160), (0.084, 0.172), (0.0, 0.172)], 10, 0), iron(-0.1, 0.1), hull=0.6).xf(Matrix.Rotation(math.pi / 2, 4, 'Z'))
    screw(f'kneescrew{t}', knee, Vector((sd * 0.170, 0, 0)), (sd, 0, 0), 0.062, 0.6)
    add(f'kneeguard{t}', knee, plate(curve([(-0.115, 0.115), (0.115, 0.115), (0.142, 0.055), (0.125, -0.085), (0.075, -0.125), (-0.075, -0.125), (-0.125, -0.085), (-0.142, 0.055)], 0.09), lambda x, y: 0.150 - 2.2 * x * x - 1.6 * y * y, h=0.026, depth=0.070, bevel=0.014, grid=0.10), steel(-0.13, 0.12, 0.35, 43 + sd), hull=0.7)
    rivets(f'kneerivets{t}', knee, [(Vector((x, y, 0.176 - 2.2 * x * x - 1.6 * y * y)), (x * 2, y * 2, 1)) for x in (-0.082, 0.082) for y in (-0.062, 0.072)], 0.017)
    add(f'shin{t}', knee, lathe([(0.0, -0.075), (0.120, -0.075), (0.150, -0.105), (0.168, -0.200), (0.188, -0.310), (0.200, -0.375), (0.188, -0.398), (0.0, -0.398)], 16, 0), ochre(-0.44, -0.07, 0.42, 5, 45 + sd, low=-0.36), sharp=45, hull=0.7)
    add(f'shinseam{t}', knee, plate(rect(0.010, 0.24, 0, sd * 0.02, -0.245, 0.13), onto(P[-1], fallback=0.15), h=0.008, depth=0.008, bevel=0.001, grid=0), flat('#3a1c10'), outline=False)
    # The boot: steel, a cap over the toes, a ribbed sole. It turns on the ankle
    foot, A = f'foot{t}', ANKLE
    Bt = A - 0.590
    S_ = [(-0.225, 0.105, -0.440), (-0.200, 0.165, -0.395), (-0.110, 0.208, -0.355), (0.0, 0.222, -0.345), (0.130, 0.220, -0.365), (0.330, 0.190, -0.450)]
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, Bt, n=3.2, segs=12) for z, rx, top in S_]), iron(A - 0.6, A - 0.38), sharp=45, hull=0.7)
    C_ = [(0.155, 0.232, -0.364), (0.180, 0.240, -0.358), (0.270, 0.234, -0.386), (0.350, 0.212, -0.428), (0.405, 0.164, -0.482), (0.420, 0.110, -0.520)]
    add(f'toecap{t}', foot, loft([foot_cut(z, rx, A + top, Bt + 0.012, n=3.2, segs=14) for z, rx, top in C_]), steel(A - 0.6, A - 0.36, 0.12, 50 + sd), sharp=45, hull=0.7)
    V, F = loft([[(x, y, z) for x, z in ((0.205, -0.20), (0.222, 0.10), (0.222, 0.30), (0.150, 0.405), (-0.150, 0.405), (-0.222, 0.30), (-0.222, 0.10), (-0.205, -0.20), (-0.12, -0.235), (0.12, -0.235))] for y in (A - 0.620, A - 0.575)])
    add(f'sole{t}', foot, (V, F), coat('#4d4a55', '#34323c', '#201f28', A - 0.62, A - 0.57, edge_k=0.0), sharp=30, hull=1)
    rivets(f'caprivets{t}', foot, [(Vector((x, A + y, 0.20)), n) for x, y, n in ((-0.236, -0.47, (-1, 0.2, 0)), (0.236, -0.47, (1, 0.2, 0)), (-0.10, -0.362, (0, 1, 0.2)), (0.10, -0.362, (0, 1, 0.2)))], 0.018)


both(leg)
for name, bone, deg, x, y, r in [('helm', 'head', 0, 0.115, 0.190, 0.030), ('helm', 'head', 0, -0.075, 0.205, 0.024), ('helm', 'head', 150, 0.02, 0.09, 0.042),
                                 ('gauntletL', 'elbowL', 0, 0.05, -0.20, 0.036), ('gauntletL', 'elbowL', 180, -0.04, -0.17, 0.044), ('gauntletR', 'elbowR', 180, 0.05, -0.22, 0.044), ('gauntletR', 'elbowR', 90, 0.06, -0.15, 0.034),
                                 ('thighL', 'hipL', 0, -0.05, -0.20, 0.038), ('thighR', 'hipR', 0, 0.06, -0.15, 0.030), ('thighR', 'hipR', 180, -0.02, -0.21, 0.042),
                                 ('shinL', 'kneeL', 0, 0.075, -0.32, 0.036), ('shinL', 'kneeL', 100, 0.02, -0.22, 0.044), ('shinR', 'kneeR', 0, -0.085, -0.24, 0.032), ('shinR', 'kneeR', 180, 0.03, -0.27, 0.050), ('shinR', 'kneeR', 80, 0.0, -0.32, 0.038)]:
    base = next(p for p in P if p.name == name)
    lift = UP if name == 'helm' else Vector()
    turn = Matrix.Rotation(math.radians(deg), 4, 'Y')
    inv = turn.inverted()
    part = helm if name == 'helm' and not deg else onto(Piece('t', bone, [inv @ (v - lift) for v in base.verts], base.faces, None), fallback=0.15)

    def lay(o, x=x, y=y, part=part, turn=turn, lift=lift):
        V, F = plate([p + Vector((x, y)) for p in o], part, **CH)
        return [turn @ v + lift for v in V], F
    chip(f'flake{len(P)}', bone, lay, r, len(P))

# The poses he is seen in (scrapper_poses.json, taken from the boss lab: every
# attack and move): what none of them shows is not exported
with open(KIT + '/scrapper_poses.json') as fh:  # noqa: F821
    SEEN = [{b: Matrix([m[i::4] for i in range(4)]) for b, m in pose.items()} for pose in json.load(fh)]

SC = finish(P, BONES, 'Scrapper', lambda b: 'torso' if b in ('hips', 'chest') else b)
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:40])
