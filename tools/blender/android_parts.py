"""
What Flux and the Crimson (the foreign red hero) share, sculpted: the head of
their make (dome, visor band, face window, jaw shell, faceted mask, ear pods),
their fist, their cannon's rings. A number here is a number of
src/game/models/hero.ts, whose head this one follows line by line.
"""
import math
from mathutils import Vector, Matrix
from sculpt_kit import TAU, rgb, mix, ramp, loft, lathe, ellipsoid, rbox, trs, sup
from master_parts import coat, merge, moved, tube_on


def sstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


def gloss(base, sky='#ffffff', k=0.55, at=0.80, warm=None):
    """Painted shine over a coat: the light from the upper left in front."""
    W = rgb(sky)

    def f(v, n, tag, ao, curv):
        c = base(v, n, tag, ao, curv)
        s = 0.66 * n.y - 0.34 * n.x + 0.52 * n.z
        return mix(c, W, k * max(0, min(1, (s - at) * 6)) * ao)
    return f


class Skull:
    """A ball of a head: points on it by azimuth (from +Z toward +X) and
    elevation, `off` above its skin."""

    def __init__(self, c, r):
        self.c, self.r = Vector(c), Vector(r)

    def at(self, az, el, off=0.0):
        ce = math.cos(el)
        d = Vector((math.sin(az) * ce, math.sin(el), math.cos(az) * ce))
        p = Vector((d.x * self.r.x, d.y * self.r.y, d.z * self.r.z))
        return self.c + p * (1 + off / p.length)

    def frame(self, az, el, off=0.0):
        """A place on it: its middle, the way out, right and up."""
        p, e = self.at(az, el, off), 0.01
        a, b = self.at(az + e, el, off) - p, self.at(az, el + e, off) - p
        n = a.cross(b).normalized()
        x = Vector((0, 1, 0)).cross(n).normalized()
        return Matrix.Translation(p) @ Matrix((x, n.cross(x), n)).transposed().to_4x4()

    def ball(self, segs=28, rings=16, off=0.0):
        R = [[self.at(TAU * j / segs, -math.pi / 2 + math.pi * i / rings, off) for j in range(segs)] for i in range(1, rings)]
        V, F = loft(R)
        V[-2], V[-1] = self.at(0, -math.pi / 2, off), self.at(0, math.pi / 2, off)
        return V, F

    def wrap(self, at, nu, nv, h, bu=0.06, bv=0.10, sink=0.012, ring=False, push=None, round_=0.55):
        """Armour laid on it. `at(u, v)` → (azimuth, elevation) with u across
        and v up, both 0..1; `h` its height (or h(u, v)); a bevel round its rim,
        walls down into the skull, closed underneath. `ring`: all the way round."""
        H = h if callable(h) else (lambda u, v: h)
        edge = lambda b, n: [(0, -1), (0, round_), (b, 1)] + [(b + (1 - 2 * b) * k / n, 1) for k in range(1, n)] + [(1 - b, 1), (1, round_), (1, -1)]  # noqa: E731
        U = [(k / nu, 1) for k in range(nu)] if ring else edge(bu, nu)
        W = edge(bv, nv)
        V, F = [], []
        for u, a in U:
            for v, b in W:
                k = min(a, b)
                az, el = at(u, v)
                p = self.at(az, el, -sink if k < 0 else H(u, v) * k)
                if push:
                    p = push(az, el, p)
                V.append(p)
        m, n = len(U), len(W)
        for i in range(m if ring else m - 1):
            for j in range(n - 1):
                i2 = (i + 1) % m
                F.append((i * n + j, i2 * n + j, i2 * n + j + 1, i * n + j + 1))
        if ring:
            for j in (0, n - 1):
                L = [i * n + j for i in range(m)]
                V.append(sum((V[i] for i in L), Vector()) / m)
                F += [(len(V) - 1, L[i], L[(i + 1) % m]) for i in range(m)]
        else:
            L = [j for j in range(n)] + [i * n + n - 1 for i in range(1, m)] + [(m - 1) * n + j for j in range(n - 2, -1, -1)] + [i * n for i in range(m - 2, 0, -1)]
            V.append(self.c.lerp(sum((V[i] for i in L), Vector()) / len(L), 0.80))
            F += [(len(V) - 1, L[i], L[(i + 1) % len(L)]) for i in range(len(L))]
        return V, F


# ── The head's lines (hero.ts) ──────────────────────────────────────────────

BAND_LO, BAND_HI, FACE_AZ, FACE_LO, FACE_PEAK = -0.19, 0.215, 1.42, -0.75, 0.15


def fold(az):
    return abs(math.atan2(math.sin(az), math.cos(az)))


def face_bot(az):
    """The window's lower edge: a low point between the eyes, down under them, up the cheeks."""
    a = fold(az)
    corner = FACE_LO - 0.05 * sstep(0.3, 0.9, a)
    return corner + FACE_PEAK * max(0, 1 - a / 0.33) + (BAND_LO - corner) * sstep(0.95, FACE_AZ + 0.05, a)


def jaw_top(az):
    k = sstep(FACE_AZ - 0.05, FACE_AZ + 0.2, fold(az))
    return face_bot(az) + (BAND_LO - face_bot(az)) * k


def android_head(add, K, k, look):
    """`K` the Skull, `k` its size against Flux's; `look` its paints and the
    few lines the two differ in."""
    vee = look.get('vee', 0.0)            # how far the band dips between the eyes
    det = look.get('detail', 1.0)
    N = lambda n: max(3, round(n * det))  # noqa: E731
    band_lo = lambda az: BAND_LO - vee * max(0, 1 - fold(az) / 0.55)  # noqa: E731
    band_hi = lambda az: BAND_HI + look.get('brow', 0.0) * max(0, 1 - fold(az) / 0.7)  # noqa: E731
    glass, seam = rgb(look['glass']), rgb('#0b0e1c')
    add('skull', 'head', K.ball(N(28), N(16)), lambda v, n, tag, ao, curv: glass if v.z > K.c.z and v.y < K.c.y else seam, hull=0.5)
    # The dome, in three shells with a dark seam between them
    shell = look['shell']
    D = look.get('split', 0.44)

    def dome(sd):
        # (u round from front to back over the side, v from the band up to the seam)
        x = D * K.r.x

        def at(u, v):
            az = 0.02 + (math.pi - 0.04) * u
            lo = band_hi(az) + 0.02
            # The seam's elevation over this azimuth: where the ball crosses x = D
            s = math.sin(az)
            top = math.acos(min(1.0, D / max(1e-4, s))) if s > D else 0.0
            top = max(lo + 0.03, top - 0.018)
            return sd * az, lo + (top - lo) * v
        a0 = math.asin(min(0.98, D / math.cos(BAND_HI))) + 0.03

        def side(u, v):
            az = a0 + (math.pi - 2 * a0) * u
            lo = band_hi(az) + 0.022
            top = max(lo + 0.02, math.acos(min(1.0, D / math.sin(az))) - 0.022)
            return sd * az, lo + (top - lo) * v
        return side
    if look.get('seams'):
        # One smooth dome, and two thin dark beads over it from front to back
        lo = BAND_HI + 0.02
        rows = [(-0.012, lo - 0.02), (0.006, lo)] + [(look.get('dome_h', 0.012), lo + (math.pi / 2 - lo) * (0.03 + 0.97 * i / 10)) for i in range(10)]
        V, F = loft([[K.at(TAU * j / N(44), el, h * k) for j in range(N(44))] for h, el in rows])
        V[-1] = K.at(0, math.pi / 2, look.get('dome_h', 0.012) * k)
        add('domeM', 'head', (V, F), shell, sharp=60, hull=0.6)
        for sd, t in ((-1, 'L'), (1, 'R')):
            x = sd * D
            R_ = math.sqrt(1 - x * x)
            a0 = math.asin(math.sin(lo) / R_) + 0.01
            spots = []
            for i in range(21):
                a = a0 + (math.pi - 2 * a0) * i / 20
                d = Vector((x, math.sin(a) * R_, math.cos(a) * R_))
                spots.append((K.at(math.atan2(d.x, d.z), math.asin(d.y), look.get('dome_h', 0.012) * k), d))
            add(f'domeseam{t}', 'head', tube_on(spots, w=0.0042 * k, proud=0.0022 * k), flat('#20232e'), outline=False)
    elif look.get('panels', True):
        for sd, t in ((-1, 'L'), (1, 'R')):
            add(f'dome{t}', 'head', K.wrap(dome(sd), N(10), N(3), 0.015 * k, bu=0.02, bv=0.05, sink=0.012 * k), shell, hull=0.6)

        # The strip over the crown between them: along the head, its sides at x = ±D
        def strip(u, v):
            lo = BAND_HI + 0.022
            th = lo + (math.pi - 2 * lo) * v      # front, over the top, down the back
            y, z = math.sin(th), math.cos(th)
            x = (D - 0.020) * (2 * u - 1)
            s = math.sqrt(max(1e-6, 1 - x * x))
            y, z = y * s, z * s
            f = band_hi(0) - BAND_HI
            el = math.asin(max(-1, min(1, y)))
            if f and v < 0.3:
                el += f * (1 - v / 0.3)
            return math.atan2(x, z), el
        add('domeM', 'head', K.wrap(strip, N(5), N(12), 0.017 * k, bu=0.05, bv=0.016, sink=0.012 * k), shell, hull=0.6)
    # The jaw shell round the back and under the chin
    flare = lambda el: (0.06 * (1 - sstep(-1.2, -0.5, el)) + 0.03 * (1 - sstep(-1.3, -1.15, el))) * sstep(-1.5, -1.32, el)  # noqa: E731

    def push(az, el, p):
        f = flare(el) * k * look.get('flare', 1.0)
        return p + Vector((math.sin(az) * f, -0.02 * k * (1 - sstep(-1.3, -1.1, el)) * sstep(-1.5, -1.32, el), math.cos(az) * f))
    jaw = lambda u, v: (TAU * u - math.pi, -1.50 + (jaw_top(TAU * u - math.pi) - 0.02 + 1.50) * v)  # noqa: E731
    add('jaw', 'head', K.wrap(jaw, N(32), N(5), 0.007 * k, bv=0.03, sink=0.012 * k, ring=True, push=push), look['jaw'], hull=0.6)
    # The mask: a chin plate folded down its middle, a broad cheek plate either side
    TOP, BOT, JEL = 0.41, 0.58, look.get('chin_el', -1.10)
    half = lambda v: BOT - (BOT - TOP) * v  # noqa: E731

    def chin(u, v):
        x = 2 * u - 1
        az = half(v) * x
        lo = JEL - look.get('chin', 0.2) * max(0, 1 - x * x)
        return az, lo + (face_bot(az) - look.get('gap', 0.035) - lo) * v
    ink = look.get('ink')
    c0, c1 = look.get('chin_h', (0.030, 0.016))
    chin_h = lambda u, v: (c0 + c1 * max(0, 1 - abs(2 * u - 1) * 1.6) * (0.4 + 0.6 * v)) * k  # noqa: E731

    def line(name, at, h, uv, w=0.0062, closed=False):
        # An ink line on a plate, through its (u, v) places
        spots = []
        for u, v in uv:
            az, el = at(u, v)
            p = push(az, el, K.at(az, el, h(u, v)))
            spots.append((p, (p - K.c).normalized()))
        add(name, 'head', tube_on(spots, w=w * k, proud=0.0035 * k, closed=closed), flat('#141a33'), outline=False)
    add('chin', 'head', K.wrap(chin, 4, 2, chin_h, bu=0.07, bv=0.09, push=push), look['mask'], sharp=16, hull=0.7, outline=not ink)
    if ink:
        E_ = 0.05
        S_ = [i / 5 for i in range(5)]
        rim = [(E_ + (1 - 2 * E_) * a, E_) for a in S_] + [(1 - E_, E_ + (1 - 2 * E_) * a) for a in S_] + [(1 - E_ - (1 - 2 * E_) * a, 1 - E_) for a in S_] + [(E_, 1 - E_ - (1 - 2 * E_) * a) for a in S_]
        line('chinink', chin, chin_h, rim, closed=True)
        line('crease', chin, chin_h, [(0.5, 0.06 + 0.88 * i / 4) for i in range(5)], w=0.0044)
    for sd, t in ((-1, 'L'), (1, 'R')):
        def cheek(u, v):
            a0 = 0.045 + half(v)
            az = a0 + (1.50 - a0) * u
            lo = JEL + 0.25 * sstep(BOT, 1.5, az)
            return sd * az, lo + (face_bot(az) - look.get('gap', 0.035) - lo) * v
        h0, h1 = look.get('cheek_h', (0.024, 0.008))
        cheek_h = lambda u, v: (h0 + h1 * v) * k  # noqa: E731
        add(f'cheek{t}', 'head', K.wrap(cheek, 3, 2, cheek_h, bu=0.05, bv=0.09, push=push), look['mask'], sharp=16, hull=0.7, outline=not ink)
        if ink:
            line(f'cheekink{t}', cheek, cheek_h, [(a, 0.05) for a in (0.02, 0.25, 0.5, 0.75, 0.94)] + [(0.95, a) for a in (0.3, 0.6)] + [(a, 0.95) for a in (0.94, 0.75, 0.5, 0.25, 0.02)])
    # The band: black lacquer, a pale streak high on it, a light lip along its top
    dk, bs, st, rm = (rgb(c) for c in look['band'])

    def band_paint(v, n, tag, ao, curv):
        d = v - K.c
        az, el = math.atan2(d.x, d.z), math.asin(max(-1, min(1, d.y / d.length)))
        lo, hi = band_lo(az), band_hi(az)
        t = (el - lo) / (hi - lo)
        streak = sstep(0.0, 0.45, -az) * (1 - sstep(0.95, 1.4, -az)) * sstep(0.38, 0.62, t)
        c = mix(mix(dk, bs, sstep(0.0, 0.25, t)), st, streak)
        return mix(c, rm, 0.8 * sstep(0.74, 0.86, t) * (1 - sstep(0.96, 1.0, t)))
    B = lambda u, v: (TAU * u - math.pi, band_lo(TAU * u - math.pi) + (band_hi(TAU * u - math.pi) - band_lo(TAU * u - math.pi)) * v)  # noqa: E731
    add('band', 'head', K.wrap(B, N(36), 4, lambda u, v: look.get('band_h', 0.045) * k * (0.80 + 0.20 * math.sin(math.pi * v)), bv=0.10, sink=0.012 * k, ring=True, round_=0.62), band_paint, hull=0.6)
    # The eyes: a lens each over the glow it throws on the glass
    ex, ey = 0.0723 * k, 0.0764 * k
    for sd, t in ((-1, 'L'), (1, 'R')):
        for name, s, d, stops, segs, rows in ((f'halo{t}', 1.5, 0.003, look['halo'], N(16), 4), (f'eye{t}', 1.0, 0.008, look['lens'], N(24), 7)):
            m = K.frame(sd * 0.44, look.get('eye_el', -0.43), d * k) @ Matrix.Rotation(sd * look.get('slant', 0.0), 4, 'Z')
            V, F, T = [Vector((0, 0, 0))], [], [0.0]
            for i in range(1, rows + 1):
                r = i / rows
                for j in range(segs):
                    a = TAU * j / segs
                    x, y = math.cos(a) * r, math.sin(a) * r
                    cut = look.get('lid', 9.0)
                    y = min(y, cut)
                    X, Y = x * ex * s, y * ey * s * (0.92 if y > 0 else 1)
                    V.append(Vector((X, Y, -(X * X + Y * Y) / (2.02 * K.r.z) + (0.004 * k * (1 - r * r) if s == 1.0 else 0))))
                    q = 1 - r ** 4
                    T.append(min(1.0, math.hypot(x + sd * 0.1 * q, y - 0.08 * q)))
            F += [(0, 1 + j, 1 + (j + 1) % segs) for j in range(segs)]
            for i in range(rows - 1):
                for j in range(segs):
                    j2 = (j + 1) % segs
                    F.append((1 + i * segs + j, 1 + (i + 1) * segs + j, 1 + (i + 1) * segs + j2, 1 + i * segs + j2))
            p = add(name, 'head', ([m @ v for v in V], F, T), (lambda st_: lambda v, n, tag, ao, curv: ramp(st_, tag))(stops), glow=True, outline=False)
            # (an open disc: which side is out, it cannot tell by its volume)
            p.hub = K.c.copy()
    # Ear pods on the band
    if look.get('ears', True):
        for sd, t in ((-1, 'L'), (1, 'R')):
            m = K.frame(sd * (math.pi / 2 + 0.22), 0.03, 0.0) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Diagonal((k * 1.20, k, k * 1.50, 1))
            add(f'ear{t}', 'head', lathe([(0.0, -0.02), (0.078, -0.02), (0.088, 0.006), (0.088, 0.044), (0.074, 0.062), (0.0, 0.062)], N(20), 0.012, 2), look['ear'], hull=0.6).xf(m)
            add(f'earcup{t}', 'head', lathe([(0.066, 0.050), (0.063, 0.0655), (0.0, 0.0655)], N(18), 0, cap=False), flat('#10121c'), outline=False).xf(m)
            add(f'earcap{t}', 'head', lathe([(0.0, 0.05), (0.052, 0.05), (0.050, 0.074), (0.030, 0.086), (0.0, 0.088)], N(18), 0.006, 1), look['ear'], outline=False).xf(m)


# ── The fist ────────────────────────────────────────────────────────────────

def fist(add, bone, t, paint, dy=0.0, k=1.0, knuckle=None):
    """A gunmetal hand in a loose fist, curling in toward the body (+X as authored)."""
    m = trs((0, dy, 0), s=(k, k, k))
    add(f'palm{t}', bone, rbox(0.066, 0.078, 0.096, 0.020, 2), paint, hull=0.8).xf(m @ Matrix.Translation((0, -0.200, 0.002)))
    for i in range(4):
        z = -0.0365 + i * 0.0243
        l = 0.034 if i in (0, 3) else 0.040
        pts = [Vector((-0.012, -0.226, z))]
        for a, s in ((0.30, l), (1.45, 0.030), (2.6, 0.030)):
            pts.append(pts[-1] + Vector((math.sin(a), -math.cos(a), 0)) * s)
        R = []
        for q, p in enumerate(pts):
            d = (pts[min(q + 1, 3)] - pts[max(q - 1, 0)]).normalized()
            s = Vector((-d.y, d.x, 0))
            w = (0.0150, 0.0152, 0.0142, 0.0118)[q]
            R.append([p + s * math.cos(TAU * j / 6) * w + Vector((0, 0, math.sin(TAU * j / 6) * 0.0114)) for j in range(6)])
        add(f'finger{i}{t}', bone, loft(R), paint, hull=1.0).xf(m)
        add(f'knuckle{i}{t}', bone, rbox(0.022, 0.024, 0.0200, 0.006, 1), knuckle or paint, outline=False).xf(m @ trs((-0.020, -0.226, z), (0, 0, 0.25)))
    pts = [Vector((0.004, -0.190, 0.046)), Vector((0.022, -0.216, 0.062)), Vector((0.042, -0.240, 0.048)), Vector((0.050, -0.246, 0.026))]
    R = []
    for q, p in enumerate(pts):
        d = (pts[min(q + 1, 3)] - pts[max(q - 1, 0)]).normalized()
        a = d.cross(Vector((0, 1, 0))).normalized()
        b = d.cross(a)
        w = (0.017, 0.0165, 0.0150, 0.011)[q]
        R.append([p + (a * math.cos(TAU * j / 6) + b * math.sin(TAU * j / 6)) * w for j in range(6)])
    add(f'thumb{t}', bone, loft(R), paint, hull=1.0).xf(m)


def hexagon(r, turn=0.0):
    """Corners left and right."""
    return [Vector((r * math.cos(TAU * i / 6 + turn), r * math.sin(TAU * i / 6 + turn))) for i in range(6)]


def hex_ring(r0, r1, z0, z1, bev=0.004):
    """A hexagonal frame facing +Z."""
    R = []
    for r, z in ((r1, z0), (r1, z1 - bev), (r1 - bev, z1), (r0 + bev, z1), (r0, z1 - bev), (r0, z0)):
        R.append([Vector((p.x, p.y, z)) for p in hexagon(r)])
    V, F = loft(R, False, False)
    n = len(V)
    F += [(n - 6 + j, n - 6 + (j + 1) % 6, (j + 1) % 6, j) for j in range(6)]
    return V, F


def hex_slab(r, z0, z1, bev=0.004):
    return loft([[Vector((p.x, p.y, z)) for p in hexagon(q)] for q, z in ((r, z0), (r, z1 - bev), (r - bev, z1))])


def along(rows, segs=12, n=2.6):
    """A form lofted down a limb: rows of (y, rx, rz, x middle, z middle)."""
    R = []
    for y, rx, rz, cx, cz in rows:
        out = []
        for j in range(segs):
            x, z = sup(TAU * (j + 0.5) / segs, rx, rz, n)
            out.append((cx + x, y, cz + z))
        R.append(out)
    return loft(R)


def shell_on(rows, a0, a1, y0, y1, h=0.012, nu=5, nv=4, n=2.6, sink=0.012, bev=0.008, edge=None):
    """Armour bent round a limb of `rows` (as `along`'s): from azimuth a0 to a1
    (0 the front, + toward +X), from y0 up to y1. `edge(u)` → (y low, y high)
    in place of the straight ones."""
    rows = sorted(rows)

    def skin(a, y, off):
        i = max(0, min(len(rows) - 2, next((q for q in range(len(rows) - 1) if y <= rows[q + 1][0]), len(rows) - 2)))
        A, B = rows[i], rows[i + 1]
        t = (y - A[0]) / max(1e-6, B[0] - A[0])
        rx, rz, cx, cz = (A[q] + (B[q] - A[q]) * t for q in range(1, 5))
        s, c = math.sin(a), math.cos(a)
        r = (abs(s / (rx + off)) ** n + abs(c / (rz + off)) ** n) ** (-1 / n)
        return Vector((cx + s * r, y, cz + c * r))
    U = [(0, -sink), (0, h * 0.5), (None, h)] + [(k / nu, h) for k in range(1, nu)] + [(-1, h), (1, h * 0.5), (1, -sink)]
    V, F = [], []
    wide = max(1e-3, abs(a1 - a0) * (sum(r[1] for r in rows) / len(rows)))
    bu = min(0.2, bev / wide)
    for u, hu in U:
        u = bu if u is None else 1 - bu if u == -1 else u
        lo, hi = edge(u) if edge else (y0, y1)
        bv = min(0.25, bev / max(1e-3, hi - lo))
        for v, hv in [(0, -sink), (0, h * 0.5), (bv, h)] + [(bv + (1 - 2 * bv) * k / nv, h) for k in range(1, nv)] + [(1 - bv, h), (1, h * 0.5), (1, -sink)]:
            V.append(skin(a0 + (a1 - a0) * u, lo + (hi - lo) * v, min(hu, hv)))
    m, k = len(U), nv + 5
    F = [(i * k + j, (i + 1) * k + j, (i + 1) * k + j + 1, i * k + j + 1) for i in range(m - 1) for j in range(k - 1)]
    L = [j for j in range(k)] + [i * k + k - 1 for i in range(1, m)] + [(m - 1) * k + j for j in range(k - 2, -1, -1)] + [i * k for i in range(m - 2, 0, -1)]
    mid = sum((V[i] for i in L), Vector()) / len(L)
    ax = skin(0, (y0 + y1) / 2, 0)
    V.append(mid.lerp(Vector((rows[0][3], mid.y, rows[0][4])), 0.25))
    F += [(len(V) - 1, L[i], L[(i + 1) % len(L)]) for i in range(len(L))]
    return V, F
