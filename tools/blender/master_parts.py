"""
What the sculpted Core Masters share (used from the Frost Master on; the Blaze
Master's own script came first and keeps its copies): the skeleton, the helmet
and its face opening, the paint, a boot, and ice.
"""
import math
import random
from mathutils import Matrix, Vector
from sculpt_kit import rgb, mix, loft, lathe, curve, sup, TAU

# src/game/models/masterBones.ts
BONES = [
    ('hips', None, (0, 0.62, 0)), ('spine', 'hips', (0, 0.1, 0)), ('chest', 'spine', (0, 0.16, 0)), ('head', 'chest', (0, 0.22, 0)),
    ('shoulderL', 'chest', (-0.28, 0.08, 0)), ('elbowL', 'shoulderL', (0, -0.2, 0)),
    ('shoulderR', 'chest', (0.28, 0.08, 0)), ('elbowR', 'shoulderR', (0, -0.2, 0)),
    ('hipL', 'hips', (-0.11, -0.05, 0)), ('kneeL', 'hipL', (0, -0.22, 0)),
    ('hipR', 'hips', (0.11, -0.05, 0)), ('kneeR', 'hipR', (0, -0.22, 0)),
    ('footL', 'kneeL', (0, -0.225, 0)), ('footR', 'kneeR', (0, -0.225, 0))
]
TORSO = {'hips', 'spine', 'chest'}


def coat(hi, base, lo, y0, y1, edge='#ffffff', edge_k=0.35, crease='#101a3a', ao_k=0.75):
    """A three-tone gradient up the part (y0 low … y1 high), light on proud
    edges, dark where parts meet."""
    H, B, L, E, C = rgb(hi), rgb(base), rgb(lo), rgb(edge), rgb(crease)

    def f(v, n, tag, ao, curv):
        t = (v.y - y0) / max(1e-6, y1 - y0)
        c = mix(L, B, t * 2) if t < 0.5 else mix(B, H, t * 2 - 1)
        c = mix(c, H, max(0, n.y) * 0.25)
        c = mix(c, L, max(0, -n.y) * 0.45)
        if curv > 0.12:
            c = mix(c, E, min(1, (curv - 0.12) * 1.5) * edge_k)
        return mix(c, C, (1 - ao) ** 0.9 * ao_k)
    return f


# ── The helmet ──────────────────────────────────────────────────────────────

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


def helmet_geo(half, seg=0.042, steps=10):
    """The shell round a face opening. `half`: the opening's right half from its
    top middle to its bottom middle, relative to the skull's middle. Tag 1 on the lip."""
    out = curve(half + [(-x, y) for x, y in half[-2:0:-1]], seg)
    dirs = []
    for q in out:
        z = 0.2
        for _ in range(30):
            s = helm_at(Vector((q.x, q.y, z)))
            z = max(0.02, z + (s.z - z) * 0.6 + ((s.x - q.x) * q.x + (s.y - q.y) * q.y) * 2)
        dirs.append(Vector((q.x, q.y, z)).normalized())
    n = len(dirs)
    cent = Vector((0, -0.05, 1)).normalized()
    rear = -cent
    R = [[helm_at(d.slerp(rear, pull * 0.6), grow) for d in dirs] for grow, pull in ((-0.05, 0.0), (-0.012, 0.0), (-0.002, 0.012), (0.0, 0.03))]
    for i in range(1, steps + 1):
        row = []
        for d in dirs:
            ang = cent.angle(d)
            az = (d - cent * d.dot(cent)).normalized()
            a = ang + (math.pi - ang) * (0.03 + 0.97 * i / (steps + 1))
            row.append(helm_at(cent * math.cos(a) + az * math.sin(a)))
        R.append(row)
    V, F = loft(R, False, True)
    V[-1] = helm_at(rear)
    return [v + HC for v in V], F, [1.0 if i < 3 * n else 0.0 for i in range(len(V))]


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


def spline(rows, k=5):
    """Loft rows made finer (Catmull-Rom): what plates are laid on."""
    out = []
    for i in range(len(rows) - 1):
        a, b, c, d = rows[max(0, i - 1)], rows[i], rows[i + 1], rows[min(len(rows) - 1, i + 2)]
        for j in range(k):
            t = j / k
            out.append(tuple(0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3) for p, q, r, s in zip(a, b, c, d)))
    return out + [rows[-1]]


def foot_cut(z, rx, top, bot, grow=0.0, n=2.5, segs=18):
    """One slice of a boot: a rounded box standing on `bot`."""
    cy, ry = (top + bot) / 2, (top - bot) / 2
    out = []
    for j in range(segs):
        x, y = sup(TAU * j / segs, rx + grow, ry + grow, n)
        out.append((x, max(bot - grow * 0.2, cy + y), z))
    return out


# ── Ice ─────────────────────────────────────────────────────────────────────

RIDGE = 0.99


def crystal(base, up, length, width, side=(1, 0, 0), sides=5, shoulder=0.3, foot=0.8, bend=0.0, flat=0.85, seed=0, cuts=(), lean=0.12):
    """A cut crystal: flat facets, each in a tone of its own, between thin bright
    ridges. Widest at `shoulder` (0..1 up it); `bend` curves it towards `side`
    (a claw), `cuts` adds slices along the curve. Tag = percent up + tone."""
    rng = random.Random(seed * 7919 + 13)
    up, side = Vector(up).normalized(), Vector(side)
    side = (side - up * side.dot(up)).normalized()
    out = up.cross(side)
    turn = rng.random() * TAU / sides if sides > 4 else 0.0
    # Each facet's tone: painted light from the upper left in front, and a die
    sun = Vector((-0.62, 0.35, 0.70)).normalized()
    tone = []
    for i in range(sides):
        a = TAU * (i + 0.5) / sides + turn
        n = side * math.cos(a) + out * math.sin(a)
        tone.append(max(0.02, min(0.93, 0.44 + 0.50 * n.dot(sun) + rng.uniform(-0.14, 0.14))))
    rad = [1 + rng.uniform(-lean, lean) for _ in range(sides)]
    levels = [(0.0, foot), (shoulder, 1.0)] + [(c, (1 - c) / (1 - shoulder) * 0.86 + 0.14 * (1 - c)) for c in cuts]
    R, T = [], []
    for h, w in levels:
        c = Vector(base) + up * length * h + side * length * bend * h * h
        P = []
        for i in range(sides):
            a = TAU * i / sides + turn
            P.append(c + (side * math.cos(a) + out * math.sin(a) * flat) * width * w * rad[i])
        row = []
        for i in range(sides):
            p, q = P[i], P[(i + 1) % sides]
            k = min(0.24, 0.0065 / max(1e-6, (q - p).length))
            row += [p, p.lerp(q, k), p.lerp(q, 1 - k)]
            T += [round(h * 99) + RIDGE, round(h * 99) + tone[i], round(h * 99) + tone[i]]
        R.append(row)
    V, F = loft(R, True, False)
    tip = len(V)
    V.append(Vector(base) + up * length + side * length * bend)
    n, at = sides * 3, (len(levels) - 1) * sides * 3
    F += [(tip, at + j, at + (j + 1) % n) for j in range(n)]
    return V, F, T + [0.5, 99 + RIDGE]


def ice(foot='#2f86d8', deep='#3f9fe8', light='#c9f4ff', tip='#ecfeff', ridge='#ffffff', root=0.35):
    """Paint for `crystal` (made to glow: ice carries its own light): a facet lies between deep and light by its tone, pales
    to the tip, sinks to `foot` at the root."""
    A, D, L, W, G = (rgb(c) for c in (foot, deep, light, tip, ridge))

    def f(v, n, tag, ao, curv):
        h = int(tag + 0.004)
        k = tag - h
        h /= 99
        if k > 0.95:
            return mix(mix(L, G, 0.35 + 0.65 * h), A, max(0, 1 - h / root) * 0.3)
        c = mix(D, L, k)
        c = mix(c, W, max(0, h - 0.45) * 0.7)
        c = mix(c, A, max(0, 1 - h / root) * 0.55)
        return mix(c, A, (1 - ao) * 0.35)
    return f


# ── Small parts ─────────────────────────────────────────────────────────────

def merge(geos):
    """Several closed shells as one piece."""
    V, F, T = [], [], []
    for g in geos:
        b = len(V)
        V += [Vector(v) for v in g[0]]
        F += [tuple(b + i for i in f) for f in g[1]]
        T += list(g[2]) if len(g) > 2 else [0.0] * len(g[0])
    return V, F, T


def moved(geo, m):
    return ([m @ Vector(v) for v in geo[0]], *geo[1:])


def rivets(spots, r=0.010):
    """Domed heads: spots = [(point, outward)…]."""
    out = []
    for p, n in spots:
        q = Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
        out.append(moved(lathe([(r * 1.05, -r * 0.4), (r * 0.8, r * 0.5), (0.0, r * 0.85)], 6, 0, cap=False), Matrix.Translation(Vector(p)) @ q))
    return merge(out)


def tube(path, r, segs=6, rib=0.0):
    """A cable along `path`; `rib` swells every other ring."""
    path = [Vector(p) for p in path]
    R = []
    prev = None
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        a = prev or (Vector((0, 0, 1)) if abs(d.z) < 0.8 else Vector((1, 0, 0)))
        a = (a - d * a.dot(d)).normalized()
        prev = a
        b = d.cross(a)
        w = r * (1 + (rib if i % 2 else -rib))
        R.append([p + (a * math.cos(TAU * j / segs) + b * math.sin(TAU * j / segs)) * w for j in range(segs)])
    return loft(R)


def bow(a, b, out, n=12):
    """A loop from a to b that swings by `out`."""
    a, b, out = Vector(a), Vector(b), Vector(out)
    return [a.lerp(b, i / n) + out * math.sin(math.pi * i / n) ** 0.7 for i in range(n + 1)]


# ── Lines and rings laid on a piece ─────────────────────────────────────────

def box(w, h, d):
    x, y, z = w / 2, h / 2, d / 2
    return loft([[(-x, k, -z), (-x, k, z), (x, k, z), (x, k, -z)] for k in (-y, y)])


class Skin:
    """Points on a piece's skin, with the way out of it: what tubes are laid on."""

    def __init__(self, piece):
        self.tree = piece.bvh()

    def cast(self, o, d):
        d = Vector(d).normalized()
        h = self.tree.ray_cast(Vector(o), d)
        assert h[0] is not None, f'no skin at {tuple(o)}'
        n = h[1] if h[1].dot(d) < 0 else -h[1]
        return h[0], n

    def front(self, x, y):
        return self.cast((x, y, 2), (0, 0, -1))

    def back(self, x, y):
        return self.cast((x, y, -2), (0, 0, 1))

    def round(self, a, y):
        d = Vector((math.sin(a), 0, math.cos(a)))
        return self.cast(d * 2 + Vector((0, y, 0)), -d)


def path(fn, ctrl, seg=0.045, closed=False):
    """A drawn line through `ctrl` (corners), laid on the skin by `fn`."""
    out = []
    n = len(ctrl)
    for i in range(n if closed else n - 1):
        a, b = Vector(ctrl[i]), Vector(ctrl[(i + 1) % n])
        k = max(1, round((b - a).length / seg))
        out += [fn(*a.lerp(b, j / k)) for j in range(k)]
    return out if closed else out + [fn(*ctrl[-1])]


def tube_on(spots, w=0.0085, proud=0.0065, closed=False):
    """A neon tube along `spots` [(point, outward)…]: rounded, its middle white-hot."""
    n = len(spots)
    N = []
    for i in range(n):
        s = Vector(spots[i][1]) * 2
        if closed or i:
            s += Vector(spots[i - 1][1])
        if closed or i < n - 1:
            s += Vector(spots[(i + 1) % n][1])
        N.append(s.normalized())
    R, T = [], []
    for i in range(n):
        p, nn = Vector(spots[i][0]), N[i]
        a = Vector(spots[i - 1][0]) if closed or i else p
        b = Vector(spots[(i + 1) % n][0]) if closed or i < n - 1 else p
        d0, d1 = (p - a), (b - p)
        d0 = d0.normalized() if d0.length > 1e-6 else d1.normalized()
        d1 = d1.normalized() if d1.length > 1e-6 else d0
        d = (d0 + d1).normalized()
        s = d.cross(nn).normalized()
        k = w * min(1.6, 1 / max(0.5, d.dot(d0)))
        R.append([p + s * k * x + nn * y for x, y in ((-1, -0.005), (-0.72, proud * 0.75), (0, proud), (0.72, proud * 0.75), (1, -0.005))])
        T += [0.0, 0.4, 1.0, 0.4, 0.0]
    if closed:
        V = [Vector(p) for r in R for p in r]
        F = [(i * 5 + j, i * 5 + (j + 1) % 5, ((i + 1) % n) * 5 + (j + 1) % 5, ((i + 1) % n) * 5 + j) for i in range(n) for j in range(5)]
        return V, F, T
    V, F = loft(R)
    return V, F, T + [0.2, 0.2]


def on_helm(az, el):
    d = Vector((math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)))
    p = helm_at(d)
    return HC + p, Vector((p.x, p.y, p.z)).normalized()


def hoop(R0, r, segs=26, n=6):
    """A ring of light lying flat; its outer line white-hot."""
    V, F, T = [], [], []
    for i in range(segs):
        a = TAU * i / segs
        for j in range(n):
            b = TAU * j / n
            q = R0 + math.cos(b) * r
            V.append(Vector((math.sin(a) * q, math.sin(b) * r, math.cos(a) * q)))
            T.append((0.5 + 0.5 * math.cos(b)) ** 1.3)
    for i in range(segs):
        for j in range(n):
            k, l = (i + 1) % segs, (j + 1) % n
            F.append((i * n + j, k * n + j, k * n + l, i * n + l))
    return V, F, T
