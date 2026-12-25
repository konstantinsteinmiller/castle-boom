"""
The Glow Stalker, sculpted (roadmap #3d-stalker-unit): the Blackout Boulevard's
small black night hunter, scarier and cuter at once. A big bat-eared head on a
little ragged body, huge slit eyes under angry lids, a stitched shark's grin,
glowing ribs, the bow tie it always wore, two crescent blades that close like
pincers, a devil's tail, a wind-up key that never stops turning in its back,
one wheel under a torn hem.

Skeleton: src/game/models/figureBones.ts NIGHT_BONES (the drawn one's, two ears
and the tail more). A piece's name starts with the colour it takes from the
machine's own: main:, deep:, accent:, eye: or metal:.

Run like the others; builds the scene "Stalker". Metres at scale 1.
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
from master_parts import coat, merge, moved, box  # noqa: E402
from android_parts import along, shell_on  # noqa: E402

LIGHT = bool(globals().get('LIGHT'))
EAR = (0.185, 0.165, -0.10)
BONES = [('body', None, (0, 0, 0)), ('head', 'body', (0, 1.05, 0.15)),
         ('armL', 'body', (-0.3, 0.85, 0)), ('armR', 'body', (0.3, 0.85, 0)), ('wheel', 'body', (0, 0.22, 0)),
         ('earL', 'head', (-EAR[0], EAR[1], EAR[2])), ('earR', 'head', EAR), ('tail', 'body', (0, 0.50, -0.19)), ('key', 'body', (0, 0.690, -0.200))]
ORDER = [b[0] for b in BONES]
ABS = {}
for name, parent, p in BONES:
    ABS[name] = Vector(p) + (ABS[parent] if parent else Vector())
THICK = 0.015
FINE = 'iris'
# (the key turns on a bone of its own, the loader's: on the body, where, its axis, rad/s)
EXTRA = {'height': [1.3], 'spin': [0, 0, 0.690, -0.200, 0, 0, 1, 1.7]}
P, CUT = [], []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.002)
    k.setdefault('sharp', 40)
    k.setdefault('hull', 1.0)
    P.append(Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k))
    CUT.append(name)


def seg(a, b):
    return b if LIGHT else a


def sides():
    return (('L', -1), ('R', 1))


def at(x, y, z):
    return Matrix.Translation(Vector((x, y, z)))


# ── Paint ───────────────────────────────────────────────────────────────────

SUN = Vector((-0.5, 0.62, 0.60)).normalized()


def lit(f, hot, k=0.8, at=0.72):
    H = rgb(hot)
    return lambda v, n, tag, ao, curv: mix(f(v, n, tag, ao, curv), H, max(0, n.dot(SUN) - at) * k)


def night(y0, y1):
    return lit(coat('#2c2a52', '#1a1932', '#0b0a16', y0, y1, edge='#6e64cc', edge_k=0.42, crease='#040309'), '#8f86f0', 0.9, 0.80)


def dark(y0, y1):
    return lit(coat('#1d1b38', '#100f20', '#07060f', y0, y1, edge='#5a50ac', edge_k=0.5, crease='#030206'), '#6a62c8', 0.8, 0.78)


def steel(y0, y1):
    return lit(coat('#7a7ca6', '#474a6c', '#242640', y0, y1, edge='#c4c8f0', edge_k=0.8, crease='#0c0d18'), '#d0d4ff')


def black(v, n, tag, ao, curv):
    return mix(rgb('#0a0812'), rgb('#2a2444'), max(0, n.y) * 0.4 + max(0, curv) * 0.4)


PINK = [(0, '#7a0f66'), (0.3, '#e024b4'), (0.6, '#ff3fd2'), (0.85, '#ff9aea'), (1, '#fff0fc')]
CYAN = [(0, '#0a4a6a'), (0.3, '#12a8c8'), (0.6, '#3ff4ff'), (0.85, '#a8fbff'), (1, '#f2ffff')]


def pink(v, n, tag, ao, curv):
    return ramp(PINK, tag)


def cyan(v, n, tag, ao, curv):
    return ramp(CYAN, tag)


def white(v, n, tag, ao, curv):
    return rgb('#ffffff')


# ── Shapes ──────────────────────────────────────────────────────────────────
# The head: round cheeks, a small chin
HD = [(-0.235, 0.105, 0.105, 0, -0.10), (-0.185, 0.205, 0.195, 0, -0.10), (-0.10, 0.288, 0.268, 0, -0.10), (0.0, 0.315, 0.285, 0, -0.10),
      (0.10, 0.300, 0.270, 0, -0.10), (0.185, 0.228, 0.210, 0, -0.10), (0.240, 0.115, 0.108, 0, -0.10)]
HN = 2.2


def face(x, y):
    """How far out the head's front is at (x, y)."""
    y = max(HD[0][0], min(HD[-1][0], y))
    for a, b in zip(HD, HD[1:]):
        if y <= b[0]:
            k = (y - a[0]) / (b[0] - a[0])
            rx, rz = a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k
            break
    q = min(0.98, abs(x) / rx)
    return -0.10 + rz * (1 - q ** HN) ** (1 / HN)


def pad(o, h, rim=0.0, mid=0.5, heart=None, k=0.72, sink=0.012, surf=face, mean=None):
    """A patch laid on the face: its outline sunk in, its rim h proud, one ring
    further in; tags rim, mid (and heart in its middle)."""
    n = len(o)
    c = mean or (sum(p[0] for p in o) / n, sum(p[1] for p in o) / n)
    def row(f, q):
        return [Vector((x, y, surf(x, y) + q)) for x, y in ((c[0] + (p[0] - c[0]) * f, c[1] + (p[1] - c[1]) * f) for p in o)]
    V = row(1.0, -sink) + row(1.0, h * 0.7) + row(k, h)
    F = [(r * n + j, r * n + (j + 1) % n, (r + 1) * n + (j + 1) % n, (r + 1) * n + j) for r in range(2) for j in range(n)]
    T = [rim] * (2 * n) + [mid] * n
    V.append(Vector((c[0], c[1], surf(*c) + h)))
    T.append(mid if heart is None else heart)
    F += [(2 * n + j, 2 * n + (j + 1) % n, 3 * n) for j in range(n)]
    # (counter-clockwise from the front)
    a = sum(o[i][0] * o[(i + 1) % n][1] - o[(i + 1) % n][0] * o[i][1] for i in range(n))
    return V, F if a > 0 else [f[::-1] for f in F], T


def tapered(C, R, k, up=Vector((1, 0, 0))):
    """A round tube along C whose radius is R (one each)."""
    out = []
    for i, c in enumerate(C):
        d = (C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]).normalized()
        u = up.cross(d).normalized()
        w = d.cross(u)
        out.append([c + (u * math.cos(TAU * j / k) + w * math.sin(TAU * j / k)) * R[i] for j in range(k)])
    return loft(out)


# ── Head ────────────────────────────────────────────────────────────────────
add('main:skull', 'head', along(HD if not LIGHT else [HD[i] for i in (0, 1, 3, 5, 6)], seg(20, 10), HN), night(-0.24, 0.24), hull=1.0, sharp=70)


def almond(s, grow=0.0, n=14):
    """A big round eye, its top cut by an angry lid, low toward the nose."""
    out = []
    for i in range(n):
        a = TAU * i / n
        x = 0.132 + (0.092 + grow) * math.cos(a)
        y = 0.014 + (0.110 + grow) * math.sin(a)
        top = 0.052 + (x - 0.132) * 0.52 + grow * 0.9
        out.append((s * x, min(y, top)))
    return out


for t, s in sides():
    m = (s * 0.132, 0.000)
    add(f'black:socket{t}', 'head', pad(almond(s, 0.020, seg(14, 9)), 0.008, k=0.9, mean=m), black, outline=False)
    add(f'eye:iris{t}', 'head', pad(almond(s, 0.0, seg(14, 9)), 0.018, 0.22, 0.62, 0.92, k=0.70, sink=0.004, mean=m), cyan, glow=True, outline=False)
    # A cat's slit, looking a little inward, and the light in the eye
    x = s * 0.118
    add(f'black:slit{t}', 'head', pad([(x + 0.030 * math.sin(a) * abs(math.sin(a)) ** 0.3, -0.022 + 0.068 * math.cos(a)) for a in (TAU * i / seg(8, 6) for i in range(seg(8, 6)))][::-1], 0.026, k=0.6, sink=-0.008), black, outline=False)
    x = s * 0.132 - 0.034
    add(f'white:glint{t}', 'head', pad([(x + 0.021 * math.cos(TAU * i / 5), 0.000 + 0.024 * math.sin(TAU * i / 5)) for i in range(5)], 0.031, k=0.5, sink=-0.014), white, glow=True, outline=False)
    if not LIGHT:
        x = s * 0.132 + 0.040
        add(f'white:spark{t}', 'head', pad([(x + 0.009 * math.cos(TAU * i / 4), -0.056 + 0.010 * math.sin(TAU * i / 4)) for i in range(4)], 0.027, k=0.5, sink=-0.012), white, glow=True, outline=False)
    # The lid: a heavy brow along the cut
    B = [(0.024, -0.022), (0.052, 0.006), (0.140, 0.062), (0.226, 0.106), (0.244, 0.136), (0.200, 0.146), (0.100, 0.098), (0.028, 0.040)]
    add(f'main:lid{t}', 'head', pad([(s * a, b) for a, b in B], 0.046, k=0.66, sink=0.02), night(-0.10, 0.17), outline=not LIGHT, hull=0.7)
    if not LIGHT:
        # Two dashes on each cheek: a blush
        for i in range(2):
            x, y = s * (0.196 + 0.030 * i), -0.112 + 0.012 * i
            add(f'accent:blush{t}{i}', 'head', pad([(x - 0.004 - 0.008 * s, y - 0.017), (x + 0.004 - 0.008 * s, y - 0.017), (x + 0.004 + 0.008 * s, y + 0.017), (x - 0.004 + 0.008 * s, y + 0.017)], 0.008, 0.4, 0.55, k=0.6, sink=0.004), pink, glow=True, outline=False)

# The grin: a crescent, a black zigzag of teeth across it
W = 0.158


def lips(x):
    u = 1 - (x / W) ** 2
    return -0.088 - 0.030 * u, -0.088 - 0.086 * u


n = seg(6, 4)
xs = [W * (-1 + 2 * i / n) for i in range(n + 1)]
o = [(x, lips(x)[1]) for x in xs] + [(x, lips(x)[0]) for x in xs[-2:0:-1]]
add('black:mouth', 'head', pad([(x * 1.10, y + (0.013 if i > n else -0.013 if 0 < i < n else 0)) for i, (x, y) in enumerate(o)], 0.006, k=0.9, sink=0.012), black, outline=False)
add('accent:grin', 'head', pad(o, 0.014, 0.35, 0.72, 0.95, k=0.62, sink=0.004), pink, glow=True, outline=False)
Z = []
m = seg(11, 7)
for i in range(m + 1):
    x = W * 0.94 * (-1 + 2 * i / m)
    a, b = lips(x)
    Z.append((x, a + (b - a) * (0.12 if i % 2 else 0.88)))
V, F = [], []
for i, (x, y) in enumerate(Z):
    for q in (0.0055, -0.0055):
        V.append(Vector((x, y + q, face(x, y) + 0.020)))
F = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(m)]
add('black:teeth', 'head', (V, F), black, outline=False)
P[-1].hub = Vector((0, -0.1, 0))

# Two fangs over the lip
for t, s in sides():
    x = s * 0.088
    y = lips(x)[0]
    add(f'white:fang{t}', 'head', pad([(x - 0.013, y + 0.004), (x + 0.004 * s, y - 0.052), (x + 0.013, y + 0.004)], 0.030, k=0.5, sink=-0.010), lambda v, n, tag, ao, curv: rgb('#fff4ff'), glow=True, outline=False)
if not LIGHT:
    # Three little spikes over the crown
    for i, (z, h) in enumerate(((0.02, 0.070), (-0.08, 0.088), (-0.18, 0.066))):
        y = 0.222 - 0.55 * abs(z + 0.10) ** 1.5
        add(f'deep:spike{i}', 'head', loft([[Vector((a * k, y - 0.03 + q, z + b * k - g)) for a, b in ((0.026, 0), (0, 0.036), (-0.026, 0), (0, -0.036))] for q, k, g in ((0.0, 1.0, 0.0), (0.03 + h, 0.08, 0.045))]), dark(0.18, 0.32), sharp=20, hull=0.9)

# ── Ears ────────────────────────────────────────────────────────────────────
for t, s in sides():
    # (y, middle, half its width, how thick, how far back); a bite out of the left one
    E = [(-0.050, 0.000, 0.105, 0.048, 0.0), (0.060, 0.020, 0.110, 0.044, 0.0), (0.170, 0.052, 0.078, 0.034, -0.014), (0.270, 0.092, 0.038, 0.022, -0.040), (0.345, 0.130, 0.004, 0.004, -0.070)]
    if LIGHT:
        E = [E[0], E[1], E[2], E[4]]
    R = [[Vector((s * (c + w * a), y, z + d * b)) for a, b in ((1, 0.0), (0.45, 0.42), (-0.45, 0.42), (-1, 0.0), (-0.40, -1), (0.40, -1))] for y, c, w, d, z in E]
    if t == 'L' and not LIGHT:
        for j in (0, 1, 5):
            R[2][j].x += 0.045
    if s < 0:
        R = [r[::-1] for r in R]
    add(f'main:ear{t}', f'ear{t}', loft(R), night(-0.05, 0.36), sharp=44)
    # Its glowing inside
    I = [(0.030, 0.012, 0.052), (0.120, 0.036, 0.046), (0.215, 0.070, 0.020), (0.262, 0.092, 0.002)]
    if t == 'L':
        I = [(y, c - 0.010, w * 0.8) for y, c, w in I]
    zf = [0.0405, 0.036, 0.024, 0.012]
    V, T = [], []
    for (y, c, w), z in zip(I, zf):
        V += [Vector((s * (c - w), y, z - 0.012)), Vector((s * c, y, z)), Vector((s * (c + w), y, z - 0.012))]
        T += [0.25, 0.78, 0.25]
    F = []
    for i in range(3):
        for j in range(2):
            f = (3 * i + j, 3 * i + j + 1, 3 * i + j + 4, 3 * i + j + 3)
            F.append(f if s > 0 else f[::-1])
    add(f'accent:inner{t}', f'ear{t}', (V, F, T), pink, glow=True, outline=False)
    P[-1].hub = Vector((s * 0.05, 0.1, -0.3))

    # The steel cup each ear turns in, a bolt at the temple
    if not LIGHT:
        g = lathe([(0.082, -0.020), (0.094, 0.006), (0.094, 0.030), (0.066, 0.044)], 9, 0)
        add(f'metal:cup{t}', 'head', ([at(s * EAR[0], EAR[1] - 0.030, EAR[2]) @ Matrix.Rotation(-s * 0.42, 4, 'Z') @ Matrix.Diagonal((1.12, 1, 0.80, 1)) @ v for v in g[0]], g[1]), steel(0.10, 0.22), outline=False)
        g = lathe([(0.052, -0.02), (0.052, 0.018), (0.034, 0.030), (0.0, 0.030)], 8, 0)
        add(f'metal:bolt{t}', 'head', ([at(s * 0.300, 0.030, -0.13) @ Matrix.Rotation(-s * math.pi / 2, 4, 'Z') @ v for v in g[0]], g[1]), steel(-0.03, 0.09), outline=False)

# ── Body ────────────────────────────────────────────────────────────────────
BD = [(0.38, 0.170, 0.165, 0, -0.02), (0.46, 0.222, 0.205, 0, -0.02), (0.58, 0.222, 0.205, 0, 0.0), (0.70, 0.245, 0.215, 0, 0.015), (0.79, 0.205, 0.185, 0, 0.03), (0.87, 0.110, 0.110, 0, 0.045)]
add('main:trunk', 'body', along(BD if not LIGHT else [BD[i] for i in (0, 1, 3, 5)], seg(12, 8)), night(0.36, 0.88), sharp=70)
# A rib cage that glows through: a breastbone, three pairs
add('accent:bone', 'body', (lambda g: (*g, [0.8] * len(g[0])))(shell_on(BD, -0.055, 0.055, 0.500, 0.705, h=0.012, nu=1, nv=1, sink=0.004, bev=0.003)), pink, glow=True, outline=False)
for i in range(seg(3, 2)):
    for t, s in sides():
        y = 0.660 - i * 0.062
        a0, a1 = 0.17, 0.80 - 0.13 * i
        g = shell_on(BD, min(s * a0, s * a1), max(s * a0, s * a1), y - 0.012, y + 0.012, h=0.012, nu=2, nv=1, sink=0.004, bev=0.003,
                     edge=lambda u, y=y, s=s: (y - 0.012 + 0.030 * (u if s > 0 else 1 - u), y + 0.014 + 0.018 * (u if s > 0 else 1 - u)))
        add(f'accent:rib{t}{i}', 'body', (*g, [0.78 - 1.1 * abs(v.x) for v in g[0]]), pink, glow=True, outline=False)
# The bow tie
for t, s in sides():
    R = [[Vector((s * x, 0.782 + y, 0.228 + z)) for y, z in ((h, -d), (h, d), (-h, d), (-h, -d))] for x, h, d in ((0.012, 0.016, 0.012), (0.060, 0.038, 0.020), (0.092, 0.050, 0.012))]
    if s < 0:
        R = [r[::-1] for r in R]
    g = loft(R)
    add(f'accent:bow{t}', 'body', (*g, [0.30 + 5.0 * abs(v.x) if v.z > 0.23 else 0.2 for v in g[0]]), pink, glow=True, outline=False)
add('white:knot', 'body', moved(box(0.036, 0.040, 0.050), at(0, 0.782, 0.230)), lambda v, n, tag, ao, curv: rgb('#ffb8f0'), glow=True, outline=False)
# The torn hem over its wheel
k = seg(14, 10)
R = []
for y, r, drop in ((0.470, 0.205, 0.0), (0.400, 0.262, 0.0), (0.335, 0.285, 0.105), (0.350, 0.252, 0.095), (0.420, 0.200, 0.0)):
    R.append([Vector((r * math.sin(TAU * j / k), y - (drop if j % 2 else 0) - (0.03 if drop and j % 4 == 1 else 0), -0.02 + r * 0.95 * math.cos(TAU * j / k))) for j in range(k)])
add('deep:hem', 'body', loft(R, False, False), dark(0.18, 0.47), sharp=46, hull=0.9)
# The fork that holds the wheel
for t, s in sides():
    add(f'metal:fork{t}', 'body', moved(box(0.030, 0.230, 0.062), at(s * 0.104, 0.300, 0)), steel(0.18, 0.42), outline=False)

# The key in its back
AFT = Matrix.Rotation(-math.pi / 2, 4, 'X')      # y → −z
add('metal:lock', 'body', ([at(0, 0.690, -0.185) @ AFT @ v for v in lathe([(0.062, -0.02), (0.062, 0.018), (0.040, 0.030)], seg(9, 6), 0)[0]], lathe([(0.062, -0.02), (0.062, 0.018), (0.040, 0.030)], seg(9, 6), 0)[1]), steel(0.62, 0.76), outline=False)
add('metal:shank', 'key', ([AFT @ v for v in lathe([(0.016, 0.0), (0.016, 0.135)], 5, 0)[0]], lathe([(0.016, 0.0), (0.016, 0.135)], 5, 0)[1]), steel(-0.02, 0.05), outline=False)
for t, s in sides():
    # Its two ears: a ring each
    m = seg(8, 6)
    V, F = [], []
    for j in range(m):
        c, q = math.cos(TAU * j / m), math.sin(TAU * j / m)
        for r, z in ((0.062, -0.011), (0.062, 0.011), (0.030, 0.011), (0.030, -0.011)):
            V.append(Vector((s * 0.066 + r * c * 1.05, r * q * 0.86, -0.150 + z)))
    F = [(4 * j + i, 4 * j + (i + 1) % 4, 4 * ((j + 1) % m) + (i + 1) % 4, 4 * ((j + 1) % m) + i) for j in range(m) for i in range(4)]
    add(f'metal:key{t}', 'key', (V, F), steel(-0.06, 0.06), sharp=46, hull=0.8)

# ── Wheel ───────────────────────────────────────────────────────────────────
ON = Matrix.Rotation(-math.pi / 2, 4, 'Z')       # y → x
g = lathe([(0.120, -0.052), (0.196, -0.064), (0.220, -0.030), (0.220, 0.030), (0.196, 0.064), (0.120, 0.052)], seg(16, 10), 0)
add('deep:tyre', 'wheel', ([ON @ v for v in g[0]], g[1]), lit(lambda v, n, tag, ao, curv: mix(rgb('#17151f'), rgb('#4a4660'), max(0, min(1, 0.25 + curv * 1.2))), '#8a86b0', 0.5), sharp=40)
for t, s in sides():
    # A pink ring and three spokes: it is seen to turn
    M = Matrix.Rotation(-s * math.pi / 2, 4, 'Z')
    g = lathe([(0.150, 0.055), (0.164, 0.066), (0.180, 0.0605)], seg(14, 9), 0, cap=False)
    add(f'accent:ring{t}', 'wheel', ([M @ v for v in g[0]], g[1], [0.55] * len(g[0])), pink, glow=True, outline=False)
    if not LIGHT:
        Q = [moved(box(0.022, 0.012, 0.130), Matrix.Rotation(TAU * i / 3, 4, 'Y') @ at(0, 0.058, 0.085)) for i in range(3)]
        g = merge(Q)
        add(f'accent:spokes{t}', 'wheel', ([M @ v for v in g[0]], g[1], [0.4] * len(g[0])), pink, glow=True, outline=False)
        g = lathe([(0.050, 0.05), (0.050, 0.076), (0.030, 0.088)], 7, 0)
        add(f'metal:hub{t}', 'wheel', ([M @ v for v in g[0]], g[1]), steel(-0.05, 0.05), outline=False)

# ── Arms ────────────────────────────────────────────────────────────────────
for t, s in sides():
    b = f'arm{t}'
    g = ellipsoid(0.090, 0.084, 0.090, seg(9, 7), seg(6, 4))
    add(f'main:shoulder{t}', b, g, night(-0.09, 0.09), hull=0.9, sharp=80)
    add(f'metal:bone{t}', b, along([(-0.235, 0.036, 0.036, 0, 0.03), (-0.04, 0.042, 0.042, 0, 0)], seg(6, 5)), steel(-0.22, 0), outline=False)
    CF = [(-0.365, 0.060, 0.058, 0, 0.05), (-0.340, 0.082, 0.076, 0, 0.05), (-0.240, 0.070, 0.066, 0, 0.04), (-0.185, 0.050, 0.048, 0, 0.03)]
    add(f'deep:cuff{t}', b, along(CF if not LIGHT else CF[1:], seg(8, 6)), dark(-0.37, -0.18))
    if not LIGHT:
        # Two studs' worth of glow round the cuff
        add(f'accent:band{t}', b, (lambda g: (*g, [0.5] * len(g[0])))(shell_on(CF, -math.pi, math.pi, -0.300, -0.280, h=0.008, nu=8, nv=1, n=2.6, sink=0.004, bev=0.003)), pink, glow=True, outline=False)
    # The blade: a crescent, out and then in, so the two close like pincers
    C = [Vector((s * x, y, z)) for x, y, z in ((0.000, -0.350, 0.050), (0.070, -0.455, 0.062), (0.098, -0.575, 0.082), (0.060, -0.690, 0.108), (-0.040, -0.790, 0.140))]
    H = [0.034, 0.050, 0.050, 0.036, 0.001]
    if LIGHT:
        C, H = [C[i] for i in (0, 2, 3, 4)], [H[i] for i in (0, 2, 3, 4)]
    R, T = [], []
    for i, c in enumerate(C):
        d = (C[min(i + 1, len(C) - 1)] - C[max(i - 1, 0)]).normalized()
        f = Vector((0, 0, 1))
        o = d.cross(f).normalized() * -s        # its outer edge
        if o.x * s < 0 and i < 3:
            o = -o
        r = [c + o * H[i], c + f * H[i] * 0.42, c - o * H[i] * 0.85, c - f * H[i] * 0.42]
        R.append(r if s > 0 else r[::-1])
        q = [1.0, 0.62, 0.30, 0.55]
        T += q if s > 0 else q[::-1]
    V, F = loft(R)
    add(f'accent:blade{t}', b, (V, F, T + [0.5] * (len(V) - len(T))), pink, glow=True, outline=False, sharp=10)
    add(f'metal:guard{t}', b, moved(box(0.120, 0.034, 0.070), at(s * 0.012, -0.372, 0.052) @ Matrix.Rotation(s * 0.35, 4, 'Z')), steel(-0.40, -0.35), outline=not LIGHT)

# ── Tail ────────────────────────────────────────────────────────────────────
C = [Vector(p) for p in ((0, 0, 0.03), (0.03, -0.02, -0.10), (0.09, 0.06, -0.19), (0.13, 0.19, -0.20), (0.12, 0.29, -0.16))]
if LIGHT:
    C = [C[0], C[1], C[3], C[4]]
add('deep:whip', 'tail', tapered(C, [0.034, 0.026, 0.022, 0.016, 0.012][:len(C)], seg(5, 4)), dark(-0.05, 0.3), hull=0.9)
o = [(0.0, 0.0), (0.062, 0.030), (0.034, 0.052), (0.0, 0.135), (-0.034, 0.052), (-0.062, 0.030)]
R = [[Vector((0.12 + x * f, 0.275 + y * f + (1 - f) * 0.05, -0.158 + z)) for x, y in o] for f, z in ((0.55, -0.020), (1.0, 0.0), (0.55, 0.020))]
V, F = loft(R)
add('accent:spade', 'tail', (V, F, ([0.8] * 6 + [0.3] * 6 + [0.8] * 6 + [0.8] * 9)[:len(V)]), pink, glow=True, outline=False)

finish(P, BONES, 'Stalker', lambda b: 'head' if b[:3] == 'ear' else b)
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'


def posed(**r):
    M = {}
    for name, parent, p in BONES:
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ trs(p, r.get(name, (0, 0, 0)))
    return {n: M[n] @ Matrix.Translation(-ABS[n]) for n in M}


SEEN = [posed(body=(0.15, 0, 0), armL=(0.2, 0.2, -0.2), armR=(0.2, -0.2, 0.2)), posed(body=(0.15, 0.3, 0.05), armL=(-1.6, 0.2, -0.2), armR=(-1.6, -0.2, 0.2), wheel=(1.0, 0, 0)),
        posed(body=(0.55, 0, 0), head=(-0.2, 0, 0), armL=(-1.6, 0.2, -0.2), armR=(-1.6, -0.2, 0.2), wheel=(2.1, 0, 0), earL=(-0.4, 0, 0), earR=(-0.4, 0, 0)), posed(armL=(-0.8, 0.2, -0.2), armR=(-0.8, -0.2, 0.2), wheel=(4, 0, 0), tail=(0.3, 0.4, 0))]
UNDER, LOW = -12.0, 0.15
