"""
The Warden, sculpted (roadmap #3d-sentinel-unit; the owner's "sentinel", German
"Wächter"): the drawn one's black dome, red core behind two shutters and stub of
a cannon, made the spider it always looked like: six blade legs with their knees
over its back, fangs, a cluster of red eyes, and on its back a shell in two
halves with a widow's mark, out of which its crawlers climb.

Skeleton: src/game/models/figureBones.ts WARDEN_BONES; the legs are posed by
src/game/models/spiderLegs.ts (their points stay where they stand), whose
measures are the ones here.

Run like the others; builds the scene "Warden". Metres at scale 1.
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
from master_parts import coat, merge, moved  # noqa: E402
from android_parts import flat  # noqa: E402

LIGHT = bool(globals().get('LIGHT'))
HIP, HIP_Y, KNEE, KNEE_Y, FOOT, BODY = 0.5, -0.12, 0.8, 0.3, 0.98, 0.9
WAYS = [-0.62, -1.5, -2.42, 0.62, 1.5, 2.42]
SAC = (0, 0.10, -0.66)      # the shell's middle, off the body
BONES = [('body', None, (0, BODY, 0)), ('shutL', 'body', (-0.02, 0, 0.3)), ('shutR', 'body', (0.02, 0, 0.3)), ('gun', 'body', (0, 0.32, 0.2)),
         ('sacL', 'body', (-0.16, -0.02, -0.66)), ('sacR', 'body', (0.16, -0.02, -0.66))]
TURN = {}
for k, a in enumerate(WAYS):
    BONES += [(f'leg{k}', 'body', (math.sin(a) * HIP, HIP_Y, math.cos(a) * HIP)), (f'shin{k}', f'leg{k}', (math.sin(a) * (KNEE - HIP), KNEE_Y, math.cos(a) * (KNEE - HIP)))]
    TURN[f'leg{k}'] = TURN[f'shin{k}'] = a
ORDER = [b[0] for b in BONES]
ABS = {}
for name, parent, p in BONES:
    ABS[name] = Vector(p) + (ABS[parent] if parent else Vector())
THICK = 0.016
FINE = 'eye|core'
EXTRA = {'height': [1.6], 'light': [0.76, 0.78, 0.88] if LIGHT else [0.86, 0.88, 0.98]}
P, CUT = [], []


def add(name, bone, geo, paint, **k):
    """`geo` stands off its bone; a leg's lies in its own plane (z out, y up)."""
    k.setdefault('thin', 0.002)
    k.setdefault('sharp', 32)
    k.setdefault('hull', 1.0)
    V = [Vector(v) for v in geo[0]]
    if bone in TURN:
        R = Matrix.Rotation(TURN[bone], 4, 'Y')
        V = [R @ v for v in V]
    P.append(Piece(name, bone, V, geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k))
    CUT.append(name)


# ── Paint ───────────────────────────────────────────────────────────────────

def nz(v, s, q=0.0):
    return 0.5 + 0.25 * (math.sin(v.x * s + q) * math.cos(v.y * s * 1.3 + q * 2) + math.sin(v.z * s * 0.9 - q) * math.cos(v.x * s * 0.7 + v.y * s))


def black(y0, y1, tone=0.5, hi='#4a4f62', base='#22242e', lo='#0f1016'):
    """Black steel: cold where the sky falls on it, worn bright along its edges, a breath of violet below."""
    A = coat(hi, base, lo, y0, y1, edge='#aab2c8', edge_k=0.9, crease='#07070b')
    V, W = rgb('#3a2650'), rgb('#98a3c2')
    sun = Vector((-0.5, 0.62, 0.60)).normalized()

    def f(v, n, tag, ao, curv):
        c = mix(A(v, n, tag, ao, curv), rgb('#14151c'), (1 - tone) * 0.5)
        c = mix(c, V, max(0, -n.y) * 0.40)
        return mix(c, W, max(0, n.dot(sun) - 0.76) * 1.1 * (0.4 + 0.9 * nz(v, 6, 3.1)))
    return f


def steel(y0, y1):
    return coat('#aeb6c8', '#6f7688', '#353945', y0, y1, edge='#e6ebf6', edge_k=0.9, crease='#15161c')


RED = [(0, '#8c0f20'), (0.35, '#f0243c'), (0.65, '#ff6a5a'), (1, '#fff0d8')]


def red(v, n, tag, ao, curv):
    return ramp(RED, 0.45 if tag is None else tag)


# ── Shapes ──────────────────────────────────────────────────────────────────

def frame(o, u, n):
    n, u = Vector(n).normalized(), Vector(u).normalized()
    x = u.cross(n).normalized()
    u = n.cross(x)
    return Matrix(((x.x, u.x, n.x, o[0]), (x.y, u.y, n.y, o[1]), (x.z, u.z, n.z, o[2]), (0, 0, 0, 1)))


def face(outline, M, h=0.016, depth=0.02, bev=0.010):
    pts = [Vector(p) for p in outline]
    if area2(pts) < 0:
        pts.reverse()
    return moved(plate(pts, lambda x, y: 0.0, h=h, depth=depth, bevel=bev, grid=0, dome=0), M)


def ahead(geo):
    return [Vector((v.x, -v.z, v.y)) for v in geo[0]], geo[1]


def at(geo, x, y, z):
    return ([v + Vector((x, y, z)) for v in geo[0]], *geo[1:])


def limb(stops, m, turn=0.0):
    """Rings of `m` round a line in the leg's plane: (z, y, half width, half depth)."""
    C = [Vector((0, y, z)) for z, y, _, _ in stops]
    R = []
    for i, (z, y, w, h) in enumerate(stops):
        d = (C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]).normalized()
        u = d.cross(Vector((1, 0, 0))).normalized()
        R.append([C[i] + Vector((1, 0, 0)) * (math.sin(TAU * j / m + turn) * w) + u * (math.cos(TAU * j / m + turn) * h) for j in range(m)])
    return loft(R)


def hollow(prof, m, cap=False):
    """A ring looking ahead: its profile (radius, z) closed on itself."""
    g = lathe(prof, m, 0, cap=False)
    k = len(g[0]) - m
    return ahead((g[0], g[1] + [(k + j, k + (j + 1) % m, (j + 1) % m, j) for j in range(m)]))


# ── The body ────────────────────────────────────────────────────────────────
m = 10 if LIGHT else 16
rings = [(-0.30, 0.36), (-0.20, 0.56), (-0.08, 0.63), (0.10, 0.59), (0.29, 0.42), (0.385, 0.22)]
if LIGHT:
    rings = [rings[i] for i in (0, 2, 3, 5)]
add('dome', 'body', loft([ring(y, r, r * 0.97, 0, 2.3, m) for y, r in rings]), black(-0.3, 0.4, 0.55), sharp=28)
# A steel belt where the legs come out, and what they hang in
if not LIGHT:
    add('belt', 'body', lathe([(0.60, -0.115), (0.655, -0.100), (0.655, -0.045), (0.600, -0.030)], m, 0), steel(-0.2, 0.0), sharp=34, outline=False)
for k, a in enumerate(WAYS):
    g = ellipsoid(0.115, 0.105, 0.115, 5 if LIGHT else 7, 3 if LIGHT else 4)
    add(f'coxa{k}', 'body', at(g, math.sin(a) * HIP * 1.06, HIP_Y, math.cos(a) * HIP * 1.06), black(-0.25, 0.0, 0.2), outline=False)
# Two plates on its shoulders, standing proud, a red line between
for sd in (-1, 1):
    M = frame((sd * 0.400, 0.255, -0.03), (-sd * 0.72, 0.66, 0.06), (sd * 0.66, 0.74, 0.02))
    o = [(-0.17, -0.15), (-0.09, -0.19), (0.13, -0.19), (0.215, -0.10), (0.20, 0.09), (0.09, 0.15), (-0.13, 0.13), (-0.19, 0.03)]
    if LIGHT:
        o = [o[i] for i in (0, 2, 3, 5, 6)]
    add(f'shoulder{sd}', 'body', face([(x * sd, y) for x, y in o], M, h=0.050, depth=0.09, bev=0.016), black(0.05, 0.42, 0.95), sharp=36, hull=1.0)
    if not LIGHT:
        add(f'slit{sd}', 'body', face([(x * sd, y) for x, y in ((-0.10, -0.075), (0.115, -0.075), (0.135, -0.040), (-0.12, -0.040))], M, h=0.058, depth=0, bev=0.005), red, glow=True, outline=False)
# The core: a ring round it, dark behind, white-hot in its middle
CY = 0.05
q = 9 if LIGHT else 16
add('well', 'body', at(hollow([(0.225, 0.42), (0.300, 0.44), (0.300, 0.590), (0.268, 0.618), (0.232, 0.600)][::1 if not LIGHT else 2], q), 0, CY, 0), steel(-0.25, 0.35), sharp=34)
e = ahead(ellipsoid(0.235, 0.105, 0.235, 10 if LIGHT else 16, 4 if LIGHT else 7))
add('core', 'body', ([v + Vector((0, CY, 0.51)) for v in e[0]], e[1], [max(0, 1.06 - math.hypot(v.x, v.y) / 0.235) for v in e[0]]), red, glow=True, outline=False)
# Eyes: two large ones, two small ones outside them
for sd in (-1, 1):
    for i, (x, y, r) in enumerate(((0.200, 0.300, 0.062), (0.335, 0.235, 0.042))):
        rr = 0.42 + (0.29 - y) * 0.95
        z = math.sqrt(max(0.01, rr * rr - x * x)) - 0.005
        n = Vector((x * sd, 0.25, z)).normalized()
        T = Matrix.Translation(Vector((x * sd, y, z))) @ Vector((0, 1, 0)).rotation_difference(n).to_matrix().to_4x4()
        if not LIGHT:
            add(f'socket{sd}{i}', 'body', moved(lathe([(r * 1.35, -0.03), (r * 1.35, 0.012), (r * 1.0, 0.020)], 8, 0), T), black(0, 0.4, 0.1), outline=False)
        g = ellipsoid(r, r * 0.62, r, 6 if LIGHT else 8, 3 if LIGHT else 4)
        add(f'eye{sd}{i}', 'body', (*moved(at(g, 0, 0.012, 0), T), [0.22 + 0.34 * max(0, v.y / (r * 0.62)) ** 2 for v in g[0]]), red, glow=True, outline=False)
    # Fangs
    fang = [(0.0, 0.0, 0.052, 0.060), (0.075, -0.075, 0.056, 0.060), (0.085, -0.200, 0.034, 0.038), (0.030, -0.330, 0.004, 0.005)]
    g = limb([(z, y, w, h) for z, y, w, h in (fang if not LIGHT else [fang[0], fang[1], fang[3]])], 4 if LIGHT else 6)
    add(f'fang{sd}', 'body', at(([Vector((v.x - sd * 0.25 * min(0, v.y + 0.05) * -1 * 0.35, v.y, v.z)) for v in g[0]], g[1]), sd * 0.125, -0.215, 0.455), steel(-0.55, -0.2), sharp=40)

# ── The shutters, meeting over the core ─────────────────────────────────────
for sd, t in ((-1, 'L'), (1, 'R')):
    M = Matrix.Translation(Vector((0, CY, 0.335)))
    x0 = -sd * 0.006 + sd * 0.0
    o = [(0.0, -0.285), (0.150, -0.285), (0.285, -0.150), (0.285, 0.150), (0.150, 0.285), (0.0, 0.285), (0.0, 0.085), (0.045, 0.040), (0.045, -0.040), (0.0, -0.085)]
    if LIGHT:
        o = o[:6]
    # (off the middle by its bone's own 2 cm)
    add(f'shutter{t}', f'shut{t}', face([(sd * (x - 0.012), y) for x, y in o], M, h=0.055, depth=0.0, bev=0.016), black(-0.25, 0.35, 0.85), sharp=36)
    for i, y in enumerate(() if LIGHT else (-0.165, 0.165)):
        add(f'shutslit{t}{i}', f'shut{t}', face([(sd * x, y + d) for x, d in ((0.055, -0.016), (0.175, -0.016), (0.195, 0.016), (0.055, 0.016))], M, h=0.062, depth=0, bev=0.004), red, glow=True, outline=False)

# ── The cannon ──────────────────────────────────────────────────────────────
c = 7 if LIGHT else 11
add('mount', 'gun', loft([[Vector((x * k, y * k + 0.03, z)) for x, y in ((-0.125, -0.10), (0.125, -0.10), (0.150, 0.02), (0.100, 0.105), (-0.100, 0.105), (-0.150, 0.02))] for z, k in ((-0.21, 0.72), (-0.15, 1.0), (0.13, 1.0), (0.19, 0.78))]), black(-0.1, 0.16, 0.75), sharp=34)
bar = [(0.078, 0.14), (0.078, 0.36), (0.118, 0.385), (0.118, 0.530), (0.098, 0.552), (0.062, 0.552), (0.056, 0.47)]
if LIGHT:
    bar = [bar[0], bar[2], bar[4], bar[6]]
add('barrel', 'gun', at(hollow(bar, c), 0, 0.045, 0), steel(-0.1, 0.16), sharp=34)
e = ahead(ellipsoid(0.062, 0.02, 0.062, c, 3))
add('bore', 'gun', ([v + Vector((0, 0.045, 0.485)) for v in e[0]], e[1], [max(0.1, 1 - math.hypot(v.x, v.y) / 0.07) for v in e[0]]), red, glow=True, outline=False)
if not LIGHT:
    for sd in (-1, 1):
        add(f'recoil{sd}', 'gun', at(hollow([(0.012, 0.10), (0.030, 0.10), (0.030, 0.33), (0.012, 0.33)], 6), sd * 0.115, -0.015, 0), steel(-0.05, 0.05), outline=False)

# ── The shell on its back ───────────────────────────────────────────────────
A, B, C = 0.355, 0.315, 0.440
u0 = 5 if LIGHT else 8
r0 = 3 if LIGHT else 4
inner = ellipsoid(A * 0.70, B * 0.70, C * 0.72, 7 if LIGHT else 10, 4 if LIGHT else 6)
add('nest', 'body', at(inner, *SAC), black(-0.2, 0.35, 0.0, hi='#3a2030', base='#24141e', lo='#0d080c'), outline=False)
# In it the next ones wait: their eyes
for i, (x, y, z) in enumerate(((-0.11, 0.205, -0.02), (0.11, 0.205, -0.02), (0, 0.215, -0.17), (0, 0.205, 0.13)) if not LIGHT else ((0, 0.20, -0.06),)):
    g = ellipsoid(0.052, 0.04, 0.052, 6, 3)
    add(f'waiting{i}', 'body', (*at(g, SAC[0] + x, SAC[1] + y, SAC[2] + z), [0.55 + 0.4 * max(0, v.y / 0.04) for v in g[0]]), red, glow=True, outline=False)
for sd, t in ((-1, 'L'), (1, 'R')):
    O = Vector(SAC) - (ABS[f'sac{t}'] - ABS['body'])
    R = []
    for i in range(u0 + 1):
        w = math.pi * (0.06 + 0.88 * i / u0)
        z, r = -math.cos(w) * C, math.sin(w)
        arc = [math.pi * j / r0 for j in range(r0 + 1)]
        out = [Vector((sd * (0.008 + A * r * math.sin(a)), B * r * math.cos(a), z)) for a in arc]
        back = [Vector((sd * (0.008 + A * 0.80 * r * math.sin(a)), B * 0.80 * r * math.cos(a), z * 0.93)) for a in arc[::-1]]
        R.append([v + O for v in (out + back)[::sd]])
    g = loft(R)
    seams = black(-0.35, 0.25, 0.7)

    def shell(v, n, tag, ao, curv, f=seams, o=O):
        # Bands across it, as an abdomen has
        k = max(0, math.cos((v.z - o.z) * 21)) ** 6
        return mix(f(v, n, tag, ao, curv), rgb('#0c0c12'), 0.7 * k)
    add(f'shell{t}', f'sac{t}', g, shell, sharp=36)
    # The widow's mark, half on each
    V, F, T = [], [], []
    for z0, z1, w0, w1 in ((-0.20, -0.045, 0.40, 0.07), (-0.045, 0.11, 0.07, 0.40)):
        b = len(V)
        n = 2
        for i in range(n + 1):
            z = z0 + (z1 - z0) * i / n
            r = math.sqrt(1 - (z / C) ** 2)
            for a in (0.030, w0 + (w1 - w0) * i / n):
                V.append(Vector((sd * (0.008 + (A * r + 0.010) * math.sin(a)), (B * r + 0.010) * math.cos(a), z)) + O)
                T.append(0.42 if a > 0.05 else 0.60)
        for i in range(n):
            f = (b + i * 2, b + i * 2 + 2, b + i * 2 + 3, b + i * 2 + 1)
            F.append(f if sd > 0 else f[::-1])
    add(f'mark{t}', f'sac{t}', (V, F, T), red, glow=True, outline=False)

# ── The legs ────────────────────────────────────────────────────────────────
s = 4 if LIGHT else 6
for k in range(6):
    L = KNEE - HIP
    thigh = [(-0.02, -0.03, 0.060, 0.065), (0.07, 0.075, 0.092, 0.110), (0.21, 0.225, 0.078, 0.088), (L + 0.01, KNEE_Y + 0.01, 0.050, 0.056)]
    add(f'thigh{k}', f'leg{k}', limb(thigh if not LIGHT else [thigh[0], thigh[1], thigh[3]], s, 0 if LIGHT else TAU / 12), black(-0.05, 0.36, 0.6), sharp=34, hull=1.0)
    if not LIGHT:
        # A steel pin through the knee
        g = lathe([(0.056, -0.092), (0.070, -0.078), (0.070, 0.078), (0.056, 0.092)], 8, 0)
        add(f'knee{k}', f'shin{k}', ([Vector((v.y, v.x, v.z)) for v in g[0]], [f[::-1] for f in g[1]]), steel(-0.07, 0.07), outline=False)
    D, H = FOOT - KNEE, -(BODY + HIP_Y + KNEE_Y)
    shin = [(-0.040, 0.095, 0.034, 0.034), (0.030, -0.040, 0.072, 0.096), (0.105, -0.270, 0.066, 0.100), (0.150, -0.640, 0.036, 0.062), (D, H, 0.003, 0.004)]
    add(f'shin{k}', f'shin{k}', limb(shin if not LIGHT else [shin[0], shin[2], shin[4]], s, 0 if LIGHT else TAU / 12), (lambda f, g: lambda v, n, tag, ao, curv: mix(f(v, n, tag, ao, curv), g(v, n, tag, ao, curv), max(0, min(1, (-0.52 - v.y) / 0.14))))(black(-0.7, 0.1, 0.8), steel(-1.1, -0.4)), sharp=34, hull=1.0)
    if not LIGHT:
        V = [Vector(p) for p in ((-0.016, -0.10, 0.1720), (0.016, -0.10, 0.1720), (0.016, -0.25, 0.2100), (-0.016, -0.25, 0.2100))]
        add(f'lamp{k}', f'shin{k}', (V, [(3, 2, 1, 0)], [0.6] * 4), red, glow=True, outline=False)

finish(P, BONES, 'Warden', lambda b: 'leg' if b[:3] in ('leg', 'shi') else 'body')
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'

# ── What is ever seen of it ─────────────────────────────────────────────────


def posed(lift=0.0, pitch=0.0, open_=0.0, sac=0.0, leg=(0, 0, 0), shin=(0, 0, 0)):
    M = {}
    for name, parent, p in BONES:
        q = Matrix.Translation(Vector(p))
        if name == 'body':
            q = Matrix.Translation(Vector((0, BODY + lift, 0))) @ Matrix.Rotation(pitch, 4, 'X')
        elif name[:4] == 'shut':
            sd = -1 if name[4] == 'L' else 1
            q = Matrix.Translation(Vector((p[0] + sd * 0.3 * open_, p[1], p[2]))) @ Matrix.Rotation(sd * 0.6 * open_, 4, 'Y')
        elif name[:3] == 'sac':
            sd = -1 if name[3] == 'L' else 1
            q = q @ trs(r=(0, 0, -sd * 1.05 * sac))
        elif name in TURN:
            a = (leg if name[:3] == 'leg' else shin)[int(name[-1]) % 3]
            q = q @ Matrix.Rotation(TURN[name], 4, 'Y') @ Matrix.Rotation(a, 4, 'X') @ Matrix.Rotation(-TURN[name], 4, 'Y')
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ q
    return {n: M[n] @ Matrix.Translation(-ABS[n]) for n in M}


SEEN = [posed(), posed(0.14, -0.42, 0, 0, (-0.7, 0.2, 0.4), (-0.9, 0.1, 0.2)), posed(-0.2, 0.2, 1, 0, (0.1, -0.3, -0.3), (-0.3, 0.3, 0.3)), posed(-0.08, 0.12, 1, 1), posed(0, 0, 0.5, 0.5, (0.2, -0.2, 0.2), (-0.2, 0.2, -0.2))]
UNDER, LOW = -12.0, 0.15
