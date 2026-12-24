"""
Dr. Vex's Mk-I, sculpted after promotion/hero/vex-mk1.jpeg (roadmap #3d-vex):
a round hover pod in worn crimson plate over dark gunmetal, a red-hot band
round its middle, a big bone skull with teeth on its front, a riveted glass
cockpit with Vex himself in it, claw arms round a flamethrower and an ice
gun on striped hoses, an eye cannon under the chin, four thrusters below.
It stands on the drawn pod's own bones (src/game/models/vexBones.ts), so its
pose (`poseVex`) moves this one too: every charge, the torn plate, the smoke.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/vex_mk1.py').read(), 'vex', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "VexMk1" (and touches no other); `export_sculpt.py` reads
the scene, hand edits included (hand it this script's ORDER, THICK, EXTRA, FINE).
The glass is no part of it: the game lays its see-through bubble over it.
`L` is x < 0. Every piece is written down upright, in body space or its own
bone's; bones that are turned at rest get theirs turned by `add`.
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

PI = math.pi
P = []

# ── The skeleton (src/game/models/vexBones.ts) ──────────────────────────────

HULL = (1.0, 0.68, 0.88)
GAP_F, GAP = 0.5, 0.07
LEN_U = (TAU - 2 * GAP_F - 3 * GAP) / 4
TORN = GAP_F + LEN_U / 2          # its bearing (from the front, towards +x)


def on(th, az, grow=0.0):
    """The hull's skin grown by `grow`: `th` from the top in half turns, `az` from the front towards +x."""
    a, b, c = (h + grow for h in HULL)
    return Vector((a * math.sin(az) * math.sin(th * PI), b * math.cos(th * PI), c * math.cos(az) * math.sin(th * PI)))


def out(p):
    return Vector((p.x / HULL[0] ** 2, p.y / HULL[1] ** 2, p.z / HULL[2] ** 2)).normalized()


HINGE, WOUND, CRACK_AT = on(0.21, TORN, 0.05), on(0.33, TORN, 0.04), Vector((0.12, 0.46, 0.84))
UNDER = [(-0.3, 0.25), (0.3, 0.25), (-0.3, -0.25), (0.3, -0.25)]
RIG = [('body', None, (0, 0, 0)), ('dome', 'body', (0, 0.62, 0)), ('pilot', 'dome', (0, 0.3, 0.03)), ('handL', 'dome', (-0.27, 0.2, 0.06)), ('handR', 'dome', (0.27, 0.2, 0.06)),
       ('beacon', 'dome', (0, 0.6, 0)), ('clawL', 'body', (-0.86, -0.05, 0.12)), ('clawR', 'body', (0.86, -0.05, 0.12)), ('muzzleL', 'clawL', (0, -0.76, 0.04)), ('muzzleR', 'clawR', (0, -0.78, 0.04))]
RIG += [(f'pin{t}{i}', f'claw{t}', (0, -0.5, 0.04), (0, i / 3 * TAU, 0)) for t in 'LR' for i in range(3)]
RIG += [('cannon', 'body', (0, -0.5, 0.52)), ('orb', 'cannon', (0, 0, 0.36)), ('mortar', 'body', (0, 0.44, -0.6), (-0.55, 0, 0)), ('antL', 'body', (-0.42, 0.55, -0.35), (-0.2, 0, 0.3)),
        ('antR', 'body', (0.42, 0.55, -0.35), (-0.2, 0, -0.3)), ('core', 'body', (0, -0.7, 0)), ('lobL', 'mortar', (-0.13, 0.4, 0)), ('lobR', 'mortar', (0.13, 0.4, 0)), ('tipL', 'antL', (0, 0.5, 0)),
        ('tipR', 'antR', (0, 0.5, 0)), ('plate', 'body', HINGE), ('spark', 'body', WOUND), ('crack', 'body', CRACK_AT), ('sirenL', 'body', (-0.55, 0.53, 0.25)), ('sirenR', 'body', (0.55, 0.53, 0.25)),
        ('lampL', 'sirenL', (0, 0.045, 0)), ('lampR', 'sirenR', (0, 0.045, 0)), ('fume', 'pilot', (0.13, 0.12, 0.06))]
RIG += [(f'puff{i}', 'body', WOUND) for i in range(3)] + [(f'jet{i}', 'body', (x, -0.76, z)) for i, (x, z) in enumerate(UNDER)]
RIG += [(f'jetB{t}', 'body', (sd * 0.36, -0.12, -0.91), (PI / 2, 0, 0)) for sd, t in ((-1, 'L'), (1, 'R'))]
AT = {}
for name, parent, p, *r in RIG:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ trs(p, r[0] if r else (0, 0, 0))
BONES = [(b[0], None, AT[b[0]].to_translation()) for b in RIG]
ORDER = [b[0] for b in RIG]
THICK = 0.022
EXTRA = {'height': [2.2], 'light': [1.24, 1.32, 1.36]}
FINE = '^(skull|tooth|face|pilot|vex|socket|hose|arch|collar|rim$)'       # what the light version keeps more of


def rims(faces):
    """How many open edges run round a shell (a lathe's two ends: 2)."""
    ed = {}
    for f in faces:
        for i in range(len(f)):
            k = tuple(sorted((f[i - 1], f[i])))
            ed[k] = ed.get(k, 0) + 1
    up = {}

    def root(a):
        while up.setdefault(a, a) != a:
            a = up[a]
        return a
    for (a, b), n in ed.items():
        if n == 1:
            up[root(a)] = root(b)
    return len({root(a) for a in list(up)})


def shut(geo):
    """A lathe's pinhole at a radius of nothing becomes a point."""
    at, to, keep = {}, [], []
    for i, v in enumerate(geo[0]):
        k = tuple(round(c / 5e-4) for c in v)
        near = next((at[q] for q in ((k[0] + a, k[1] + b, k[2] + c) for a in (0, -1, 1) for b in (0, -1, 1) for c in (0, -1, 1)) if q in at and (Vector(geo[0][keep[at[q]]]) - Vector(v)).length < 3e-4), None)
        if near is None:
            near = at[k] = len(keep)
            keep.append(i)
        to.append(near)
    F = []
    for f in geo[1]:
        g = [to[i] for i in f]
        g = [i for j, i in enumerate(g) if i != g[j - 1]]
        if len({*g}) > 2:
            F.append(tuple(g))
    return ([geo[0][i] for i in keep], F, *([[geo[2][i] for i in keep]] if len(geo) > 2 else []))


def add(name, bone, geo, paint, m=None, body=False, **k):
    """A piece in its bone's space (or, `body`, in the pod's), painted there."""
    geo = shut(moved(geo, m) if m else geo)
    B = Matrix.Translation(-AT[bone].to_translation()) if body else AT[bone].to_3x3().to_4x4()
    I, N = B.inverted(), B.inverted().to_3x3()
    p = Piece(name, bone, [B @ Vector(v) for v in geo[0]], geo[1], lambda v, n, *a: paint(I @ v, N @ n, *a), tags=geo[2] if len(geo) > 2 else None, **k)
    p.own = Piece(name, bone, geo[0], geo[1], None)
    if rims(geo[1]) == 2 or 'bars' in name:
        p.hub = sum(p.verts, Vector()) / len(p.verts)
    P.append(p)
    return p


def skin(p):
    return Skin(p.own)


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

def sheen(base, light, k):
    """Painted light from the upper left in front, a hard edge to it."""
    W = rgb(light)

    def f(v, n, tag, ao, curv):
        s = 0.60 * n.y - 0.42 * n.x + 0.48 * n.z
        return mix(base(v, n, tag, ao, curv), W, k * max(0, min(1, (s - 0.70) * 4.5)) * ao)
    return f


def worn(base, c, k, at=0.16, f0=9.0):
    """Blotches of another colour: soot, rust, chipped paint."""
    C = rgb(c)

    def f(v, n, tag, ao, curv):
        q = noise.noise(v * f0) + 0.5 * noise.noise(v * f0 * 2.6)
        return mix(base(v, n, tag, ao, curv), C, k * max(0, min(1, (q - at) * 3)))
    return f


def crimson(y0, y1, **k):
    return worn(sheen(coat('#e23a40', '#b81f2c', '#5e0d1a', y0, y1, edge='#ff9a88', edge_k=0.6, crease='#1c0208', **k), '#ff8478', 0.42), '#7a1420', 0.5)


def gun(y0, y1, **k):
    return sheen(coat('#6c7280', '#434853', '#1c1e26', y0, y1, edge='#b9c0ce', edge_k=0.6, crease='#08090c', **k), '#b4bbc9', 0.4)


def rusty(y0, y1):
    return worn(gun(y0, y1), '#6e4426', 0.6, 0.24, 6.0)


def steel(y0, y1, **k):
    return sheen(coat('#d2d7e0', '#8d94a1', '#444955', y0, y1, edge='#ffffff', edge_k=0.6, crease='#121317', **k), '#ffffff', 0.55)


def dark(y0, y1, **k):
    return coat('#3a3d47', '#23252d', '#0f1014', y0, y1, edge='#7f8592', edge_k=0.5, crease='#050507', **k)


def bone(y0, y1, **k):
    return worn(sheen(coat('#fffaf0', '#f2ead8', '#b3a48f', y0, y1, edge='#ffffff', edge_k=0.45, crease='#2c1a1a', **k), '#ffffff', 0.6), '#d6c6aa', 0.4, 0.24, 7.0)


def brass(y0, y1, **k):
    return sheen(coat('#ffc65a', '#c8842a', '#6a3a10', y0, y1, edge='#ffeab0', edge_k=0.6, crease='#1e0e04', **k), '#ffe49a', 0.5)


def yellow(y0, y1):
    return coat('#ffdc52', '#f6b81e', '#b8760c', y0, y1, edge='#fff0a0', edge_k=0.4, crease='#3c2404')


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


def heat(c, r, stops):
    """Unlit, by the distance from `c`: white-hot in the middle."""
    c = Vector(c)
    return lambda v, n, tag, ao, curv: ramp(stops, (v - c).length / r)


RED_HOT = [(0, '#ffffff'), (0.35, '#ffd2c8'), (0.62, '#ff5650'), (1, '#d8101e')]

# ── Shapes ──────────────────────────────────────────────────────────────────


def groove(name, bone_, spots, w=0.007, c='#3c0812', proud=0.005, **k):
    """A panel's seam."""
    V, F, T = tube_on(spots, w=w, proud=proud)
    n = len(spots)
    return add(name, bone_, ([V[i * 5 + j] for i in range(n) for j in (0, 2, 4)],
                             [(i * 3 + j, i * 3 + j + 1, i * 3 + 4 + j, i * 3 + 3 + j) for i in range(n - 1) for j in range(2)]), flat(c), outline=False, **k)


def glint(name, bone_, spots, w=0.014, c='#ffb4a6', **k):
    """A hard, pale stroke of light, drawn out to a point at both ends."""
    V, F, T = tube_on(spots, w=w, proud=0.006)
    n = len(spots)
    for i in range(n):
        q = math.sin(PI * (i + 0.35) / (n - 0.3)) ** 0.6
        for j in range(5):
            o = Vector(spots[i][0])
            V[i * 5 + j] = o.lerp(V[i * 5 + j], q) if j not in (0, 4) else o + (V[i * 5 + j] - o) * q
    return add(name, bone_, ([V[i * 5 + j] for i in range(n) for j in (0, 2, 4)],
                             [(i * 3 + j, i * 3 + j + 1, i * 3 + 4 + j, i * 3 + 3 + j) for i in range(n - 1) for j in range(2)]), flat(c), outline=False, **k)


def turned(p, n):
    """Stand something modelled along +y at p, its top along n."""
    q = Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
    return Matrix.Translation(Vector(p)) @ q


def bolts(name, bone_, spots, r=0.022, paint=None, low=False, **k):
    """Bolt heads on the skin: spots [(point, outward)…]. `low`: a plain hex point."""
    G = []
    for p, n in spots:
        if low:
            V = [turned(p, n) @ Vector(q) for q in ring(0.0, r * 1.05, r * 1.05, segs=6)]
            G.append((V + [Vector(p) + Vector(n).normalized() * r * 0.62], [(6, j, (j + 1) % 6) for j in range(6)]))
            continue
        V, F = moved(lathe([(r * 1.05, -r * 0.4), (r * 0.72, r * 0.55)], 6, 0, cap=False), turned(p, n))
        V.append(Vector(p) + Vector(n).normalized() * r * 0.74)
        G.append((V, F + [(12, 6 + j, 6 + (j + 1) % 6) for j in range(6)]))
    return add(name, bone_, merge(G), paint or flat('#b3b9c6'), outline=False, **k)


def mirrored(o):
    return list(o) + [(-q[0], *q[1:]) for q in o[-2:0:-1]]


U, W = 0.90, 0.75 * PI


def hull_plate(ctrl, grow=0.05, h=0.0, depth=0.06, bevel=0.016, seg=0.20, grid=0.21, back=False, dome=0.0):
    """An outline [(bearing, th)…] cut out of the hull's own skin, `grow` out."""
    o = curve([(q[0] * U, -q[1] * W, *q[2:]) for q in ctrl], seg)
    V, F = plate(o, lambda x, y: grow, h=h, depth=depth, bevel=bevel, grid=grid, back=back, dome=dome)
    return [on(-v.y / W, v.x / U, v.z) for v in V], F


def spot(az, th, grow=0.05):
    p = on(th, az, grow)
    return p, out(p)


def chip(ctrl, surf, h, depth=0.008, seg=0.05, grid=0):
    """`plate` without a rim: what is too thin to show one."""
    V, F = plate(curve(ctrl, seg), surf, h=h, depth=depth, bevel=0.0001, grid=grid)
    n = len(curve(ctrl, seg))
    K = V[:n] + V[3 * n:]
    # (its outline comes first among the face's points)
    return K, [(j, (j + 1) % n, n + (j + 1) % n, n + j) for j in range(n)] + [tuple(i - 2 * n for i in f) for f in F[3 * n:]]


def shell(R):
    """Rows of points skinned on one side only: nobody sees behind it."""
    n = len(R[0])
    return [Vector(p) for r in R for p in r], [(i * n + j, i * n + j + 1, (i + 1) * n + j + 1, (i + 1) * n + j) for i in range(len(R) - 1) for j in range(n - 1)]


def sweep(a0, a1, n, section, cap=True):
    """A section [(grow, y)…] run round the hull at height y."""
    R = []
    for i in range(n + 1):
        az = a0 + (a1 - a0) * i / n
        R.append([on(math.acos(max(-1, min(1, y / (HULL[1] + g)))) / PI, az, g) for g, y in section])
    return loft(R, cap, cap) if cap else shell(R)


def slats(y0, y1, r0, r1, n=8, lean=0.42, fill=0.5, sz=1.0):
    """Hazard stripes: slanted slabs round a cylinder of radius `r1`."""
    # (flat ones: their middle, too, stays clear of the drum)
    r1 = (r1 + 0.0045) / math.cos(PI * fill / n)
    G = []
    for i in range(n):
        R = []
        for k in range(2):
            a = TAU * (i + fill * k) / n
            R.append([(math.sin(a + s) * r, y, math.cos(a + s) * r * sz) for r, y, s in ((r0, y0, 0), (r1, y0, 0), (r1, y1, lean), (r0, y1, lean))])
        # (their far side lies on the drum)
        V, F = loft(R, False, False)
        G.append((V, [f for i, f in enumerate(F) if i % 4 != 3]))
    return merge(G)


def hose(path_, r, n=7, segs=5):
    """A hose in hazard stripes: every other stretch black."""
    path_ = [Vector(q) for q in path_]

    def at(t):
        t *= len(path_) - 1
        i = min(len(path_) - 2, int(t))
        return path_[i].lerp(path_[i + 1], t - i)
    Q, T = [], []
    for i in range(n):
        for k, t in ((i, i / n + 0.002), (i, (i + 1) / n - 0.002)):
            Q.append(at(t))
            T += [float(i % 2)] * segs
    V, F = tube(Q, r, segs)
    Y, K = yellow(-0.5, 0.0), dark(-0.5, 0.0)
    return (V, F, T + [0.0, float((n - 1) % 2)]), lambda v, nn, tag, ao, curv: (K if tag > 0.5 else Y)(v, nn, 0, ao, 0)


FWD = (PI / 2, 0, 0)             # what is modelled along +y, looking ahead

# ── The hull: dark inside, plates over it ───────────────────────────────────

add('hull', 'body', ellipsoid(*HULL, 22, 10), dark(-0.7, 0.6), hull=0.5)
CR, GR = crimson(0.10, 0.66), rusty(-0.62, -0.10)
TOP, LOW = 0.205, 0.436


def carapace(i):
    a0 = GAP_F + i * (LEN_U + GAP)
    a1 = a0 + LEN_U
    torn = i == 0
    b = 'plate' if torn else 'body'
    geo = hull_plate([(a0, TOP), (a1, TOP), (a1, LOW), (a0, LOW)], 0.052, depth=0.030 if torn else 0.07, back=torn)
    D = dark(0.1, 0.6)
    add(f'carapace{i}', b, geo, (lambda v, n, tag, ao, curv: (D if n.dot(out(v)) < -0.3 else CR)(v, n, tag, ao, curv)) if torn else CR, body=True, sharp=32, hull=0.9)
    # Bolts in its corners, a seam across it, a stroke of light
    bolts(f'carabolts{i}', b, [spot(a, th, 0.052) for a in (a0 + 0.09, a1 - 0.09) for th in (TOP + 0.030, LOW - 0.028)] + [spot((a0 + a1) / 2, LOW - 0.028, 0.052)], body=True, low=True)
    mid = a0 + LEN_U * (0.40 if i % 2 else 0.60)
    q = lambda c, s=0.12: path(lambda a, th: spot(a, th, 0.052), c, s)  # noqa: E731
    groove(f'seam{i}', b, q([(mid, TOP + 0.008), (mid, 0.30), (mid + (0.14 if i % 2 else -0.14), 0.335), (mid + (0.14 if i % 2 else -0.14), LOW - 0.008)]), body=True)
    glint(f'shine{i}', b, q([(a0 + 0.16, TOP + 0.026), (a0 + 0.16 + LEN_U * 0.30, TOP + 0.026)], 0.09), body=True)
    if i in (0, 3):
        # A grille ahead of the seam, three slots behind it
        s = 1 if i == 0 else -1
        g0 = s * (GAP_F + 0.30)
        o = [(g0, 0.285), (g0 + s * 0.24, 0.285), (g0 + s * 0.24, 0.385), (g0, 0.385)]
        add(f'grille{i}', b, hull_plate(o, 0.052, h=0.006, depth=0.02, bevel=0.004, grid=0), flat('#17141a'), body=True, outline=False)
        for k in range(4):
            groove(f'bar{i}{k}', b, q([(g0 + s * (0.045 + 0.05 * k), 0.293), (g0 + s * (0.045 + 0.05 * k), 0.377)], 0.3), w=0.013, c='#aeb5c2', proud=0.018, body=True)
        c = s * (GAP_F + LEN_U - 0.26)
        for k in range(3):
            th = 0.275 + 0.045 * k
            groove(f'slot{i}{k}', b, q([(c - 0.13, th), (c, th), (c + 0.13, th)], 0.3), w=0.021, c='#1a0509', body=True)
    for k, (da, th) in enumerate(((0.30, 0.395), (0.92, 0.252), (0.74, 0.402))):
        groove(f'nick{i}{k}', b, q([(a0 + da, th), (a0 + da + 0.08, th + (0.012 if k % 2 else -0.010))]), w=0.008, c='#ff8d7c' if k % 2 else '#5a0f1a', body=True)


for i in range(4):
    carapace(i)

# What the torn plate leaves open: red-hot works behind three ribs
a0, a1 = GAP_F + 0.10, GAP_F + LEN_U - 0.10
add('ember', 'body', hull_plate([(a0, 0.235), (a1, 0.235), (a1, 0.408), (a0, 0.408)], 0.003, depth=0.03, bevel=0.002, grid=0.13),
    lambda v, n, tag, ao, curv: ramp([(0, '#3a0408'), (0.35, '#a30c14'), (0.65, '#ff4a1c'), (1, '#ffd070')], 0.5 + 0.9 * noise.noise(v * 8.0)), body=True, glow=True, outline=False)
for k in range(3):
    a = a0 + (a1 - a0) * (0.2 + 0.3 * k)
    add(f'rib{k}', 'body', hull_plate([(a - 0.045, 0.222), (a + 0.045, 0.222), (a + 0.045, 0.420), (a - 0.045, 0.420)], 0.012, depth=0.03, bevel=0.005, grid=0), dark(0.1, 0.6), body=True, outline=False)

# The gunmetal skirt: five plates, a lamp and bolts on each
lenL = (TAU - 2 * GAP_F - 4 * GAP) / 5
for i in range(5):
    a0 = GAP_F + i * (lenL + GAP)
    a1 = a0 + lenL
    add(f'skirt{i}', 'body', hull_plate([(a0, 0.566), (a1, 0.566), (a1 - 0.03, 0.765), (a0 + 0.03, 0.765)], 0.050, depth=0.07), GR, sharp=32, hull=0.9)
    bolts(f'skirtbolts{i}', 'body', [spot(a, th) for a in (a0 + 0.10, a1 - 0.10) for th in (0.598, 0.735)], low=True)
    m = (a0 + a1) / 2
    p, n = spot(m, 0.665)
    add(f'lamprim{i}', 'body', lathe([(0.062, 0.000), (0.056, 0.018), (0.040, 0.014)], 8, 0, cap=False), dark(-0.5, -0.3), turned(p, n), outline=False)
    add(f'lamp{i}', 'body', lathe([(0.043, 0.010), (0.026, 0.026), (0, 0.030)], 8, 0, cap=False), heat(p + n * 0.034, 0.05, RED_HOT), turned(p, n), glow=True, outline=False)
    q = lambda c: path(lambda a, th: spot(a, th), c, 0.12)  # noqa: E731
    groove(f'skirtseam{i}', 'body', q([(m + 0.20, 0.574), (m + 0.20, 0.64), (m + 0.12, 0.68), (m + 0.12, 0.758)]), c='#101218')
    glint(f'skirtshine{i}', 'body', q([(a0 + 0.20, 0.590), (a0 + 0.52, 0.590)]), w=0.010, c='#aab2c2')

# ── The band: a red-hot tube round his middle, open at the face ─────────────

B0, B1 = 0.47, TAU - 0.47
add('band', 'body', sweep(B0 + 0.10, B1 - 0.10, 28, [(0.050, 0.077), (0.088, 0.046), (0.102, 0.0), (0.088, -0.046), (0.050, -0.077)], False),
    lambda v, n, tag, ao, curv: ramp([(0, '#ffe2d8'), (0.30, '#ff8a80'), (0.55, '#ff3a40'), (1, '#c00c1c')], abs(v.y - 0.018) / 0.085), glow=True, outline=False, sharp=80)
for s, t in ((1, 'top'), (-1, 'low')):
    add(f'rail{t}', 'body', sweep(B0 + 0.06, B1 - 0.06, 28, [(0.040, s * 0.072), (0.080, s * 0.080), (0.072, s * 0.110), (0.0, s * 0.116)], False), gun(-0.13, 0.13), sharp=36, hull=0.8)
for k, az in enumerate((2.30, PI, TAU - 2.30)):
    add(f'strap{k}', 'body', sweep(az - 0.055, az + 0.055, 1, [(0.02, 0.124), (0.094, 0.120), (0.122, 0.070), (0.122, -0.070), (0.094, -0.120), (0.02, -0.124)]), crimson(-0.2, 0.2), sharp=30, outline=False)
    bolts(f'strapbolts{k}', 'body', [(on(0.5, az, 0.122) + Vector((0, y, 0)), out(on(0.5, az))) for y in (-0.045, 0.045)], 0.020)


def clamp(sd, t):
    # Where it meets the face: a crimson drum with a hex bolt in it
    p = on(0.5, sd * 0.50, 0.055)
    m = turned(p, Vector((sd * 0.62, 0, 0.78)))
    add(f'clamp{t}', 'body', lathe([(0.108, -0.08), (0.112, 0.030), (0.094, 0.052), (0.064, 0.050), (0.060, 0.036), (0, 0.036)], 11, 0, cap=False), crimson(-0.12, 0.13), m, sharp=36, hull=0.7)
    bolts(f'clampbolt{t}', 'body', [(m @ Vector((0, 0.036, 0)), m.to_3x3() @ Vector((0, 1, 0)))], 0.044)


both(clamp)

# ── The skull ───────────────────────────────────────────────────────────────


def bump(x, y, cx, cy, rx, ry):
    return math.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2)


def dome_(x, y, cy, rx, ry):
    return math.sqrt(max(0.0, 1 - (x / rx) ** 2 - ((y - cy) / ry) ** 2))


def face_z(x, y):
    """The skull's front: the hull's own skin, and a cranium and a jaw swelling out of it."""
    a, b, c = (h + 0.060 for h in HULL)
    z = c * math.sqrt(max(0.05, 1 - (x / a) ** 2 - (y / b) ** 2))
    X = abs(x)
    cran, jaw = 0.150 * dome_(x, y, 0.27, 0.54, 0.40), 0.185 * dome_(x, y, -0.17, 0.36, 0.33)
    z += math.log(math.exp(cran * 26) + math.exp(jaw * 26)) / 26 - 0.02
    # Sockets sink in, cheekbones and the brow stand out, the temples hollow
    return z - 0.050 * bump(X, y, 0.190, 0.205, 0.11, 0.10) + 0.030 * bump(X, y, 0.34, 0.045, 0.09, 0.06) + 0.022 * bump(X, y, 0.17, 0.375, 0.17, 0.05) - 0.026 * bump(X, y, 0.45, 0.24, 0.06, 0.10) - 0.03 * bump(X, y, 0.33, -0.12, 0.07, 0.07)


o = [(0.0, 0.590), (0.20, 0.590, 's'), (0.41, 0.520, 's'), (0.505, 0.340, 's'), (0.480, 0.180, 's'), (0.440, 0.090), (0.425, -0.010, 's'), (0.350, -0.065), (0.318, -0.150), (0.318, -0.265, 's'), (0.235, -0.390, 's'), (0.10, -0.420, 's'), (0.0, -0.412)]
BN = bone(-0.42, 0.62)
SKULL = add('skull', 'body', plate(curve(mirrored(o), 0.066), face_z, h=0.030, depth=0.13, bevel=0.026, grid=0.054), BN, sharp=70, hull=0.7)
SK = skin(SKULL)
F_ = SK.front
fz = lambda x, y: F_(x, y)[0].z  # noqa: E731


def on_face(name, ctrl, h, paint, seg=0.05, grid=0, sd=1, **k):
    return add(name, 'body', chip([(sd * q[0], *q[1:]) for q in ctrl], fz, h, 0.01, seg, grid), paint, **k)


PIT = coat('#3a1018', '#1d070c', '#0a0204', 0.06, 0.34, edge_k=0.0)
SOCKET = [(0.070, 0.165), (0.085, 0.255, 's'), (0.170, 0.318, 's'), (0.292, 0.318, 's'), (0.325, 0.205, 's'), (0.275, 0.095, 's'), (0.165, 0.078, 's'), (0.085, 0.100, 's')]


def eye(sd, t):
    # A dark socket in a ring of bone, a red-hot lens in it, a slab of a brow
    on_face(f'socket{t}', SOCKET, 0.006, PIT, seg=0.07, grid=0.07, sd=sd, outline=False)
    ring_ = [F_(q.x, q.y) for q in curve([(sd * q[0], *q[1:]) for q in SOCKET], 0.064)]
    V, F, T = tube_on(ring_, w=0.036, proud=0.034, closed=True)
    add(f'skullrim{t}', 'body', (V, [f for i, f in enumerate(F) if i % 5 != 4]), BN, sharp=80, outline=False)
    c = Vector((sd * 0.186, 0.200, fz(sd * 0.186, 0.200) + 0.012))
    m = Matrix.Translation(c) @ trs(r=(PI / 2 - 0.05, 0, -sd * 0.12))
    add(f'eyering{t}', 'body', lathe([(0.088, -0.004), (0.082, 0.018), (0.062, 0.016)], 12, 0, cap=False), dark(0.1, 0.3), m, outline=False)
    add(f'eye{t}', 'body', lathe([(0.066, 0.008), (0.044, 0.034), (0, 0.045)], 12, 0, cap=False), heat(c + Vector((0, 0, 0.050)), 0.080, RED_HOT), m, glow=True, outline=False)
    b = [(0.040, 0.268), (0.052, 0.352), (0.335, 0.462), (0.362, 0.372)]
    add(f'brow{t}', 'body', plate(curve([(sd * x, y) for x, y in b], 0.16), fz, h=0.066, depth=0.02, bevel=0.016, grid=0), crimson(0.24, 0.48), sharp=30, hull=1, thin=0.012)
    glint(f'browshine{t}', 'body', [(F_(sd * x, y)[0] + Vector((0, 0, 0.066)), Vector((0, 0.3, 1))) for x, y in ((0.085, 0.340), (0.16, 0.370), (0.25, 0.405))], w=0.010)
    # Nose and cheek
    on_face(f'nose{t}', [(0.012, 0.052), (0.050, 0.030, 's'), (0.072, -0.040, 's'), (0.036, -0.056, 's'), (0.012, -0.022)], 0.006, PIT, sd=sd, seg=0.05, outline=False)
    groove(f'cheekline{t}', 'body', path(lambda x, y: F_(sd * x, y), [(0.300, 0.030), (0.245, -0.010), (0.235, -0.060)], 0.05), w=0.007, c='#8a7462')


both(eye)

# The grin: a dark mouth, big blocks of teeth, one lost
grin = [(0.0, -0.142), (0.14, -0.134), (0.262, -0.100), (0.290, -0.150), (0.262, -0.262, 's'), (0.150, -0.330, 's'), (0.0, -0.340)]
on_face('mouth', mirrored(grin), 0.006, coat('#30080e', '#170406', '#080102', -0.34, -0.1, edge_k=0.0), seg=0.08, grid=0.075, outline=False)
TEETH = bone(-0.36, -0.06)


def tooth(name, x, y, w, h):
    p, n = F_(x, y)
    m = Matrix.Translation(p + Vector((0, 0, 0.016))) @ trs(r=(0, max(-0.75, min(0.75, math.atan2(n.x, n.z))), 0))
    # (a block with its front edges cut off, open behind)
    rect = lambda k, z: [(-w / 2 + k, -h / 2 + k, z), (w / 2 - k, -h / 2 + k, z), (w / 2 - k, h / 2 - k, z), (-w / 2 + k, h / 2 - k, z)]  # noqa: E731
    V, F = loft([rect(0, -0.026), rect(0, 0.012), rect(0.013, 0.026)], False, False)
    add(name, 'body', (V, F + [(8, 9, 10, 11)]), TEETH, m, sharp=30, outline=False)


for i in range(8):
    x = (i - 3.5) * 0.069
    e = abs(i - 3.5) / 3.5
    tooth(f'toothu{i}', x * (1 - 0.05 * e), -0.178 + 0.050 * e ** 2, 0.064 - 0.010 * e, 0.112 - 0.030 * e)
for i in range(7):
    if i == 5:
        continue
    x = (i - 3) * 0.067
    e = abs(i - 3) / 3
    tooth(f'toothl{i}', x * (1 - 0.06 * e), -0.296 + 0.052 * e ** 2, 0.060 - 0.008 * e, 0.082 - 0.016 * e)
groove('gumline', 'body', path(F_, [(-0.24, -0.062), (-0.12, -0.092), (0.12, -0.092), (0.24, -0.062)], 0.06), w=0.007, c='#9a8470')

# Old cracks, bolts, a steel fitting in the temple
for k, c in enumerate(([(-0.30, 0.555), (-0.24, 0.505), (-0.27, 0.470)], [(-0.24, 0.505), (-0.17, 0.490)], [(0.05, -0.352), (0.075, -0.385)], [(-0.385, 0.060), (-0.35, 0.020), (-0.365, -0.02)], [(-0.02, 0.575), (0.01, 0.535)])):
    groove(f'faceline{k}', 'body', path(F_, c, 0.05), w=0.0065, c='#7c6858')
bolts('facebolts', 'body', [F_(x, y) for x, y in ((-0.425, 0.400), (-0.455, 0.230), (0.455, 0.250), (-0.265, -0.300), (0.265, -0.300))], 0.022)
glint('faceshine', 'body', path(F_, [(-0.33, 0.500), (-0.24, 0.545), (-0.12, 0.560)], 0.05), w=0.014, c='#ffffff')
p, n = F_(0.395, 0.420)
add('temple', 'body', lathe([(0.058, -0.02), (0.060, 0.014), (0.050, 0.027), (0.034, 0.025), (0.030, 0.010), (0, 0.010)], 9, 0, cap=False), steel(0.35, 0.5), turned(p, n), sharp=36, hull=0.6)
bolts('templebolt', 'body', [(p + n * 0.010, n)], 0.020, flat('#5a606c'))

# Phase 2: his forehead splits (a bone of its own, hidden until then)
for k, (c, w) in enumerate((([(0.215, 0.568), (0.150, 0.530), (0.185, 0.488), (0.085, 0.455), (0.105, 0.405), (0.020, 0.352), (0.030, 0.290)], 0.017), ([(0.150, 0.530), (0.085, 0.545)], 0.010), ([(0.185, 0.488), (0.250, 0.480)], 0.011), ([(0.085, 0.455), (0.020, 0.470)], 0.010))):
    groove(f'crack{k}', 'crack', path(F_, c, 0.06), w=w, c='#16050a', proud=0.013, body=True)

# ── Below: a hazard ring, the belly, four thrusters round the core ──────────

SZ = 0.90
add('hazard', 'body', lathe([(0.60, -0.500), (0.665, -0.508), (0.655, -0.566), (0.560, -0.590)], 24, 0, sz=SZ, cap=False), dark(-0.62, -0.48), sharp=40, hull=0.7)
add('hazardbars', 'body', slats(-0.562, -0.512, 0.62, 0.665, 16, 0.10, 0.5, SZ), yellow(-0.60, -0.48), outline=False)
add('belly', 'body', lathe([(0.60, -0.560), (0.56, -0.602), (0.40, -0.648), (0.20, -0.690)], 20, 0, sz=SZ, cap=False), gun(-0.72, -0.52), sharp=40, hull=0.7)
FIRE = [(0, '#fffbe2'), (0.22, '#ffe27a'), (0.5, '#ffa02c'), (0.8, '#ff5420'), (1, '#e02a18')]
for i, (x, z) in enumerate(UNDER):
    m = Matrix.Translation((x, 0, z))
    add(f'nozzle{i}', 'body', lathe([(0.100, -0.590), (0.124, -0.612), (0.122, -0.642), (0.104, -0.652), (0.118, -0.700), (0.143, -0.760), (0.108, -0.728)], 11, 0, cap=False), rusty(-0.78, -0.55), m, sharp=36, hull=0.8)
    add(f'lip{i}', 'body', lathe([(0.121, -0.704), (0.150, -0.734), (0.134, -0.744)], 11, 0, cap=False), brass(-0.75, -0.70), m, outline=False)
    add(f'burn{i}', 'body', lathe([(0.112, -0.735), (0, -0.722)], 11, 0, cap=False), heat((x, -0.722, z), 0.115, [(0, '#ffffff'), (0.6, '#ffd870'), (1, '#ff7a20')]), m, glow=True, outline=False)


def flame(name, bone_, r, length):
    G = []
    for k, (rr, ll) in enumerate(((r, length), )):
        R, T = [], []
        for t, w in ((0.0, 0.80), (0.12, 1.0), (0.32, 0.92), (0.55, 0.62), (0.78, 0.30)):
            R.append([(math.sin(TAU * j / 8) * rr * w * (1.12 if j % 2 else 0.90), -t * ll - (0.03 * ll * (j % 2)), math.cos(TAU * j / 8) * rr * w * (1.12 if j % 2 else 0.90)) for j in range(8)])
            T += [t] * 8
        V, F = loft(R)
        V[-1] = Vector((0, -ll, 0))
        G.append((V, F, T + [0.0, 1.0]))
    return add(name, bone_, G[0], lambda v, n, tag, ao, curv: ramp(FIRE, tag * 1.1), glow=True, outline=False)


for i in range(4):
    flame(f'jet{i}', f'jet{i}', 0.088, 0.36)
add('corering', 'body', lathe([(0.205, -0.684), (0.200, -0.724), (0.165, -0.730), (0.146, -0.700)], 14, 0, cap=False), steel(-0.74, -0.66), sharp=40, hull=0.6)
add('core', 'core', ellipsoid(0.140, 0.140, 0.140, 10, 6), heat((0, -0.15, 0), 0.20, RED_HOT), Matrix.Translation((0, -0.02, 0)), glow=True, outline=False)

# ── Behind: fins, two thrusters, the mortars ────────────────────────────────


def tail(sd, t):
    o = [(-0.20, -0.16), (-0.24, 0.10), (-0.12, 0.29), (0.05, 0.27), (0.17, -0.16)]
    m = trs((sd * 0.52, 0.50, -0.58), (0.18, sd * 0.42, -sd * 0.52)) @ trs(r=(0, PI / 2, 0))
    V, F = plate(curve(o, 0.2), lambda x, y: 0.0, h=0.034, depth=0.034, bevel=0.014, grid=0, back=True)
    add(f'fin{t}', 'body', (V, F), crimson(0.35, 0.80), m, sharp=30, hull=1)
    o = [(-0.15, -0.02), (-0.16, 0.10), (-0.09, 0.20), (0.02, 0.19), (0.08, -0.02)]
    V, F = chip(o, lambda x, y: 0.034, 0.006, 0.006, 0.2)
    add(f'fininlay{t}', 'body', ([Vector((v.x, v.y, sd * v.z)) for v in V], F), dark(0.3, 0.8), m, outline=False)
    m = trs((sd * 0.36, -0.12, -0.70), (-PI / 2, 0, 0))
    add(f'rear{t}', 'body', lathe([(0.125, -0.02), (0.125, 0.08), (0.108, 0.095), (0.118, 0.14), (0.143, 0.204), (0.108, 0.172)], 11, 0, cap=False), gun(-0.28, 0.04), m, sharp=36, hull=0.8)
    add(f'rearlip{t}', 'body', lathe([(0.120, 0.146), (0.150, 0.178), (0.134, 0.190)], 11, 0, cap=False), brass(-0.28, 0.04), m, outline=False)
    add(f'rearburn{t}', 'body', lathe([(0.112, 0.180), (0, 0.170)], 11, 0, cap=False), heat((sd * 0.36, -0.12, -0.87), 0.115, [(0, '#ffffff'), (0.6, '#ffd870'), (1, '#ff7a20')]), m, glow=True, outline=False)
    flame(f'jetB{t}', f'jetB{t}', 0.090, 0.38)
    # A mortar: a banded tube, a hot well
    m = trs((sd * 0.13, 0, 0))
    add(f'mortar{t}', 'mortar', lathe([(0.090, 0.05), (0.090, 0.300), (0.104, 0.312), (0.104, 0.366), (0.092, 0.378), (0.066, 0.374), (0.062, 0.338)], 11, 0, cap=False), gun(0.0, 0.40), m, sharp=36, hull=0.7)
    add(f'mortarbars{t}', 'mortar', moved(slats(0.200, 0.270, 0.080, 0.090, 6, 0.35), m), yellow(0.16, 0.30), outline=False)
    add(f'mortarwell{t}', 'mortar', lathe([(0.063, 0.346), (0, 0.342)], 10, 0, cap=False), heat((sd * 0.13, 0.342, 0), 0.066, [(0, '#fff2c0'), (1, '#ff8a20')]), m, glow=True, outline=False)
    add(f'lob{t}', f'lob{t}', ellipsoid(0.080, 0.080, 0.080, 9, 5), heat((0, 0.09, 0), 0.17, FIRE), glow=True, outline=False)


both(tail)
add('rack', 'mortar', rbox(0.50, 0.17, 0.30, 0.03, 1), rusty(-0.10, 0.12), sharp=30, hull=1)
bolts('rackbolts', 'mortar', [((x, y, -0.150), (0, 0, -1)) for x in (-0.20, 0.20) for y in (-0.03, 0.05)], low=True)
add('rackplate', 'mortar', rbox(0.26, 0.10, 0.03, 0.008, 1), crimson(-0.08, 0.10), Matrix.Translation((0, 0.005, -0.150)), sharp=30, outline=False)


# ── Tesla masts ─────────────────────────────────────────────────────────────

def mast(sd, t):
    a = f'ant{t}'
    add(f'mastfoot{t}', a, lathe([(0.088, -0.05), (0.088, 0.030), (0.070, 0.050), (0.042, 0.066), (0.024, 0.110), (0.022, 0.440), (0.036, 0.462)], 8, 0, cap=False), gun(0.0, 0.5), sharp=40, hull=0.8)
    for i in range(3):
        r, y = 0.062 - 0.007 * i, 0.165 + 0.080 * i
        add(f'coil{t}{i}', a, lathe([(0.020, y - 0.018), (r, y - 0.007), (r, y + 0.007), (0.020, y + 0.018)], 8, 0, cap=False), brass(y - 0.03, y + 0.03), sharp=60, outline=False)
    add(f'tip{t}', f'tip{t}', ellipsoid(0.066, 0.066, 0.066, 9, 6), heat((-0.02, 0.03, 0.03), 0.11, [(0, '#ffffff'), (0.4, '#fff6b0'), (0.75, '#ffd848'), (1, '#f0a01c')]), Matrix.Translation((0, 0.015, 0)), glow=True, outline=False)


both(mast)

# ── The eye cannon under his chin ───────────────────────────────────────────

add('gunball', 'cannon', ellipsoid(0.160, 0.160, 0.160, 12, 7), dark(-0.16, 0.16), hull=0.6)
CF = trs(r=FWD)
add('guncup', 'cannon', lathe([(0.146, 0.072), (0.158, 0.096), (0.142, 0.126), (0.074, 0.134)], 12, 0, cap=False), crimson(-0.15, 0.15), CF, sharp=36, hull=0.6)
add('gunbarrel', 'cannon', lathe([(0.080, 0.12), (0.080, 0.24), (0.102, 0.250), (0.106, 0.300), (0.096, 0.322), (0.071, 0.318), (0.068, 0.290)], 12, 0, cap=False), steel(-0.11, 0.11), CF, sharp=36, hull=0.8)
add('gunbars', 'cannon', moved(slats(0.150, 0.215, 0.070, 0.080, 6, 0.35), CF), yellow(-0.09, 0.09), outline=False)
add('gunlens', 'cannon', lathe([(0.071, 0.302), (0.050, 0.322), (0, 0.334)], 12, 0, cap=False), heat((0, 0, 0.334), 0.078, RED_HOT), CF, glow=True, outline=False)
add('orb', 'orb', ellipsoid(0.090, 0.090, 0.090, 10, 6), heat((-0.02, 0.03, 0.09), 0.17, [(0, '#ffffff'), (0.45, '#ffc4d6'), (0.8, '#ff5a8a'), (1, '#e0285e')]), glow=True, outline=False)


# ── Claw arms ───────────────────────────────────────────────────────────────

def arm(sd, t):
    c = f'claw{t}'
    add(f'shoulder{t}', c, ellipsoid(0.19, 0.19, 0.19, 10, 6), dark(-0.2, 0.2), hull=0.5)
    at = trs((sd * 0.045, 0.02, 0), (0, 0, -sd * 0.45))
    D = add(f'pad{t}', c, lathe([(0.0, 0.265), (0.100, 0.248), (0.185, 0.194), (0.240, 0.108), (0.258, 0.006)][::-1], 14, 0, cap=False), crimson(-0.05, 0.30), at, sharp=50, hull=0.8)
    add(f'padband{t}', c, lathe([(0.250, 0.016), (0.264, 0.012), (0.270, -0.050), (0.205, -0.054)], 16, 0, cap=False), dark(-0.12, 0.10), at, sharp=40, hull=0.7)
    add(f'padbars{t}', c, moved(slats(-0.044, 0.008, 0.235, 0.268, 11, sd * 0.16), at), yellow(-0.14, 0.12), outline=False)
    K = skin(D)
    o_ = at.to_translation()
    bolts(f'padbolts{t}', c, [K.cast(o_ + d * 2, -d) for d in (Vector((sd * math.sin(a) * 0.85, 0.52, math.cos(a) * 0.85)).normalized() for a in (0.0, 0.8, 1.6, 2.4, 3.1))], 0.024, low=True)
    sh = [K.cast(o_ + d * 2, -d) for d in (Vector((math.sin(a) * 0.6, 0.62, math.cos(a) * 0.6)).normalized() for a in (-1.0, -0.65, -0.3))]
    if sd < 0:
        glint(f'padshine{t}', c, sh, w=0.018)
    # The arm: a ram in a sleeve, a striped hose beside it
    add(f'ram{t}', c, lathe([(0.070, -0.10), (0.096, -0.18), (0.098, -0.290), (0.052, -0.302), (0.052, -0.40)], 10, 0, cap=False), gun(-0.42, -0.12), sharp=40, hull=0.7)
    add(f'ramring{t}', c, lathe([(0.090, -0.213), (0.110, -0.235), (0.090, -0.257)], 10, 0, cap=False), steel(-0.27, -0.20), outline=False)
    H, HP = hose([(sd * 0.05, -0.05, 0.200), (sd * 0.10, -0.15, 0.285), (sd * 0.11, -0.26, 0.300), (sd * 0.08, -0.36, 0.255), (sd * 0.03, -0.425, 0.160)], 0.038, 8, 6)
    add(f'hose{t}', c, H, HP, sharp=60, hull=0.8)
    # The wrist: a drum with a hazard belt, where the claws hang
    w = Matrix.Translation((0, 0, 0.04))
    add(f'wrist{t}', c, lathe([(0.050, -0.375), (0.120, -0.385), (0.150, -0.410), (0.150, -0.550), (0.128, -0.572), (0.080, -0.574)], 13, 0, cap=False), gun(-0.60, -0.36), w, sharp=40, hull=0.8)
    add(f'wristbars{t}', c, moved(slats(-0.505, -0.450, 0.135, 0.150, 8, 0.30), w), yellow(-0.54, -0.40), outline=False)
    if sd < 0:
        # The flamethrower: a ribbed barrel, a burnt copper mouth, its fuel
        add('flamer', c, lathe([(0.086, -0.56), (0.092, -0.600), (0.110, -0.612), (0.092, -0.630), (0.094, -0.680)], 11, 0, cap=False), dark(-0.70, -0.56), w, sharp=36, hull=0.7)
        add('flamermouth', c, lathe([(0.088, -0.660), (0.110, -0.670), (0.114, -0.706), (0.098, -0.714), (0.082, -0.690)], 11, 0, cap=False), brass(-0.72, -0.65), w, sharp=36, outline=False)
        add('flamerglow', c, lathe([(0.085, -0.694), (0, -0.680)], 11, 0, cap=False), heat((0, -0.680, 0.04), 0.09, [(0, '#fff6cc'), (0.6, '#ffb63c'), (1, '#ff6a1c')]), w, glow=True, outline=False)
        add('muzzleL', 'muzzleL', ellipsoid(0.10, 0.10, 0.10, 10, 6), heat((0, 0.06, 0.05), 0.19, FIRE), glow=True, outline=False)
    else:
        # The ice gun: crystals round a frozen core
        add('icer', c, lathe([(0.086, -0.56), (0.104, -0.592), (0.112, -0.640), (0.094, -0.664), (0.040, -0.655)], 11, 0, cap=False), gun(-0.68, -0.56), w, sharp=36, hull=0.7)
        G = [crystal((0, -0.63, 0.04), (0, -1, 0), 0.190, 0.044, seed=3)]
        for i in range(4):
            a = TAU * i / 4 + 0.3
            G.append(crystal((math.cos(a) * 0.058, -0.635, 0.04 + math.sin(a) * 0.058), (math.cos(a) * 0.42, -1, math.sin(a) * 0.42), 0.150 + 0.03 * (i % 2), 0.028, sides=4, seed=11 + i))
        add('icecore', c, merge(G), ice(), glow=True, outline=False, sharp=20)
        add('muzzleR', 'muzzleR', ellipsoid(0.10, 0.10, 0.10, 10, 6), heat((0, 0.06, 0.05), 0.19, [(0, '#ffffff'), (0.5, '#c8f6ff'), (1, '#5cc4ff')]), glow=True, outline=False)
    # Its bottle, strapped on
    cn = trs((sd * 0.165, -0.33, -0.03), (0, 0, sd * 0.10))
    can = coat('#ff6a5c', '#d22a34', '#7a0f1c', -0.45, -0.2, edge='#ffc0b0', edge_k=0.3) if sd < 0 else coat('#c4f2ff', '#58b8ec', '#22649c', -0.45, -0.2, edge='#ffffff', edge_k=0.3)
    add(f'bottle{t}', c, lathe([(0.0, -0.125), (0.044, -0.108), (0.060, -0.074), (0.060, 0.070), (0.040, 0.104), (0.018, 0.112), (0.014, 0.137)], 8, 0, cap=False), can, cn, sharp=50, hull=0.7)
    add(f'bottlestrap{t}', c, lathe([(0.056, -0.024), (0.068, -0.018), (0.068, 0.018), (0.056, 0.024)], 8, 0, cap=False), yellow(-0.37, -0.29), cn, outline=False)
    add(f'bracket{t}', c, box(0.11, 0.050, 0.060), dark(-0.38, -0.28), Matrix.Translation((sd * 0.095, -0.33, 0.0)), outline=False)
    for i in range(3):
        f = f'pin{t}{i}'
        add(f'knuckle{f}', f, moved(lathe([(0.050, -0.050), (0.050, 0.050)], 8, 0), trs((0, 0.0, 0.165), (0, 0, PI / 2))), dark(-0.05, 0.05), sharp=36, outline=False)
        # Two plates of a finger, bent at a joint, flared at the end like a chisel

        def bar(rows):
            R = []
            for y, z, w_, d, lean in rows:
                e, u = Vector((0, math.sin(lean), math.cos(lean))) * d, Vector((w_, 0, 0))
                q = Vector((0, y, z))
                R.append([q - u * 0.7 - e, q - u - e * 0.4, q - u + e * 0.4, q - u * 0.7 + e, q + u * 0.7 + e, q + u + e * 0.4, q + u - e * 0.4, q + u * 0.7 - e])
            return loft(R)
        ST = steel(-0.36, 0.02)
        add(f'finger{f}', f, bar([(-0.020, 0.172, 0.034, 0.030, 0.1), (-0.090, 0.196, 0.040, 0.030, 0.1), (-0.175, 0.202, 0.032, 0.024, 0.0)]), ST, sharp=34, hull=1)
        add(f'talon{f}', f, bar([(-0.150, 0.206, 0.026, 0.026, -0.3), (-0.215, 0.190, 0.034, 0.024, -0.5), (-0.290, 0.142, 0.046, 0.016, -0.55), (-0.345, 0.098, 0.056, 0.006, -0.6)]), ST, sharp=34, hull=1)
        bolts(f'joint{f}', f, [((s * 0.034, -0.160, 0.204), (s, 0, 0)) for s in (-1, 1)], 0.022, flat('#5a606c'), low=True)


both(arm)

# ── The cockpit: a riveted ring and two arches; the glass is the game's ─────

add('neck', 'body', lathe([(0.640, 0.500), (0.600, 0.560), (0.500, 0.575)], 24, 0, sz=0.93, cap=False), gun(0.48, 0.60), sharp=36, hull=0.7)
add('collar', 'dome', lathe([(0.500, -0.085), (0.512, -0.060), (0.508, 0.004), (0.480, 0.016)], 24, 0, cap=False), crimson(-0.10, 0.03), sharp=36, hull=0.8)
add('ringlight', 'dome', lathe([(0.494, 0.006), (0.494, 0.034)], 24, 0, cap=False), flat('#ff3040'), glow=True, outline=False)
add('rim', 'dome', lathe([(0.480, 0.026), (0.506, 0.036), (0.500, 0.092), (0.484, 0.102), (0.434, 0.098), (0.430, 0.060)], 24, 0, cap=False), gun(0.0, 0.11), sharp=36, hull=0.8)
bolts('rimbolts', 'dome', [((math.sin(a) * 0.503, 0.066, math.cos(a) * 0.503), (math.sin(a), 0, math.cos(a))) for a in (TAU * (i + 0.5) / 12 for i in range(12))], 0.021, low=True)
add('floor', 'dome', lathe([(0.440, 0.066), (0.0, 0.070)], 16, 0, cap=False), dark(0.0, 0.2), outline=False)


def dome_pt(yaw, a, g=0.0):
    """On the glass, `a` up over it from one side to the other."""
    r = 0.45 + g
    h = math.cos(a) * r
    return Vector((math.sin(yaw) * h, 0.08 + math.sin(a) * r * 1.1, math.cos(yaw) * h))


for k, yaw in enumerate((PI / 4, -PI / 4)):
    s = Vector((math.cos(yaw), 0, -math.sin(yaw)))
    R = []
    for i in range(13):
        a = PI * i / 12
        R.append([dome_pt(yaw, a, g) + s * x for g, x in ((-0.012, -0.024), (0.022, -0.022), (0.022, 0.022), (-0.012, 0.024))])
    add(f'arch{k}', 'dome', loft(R), gun(0.1, 0.62), sharp=36, hull=0.8)
    bolts(f'archbolts{k}', 'dome', [(dome_pt(yaw, a, 0.022), dome_pt(yaw, a, 0.1) - dome_pt(yaw, a)) for a in (0.30, 0.72, 1.14, 2.00, 2.42, 2.84)], 0.016, low=True)
add('cap', 'dome', lathe([(0.030, 0.560), (0.082, 0.576), (0.080, 0.596), (0, 0.612)], 9, 0, cap=False), steel(0.55, 0.62), sharp=40, hull=0.7)
add('beacon', 'beacon', ellipsoid(0.036, 0.040, 0.036, 9, 6), heat((0, 0.05, 0.03), 0.09, RED_HOT), Matrix.Translation((0, 0.028, 0)), glow=True, outline=False)
for k, (y0, a0_, a1_, w) in enumerate(((0.62, -0.62, -0.20, 0.016), (0.44, -0.66, -0.46, 0.011))):
    S_ = []
    for i in range(6):
        az = a0_ + (a1_ - a0_) * i / 5
        d = Vector((math.sin(az) * math.cos(y0), math.sin(y0), math.cos(az) * math.cos(y0)))
        S_.append((Vector((d.x * 0.452, 0.08 + d.y * 0.452 * 1.1, d.z * 0.452)), d))
    glint(f'glassshine{k}', 'dome', S_, w=w, c='#e8fbff', glow=True)
# What he flies it with: a projector, two lit gauges, levers
add('emitter', 'dome', lathe([(0.205, 0.070), (0.200, 0.110), (0, 0.112)], 14, 0, cap=False), gun(0.05, 0.13), sharp=40, outline=False)
add('emitterlight', 'dome', lathe([(0.165, 0.108), (0.145, 0.128), (0.125, 0.108)], 14, 0, cap=False), flat('#ff4452'), glow=True, outline=False)
for sd, t in ((-1, 'L'), (1, 'R')):
    m = trs((sd * 0.300, 0.10, 0.170), (0.5, 0, 0))
    add(f'gauge{t}', 'dome', box(0.120, 0.080, 0.090), gun(0.05, 0.16), m, sharp=30, outline=False)
    add(f'dial{t}', 'dome', lathe([(0.032, 0.038), (0, 0.054)], 8, 0, cap=False), flat('#ffc840'), m, glow=True, outline=False)

# ── Vex himself: a skull of red light with a monocle ────────────────────────

VS = 1.08
HOLO = coat('#ff6e66', '#ea2436', '#8c0a1e', -0.20, 0.19, edge='#ffd8d0', edge_k=0.5, crease='#4a0612')


def vex(name, geo, paint, m=None, **k):
    return add(name, 'pilot', moved(geo, m) if m else geo, lambda v, n, *a: paint(v / VS, n, *a), trs(s=(VS, VS, VS)), outline=False, **k)


def lit(v, n, tag, ao, curv):
    c = HOLO(v, n, tag, 1.0, curv)
    return mix(c, rgb('#ffb0a4'), 0.5 * max(0, min(1, (0.6 * n.y - 0.42 * n.x + 0.48 * n.z - 0.72) * 4)))


VR = [(-0.190, 0.050, 0.050, 0.075), (-0.172, 0.088, 0.078, 0.066), (-0.110, 0.106, 0.098, 0.050), (-0.062, 0.128, 0.130, 0.018), (-0.010, 0.168, 0.158, 0.004), (0.055, 0.182, 0.170, 0.0), (0.110, 0.160, 0.152, -0.004), (0.150, 0.110, 0.108, -0.006), (0.172, 0.050, 0.050, -0.006)]
PIL = vex('pilot', loft([ring(y, rx, rz, cz, 2.15, 15) for y, rx, rz, cz in VR]), lit, glow=True, sharp=80)
VF = Skin(Piece('vf', 'pilot', *loft([ring(y, rx, rz, cz, 2.15, 60) for y, rx, rz, cz in spline(VR)]), None))
vz = lambda x, y: VF.front(x, y)[0].z  # noqa: E731
INKY = flat('#3c0510')


def on_vex(name, ctrl, h, paint, seg=0.05, **k):
    return vex(name, chip(ctrl, vz, h, 0.008, seg), paint, **k)


for sd, t in ((-1, 'L'), (1, 'R')):
    on_vex(f'vexsocket{t}', [(sd * x, y, 's') for x, y in ((0.022, 0.010), (0.034, 0.060), (0.090, 0.066), (0.122, 0.020), (0.090, -0.022), (0.040, -0.024))], 0.006, INKY)
    c = Vector((sd * 0.071, 0.020, vz(sd * 0.071, 0.020) + 0.008))
    vex(f'vexeye{t}', lathe([(0.026, 0), (0, 0.013)], 8, 0, cap=False), heat(c, 0.028, [(0, '#ffffff'), (0.5, '#fff0a0'), (1, '#ffc22e')]), Matrix.Translation(c) @ trs(r=FWD), glow=True)
    on_vex(f'vexbrow{t}', [(sd * 0.020, 0.054), (sd * 0.026, 0.080), (sd * 0.120, 0.116 if sd < 0 else 0.100), (sd * 0.128, 0.094 if sd < 0 else 0.076)], 0.020, INKY)
    on_vex(f'vexnose{t}', [(sd * 0.004, -0.018), (sd * 0.024, -0.050), (sd * 0.006, -0.048)], 0.005, INKY)
on_vex('vexmouth', [(-0.096, -0.070), (-0.050, -0.084), (0.050, -0.084), (0.100, -0.062), (0.084, -0.126), (0.040, -0.150), (-0.040, -0.150), (-0.082, -0.128)], 0.004, INKY)
G = []
for i in range(6):
    x = (i - 2.5) * 0.0275
    for y, h in ((-0.100, 0.028), (-0.132, 0.024)):
        x_ = x * (1 if y > -0.11 else 0.82)
        p, n = VF.front(x_, y + 0.004 * abs(i - 2.5))
        G.append(moved((lambda V, F: (V, F))(*box(0.022, h, 0.014)), Matrix.Translation(p + Vector((0, 0, 0.004))) @ trs(r=(0, math.atan2(n.x, n.z), 0))))
vex('vexteeth', merge(G), flat('#fff2d0'), glow=True)
c = Vector((-0.071, 0.020, vz(-0.071, 0.020) + 0.016))
m = Matrix.Translation(c) @ trs(r=(PI / 2, 0, 0.30))
vex('vexmonocle', lathe([(0.063, -0.008), (0.060, 0.012), (0.046, 0.006)], 12, 0, cap=False), lambda v, n, tag, ao, curv: ramp([(0, '#c8871a'), (0.6, '#ffd36a'), (1, '#fff4c4')], 0.5 + 0.5 * n.y), m, glow=True)
vex('vexchain', tube([(-0.128, 0.004, 0.110), (-0.146, -0.050, 0.104), (-0.140, -0.110, 0.092), (-0.112, -0.150, 0.080)], 0.0055, 4), flat('#ffd36a'), glow=True)
for k, y in enumerate((0.118, -0.058)):
    rr = [(a_, b_) for a_, b_ in ((0.152, 0.146), (0.132, 0.134))][k]
    vex(f'vexscan{k}', lathe([(0.98, y - 0.004), (1.045, y), (0.98, y + 0.004)], 15, 0, sx=rr[0], sz=rr[1], cap=False), flat('#8a0c1e'), Matrix.Translation((0, 0, 0.0 if k == 0 else 0.018)))
for k, (x, y, a) in enumerate(((0.024, 0.024, 0.6), (-0.024, -0.024, 0.6), (-0.024, 0.024, -0.6), (0.024, -0.024, -0.6))):
    add(f'fume{k}', 'fume', box(0.050, 0.017, 0.016), flat('#fff07a'), trs((x + 0.045, y + 0.040, 0.030), (0, 0, a)), glow=True, outline=False)


def hand(sd, t):
    h = f'hand{t}'
    G = [ellipsoid(0.038, 0.040, 0.024, 6, 4)]
    for i in (-1, 0, 1):
        m = trs((i * 0.026, 0.026, 0.004), (0.25, 0, -i * 0.38 - sd * 0.1))
        G.append(moved(lathe([(0.013, 0), (0.014, 0.040), (0, 0.088)], 4, 0, cap=False), m))
    G.append(moved(lathe([(0.013, 0), (0.012, 0.026), (0, 0.056)], 4, 0, cap=False), trs((-sd * 0.030, 0.0, 0.006), (0.3, 0, sd * 1.15))))
    add(h, h, merge(G), coat('#ff8a7e', '#ee2c3e', '#9c0c22', -0.04, 0.11, edge='#ffe0d8', edge_k=0.5), glow=True, outline=False, sharp=60)


both(hand)

# ── Phase 2, hidden until then: sparks, smoke, sirens ───────────────────────

G = []
for i in range(6):
    a = TAU * i / 6
    G.append(moved(lathe([(0.004, 0), (0.014, 0.03), (0, 0.17 if i % 2 else 0.12)], 4, 0, cap=False), turned((math.cos(a) * 0.03, 0.01, math.sin(a) * 0.03), (math.cos(a), 0.5, math.sin(a)))))
add('spark', 'spark', merge(G + [ellipsoid(0.034, 0.034, 0.034, 6, 4)]), heat((0, 0.01, 0), 0.17, [(0, '#ffffff'), (0.5, '#fff0a8'), (1, '#ffb030')]), glow=True, outline=False)
for i in range(3):
    V, F = merge([ellipsoid(0.085, 0.080, 0.085, 7, 5), moved(ellipsoid(0.060, 0.058, 0.060, 6, 4), Matrix.Translation((0.060, 0.030, 0.020))), moved(ellipsoid(0.056, 0.054, 0.056, 6, 4), Matrix.Translation((-0.050, 0.036, -0.030)))])[:2]
    add(f'puff{i}', f'puff{i}', (V, F), coat('#a9adb8', '#7c808c', '#4b4e59', -0.08, 0.10, edge_k=0.0), sharp=80, outline=False)


def siren(sd, t):
    add(f'siren{t}', f'siren{t}', lathe([(0.090, -0.06), (0.090, 0.022), (0.070, 0.036)], 10, 0, cap=False), dark(-0.05, 0.05), sharp=36, outline=False)
    add(f'sirenrim{t}', f'siren{t}', lathe([(0.088, 0.002), (0.099, 0.018), (0.080, 0.036)], 10, 0, cap=False), yellow(0.0, 0.04), outline=False)
    add(f'lamp{t}', f'lamp{t}', lathe([(0.072, 0.0), (0.070, 0.045), (0.050, 0.082), (0, 0.098)], 10, 0, cap=False), heat((-0.02, 0.05, 0.05), 0.12, RED_HOT), glow=True, outline=False)


both(siren)

SC = finish(P, BONES, 'VexMk1', lambda b: 'body' if b in ('body', 'dome', 'mortar', 'cannon') else ('claw' + b[3] if b.startswith('pin') else b))
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:24])

# ── The poses nothing may be missing in (poseVex): for the exporter ─────────


def posed(claws, lift, flex, rack, open_, ruin, yaw=0.0, gun=0.0):
    """Bind-pose space → this pose's, for every bone."""
    M, res = {}, {}
    for name, parent, p, *r in RIG:
        t = Matrix.Identity(4)
        if name in ('clawL', 'clawR'):
            t = trs(r=(-lift, 0, claws if name[-1] == 'R' else -claws))
        elif name.startswith('pin'):
            t = trs(r=(-flex, 0, 0))
        elif name == 'mortar':
            t = trs(r=(rack, 0, 0))
        elif name == 'plate':
            t = Matrix.Rotation(-open_, 4, Vector((math.cos(TORN), 0, -math.sin(TORN))))
        elif name == 'pilot':
            t = trs(r=(0.1, yaw, 0))
        elif name == 'cannon':
            t = trs(r=(gun, yaw, 0))
        elif name.startswith(('muzzle', 'orb', 'lob')):
            t = Matrix.Diagonal((*[1.0 if lift > 0.5 else 0.22] * 3, 1))
        elif not ruin and name.startswith(('spark', 'crack', 'siren', 'fume', 'puff')):
            t = Matrix.Diagonal((0.001, 0.001, 0.001, 1))
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ trs(p, r[0] if r else (0, 0, 0)) @ t
        res[name] = M[name] @ AT[name].inverted()
    return res


SEEN = [posed(0.30, 0.05, 0.12, 0.0, 0.0, False, 0.3, 0.25), posed(0.70, 0.95, 0.65, 0.45, 0.75, True, -0.3, 0.0), posed(0.36, 0.40, 0.35, 0.2, 0.5, True, 0.0, 0.3)]
UNDER, LOW = -52.0, -9.0          # he hovers: looked at from below as well
