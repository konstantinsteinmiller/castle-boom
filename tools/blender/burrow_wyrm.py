"""
The Burrow Wyrm, sculpted (roadmap #3d-burrow-wyrm) after the promotion picture:
a mining worm of rusted iron bands over a molten core. A skull of hewn plates
under a crest of thorns, scowling ember eyes, a steel drill wound with brass for
a snout, a jaw full of teeth under it with two great hooks; eight segments, each
of two bands with a bolted lug on either flank and a fin on its back, some of
them striped black and yellow; a thorned tail.

The drawn one's skeleton, and a lower jaw that opens (src/game/models/figureBones.ts).
Metres at scale 1. Every segment hangs off the root: the fight lays them along
the way the head has gone.

Run like the Masters' scripts; builds the scene "BurrowWyrm". With LIGHT = True
the hewn blocks and the bands come plain: what the light version is packed from
(LITE 0.3, WHOLE from here).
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
import hewn_parts
importlib.reload(hewn_parts)
from mathutils import noise  # noqa: E402
from sculpt_kit import *  # noqa: E402,F403
from master_parts import coat, merge, moved, tube_on, Skin  # noqa: E402
from android_parts import flat  # noqa: E402
from hewn_parts import gem, rivets  # noqa: E402

SEGS, NECK, GAP = 8, 0.78, 0.6


def seg_r(i):
    return 0.5 - 0.24 * i / (SEGS - 1)


# src/game/models/figureBones.ts
BONES = [
    ('root', None, (0, 0, 0)), ('head', 'root', (0, 0.5, 0)), ('drill', 'head', (0, 0, 0.42)), ('jaw', 'head', (0, -0.16, -0.12)),
    ('jawL', 'jaw', (-0.4, 0.06, 0.46)), ('jawR', 'jaw', (0.4, 0.06, 0.46)),
    *((f'seg{i}', 'root', (0, seg_r(i), -(NECK + i * GAP))) for i in range(SEGS))
]
FLAT = 0.94      # (a band is that much lower than wide)

LIGHT = hewn_parts.LIGHT = bool(globals().get('LIGHT'))
ORDER = [b[0] for b in BONES]
THICK = 0.016
FINE = 'eye|maw|tooth'
EXTRA = {'height': [2.4]}
P, CUT = [], []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.003)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


# ── Paint ───────────────────────────────────────────────────────────────────

def rust(base, k=1.0, seed=0.0, size=4.0):
    """Rust in blots over a paint, its middle bright, and dust in the pores."""
    A, B = rgb('#b4582a'), rgb('#6a3220')

    def f(v, n, tag, ao, curv):
        q = noise.noise(Vector((v.x * size + seed, v.y * size - seed, v.z * size + seed * 2))) + 0.5 * noise.noise(Vector((v.x + seed, v.y, v.z)) * size * 3.3)
        t = max(0, min(1, (q - 0.12) * 2.6))
        return mix(base(v, n, tag, ao, curv), mix(B, A, t), t * 0.72 * k)
    return f


def iron(y0, y1, k=1.0, seed=0.0, dim=0.0):
    h, b, l = (mix(rgb(c), rgb('#141012'), dim) for c in ('#c2c6d2', '#7b7f8e', '#363846'))
    hx = lambda c: '#' + ''.join(f'{round(x * 255):02x}' for x in c)  # noqa: E731
    return rust(coat(hx(h), hx(b), hx(l), y0, y1, edge='#f2f4fa', edge_k=0.75, crease='#0a0810'), k, seed)


def hewn(seed=0.0, dim=0.0):
    """Hewn iron (`gem`'s tags): every face a tone, its worn ridges pale."""
    D, L, W, C = rgb('#4e505e'), rgb('#c6cad6'), rgb('#f6f8ff'), rgb('#0a0810')

    def base(v, n, tag, ao, curv):
        h = int(tag + 0.004)
        t = tag - h
        c = W if t > 0.95 else mix(D, L, t)
        c = mix(c, D, max(0, 0.45 - h / 99) * 0.5 + dim)
        return mix(c, C, (1 - ao) ** 0.85 * 0.85)
    return rust(base, 0.8, seed)


def steel(y0, y1):
    return coat('#ffffff', '#c6cad4', '#767b8a', y0, y1, edge='#ffffff', edge_k=0.8, crease='#1c1a22')


def dark(y0, y1):
    return coat('#5a5a68', '#383844', '#1a1a24', y0, y1, edge='#9c9cae', edge_k=0.5, crease='#070506')


def brass(y0, y1):
    return coat('#ffe640', '#ffc40a', '#d08600', y0, y1, edge='#fff9b8', edge_k=0.8, crease='#4a2400')


def fang(y0, y1):
    """Steel teeth, soot at the root (y0) and bright at the point (y1)."""
    S = [(0, '#3f3a3e'), (0.25, '#8d8a92'), (0.6, '#d9dce4'), (1, '#ffffff')]

    def f(v, n, tag, ao, curv):
        c = mix(ramp(S, tag), rgb('#6b6670'), max(0, -n.y) * 0.35 + max(0, -n.z) * 0.2)
        return mix(c, rgb('#ffffff'), min(1, max(0, curv - 0.2)) * 0.5)
    return f


HEAT = [(0, '#fff6c8'), (0.25, '#ffd75a'), (0.55, '#ff9a26'), (0.8, '#e8500f'), (1, '#7a1606')]


def molten(seed, hot):
    """What burns in it: `hot(v)` 0 white … 1 dying embers, in drifts."""
    def f(v, n, tag, ao, curv):
        q = noise.noise(Vector((v.x * 5 + seed, v.y * 5, v.z * 5 - seed)))
        return ramp(HEAT, max(0, min(1, hot(v) + q * 0.45)))
    return f


# ── Shapes ──────────────────────────────────────────────────────────────────

FWD = Matrix.Rotation(math.pi / 2, 4, 'X')      # (a lathe's up → forward)


def block(name, bone, w, h, d, p, r=(0, 0, 0), seed=0, cut=0.18, tilt=0.06, edges=2, keep=0.4, rim=0.010, hull=0.5, dim=0.0):
    """A hewn iron plate."""
    CUT.append(name)
    return add(name, bone, gem(w, h, d, seed, cut, tilt, trs(p, r), edges, rim, None, keep), hewn(seed * 1.7, dim), sharp=12, hull=1.0 if LIGHT else hull)


def thorn(base, up, back, l, w, flatness=0.45, sides=4, cuts=(0.0, 0.35, 0.7), bend=0.35, foot=1.0):
    """A thorn: broad along `back` and thin across, drawn out to a point that
    leans the way `back` points. Tag: how far up."""
    up, back = Vector(up).normalized(), Vector(back)
    back = (back - up * back.dot(up)).normalized()
    out = up.cross(back)
    R, T = [], []
    for s in cuts:
        k = w * (1 - s) ** 0.8 * (foot if s == 0 else 1)
        c = Vector(base) + up * l * s + back * l * bend * s * s
        R.append([c + back * math.cos(TAU * j / sides) * k + out * math.sin(TAU * j / sides) * k * flatness for j in range(sides)])
        T += [s] * sides
    V, F = loft(R, True, False)
    n, at = len(V), (len(cuts) - 1) * sides
    V.append(Vector(base) + up * l + back * l * bend)
    F += [(n, at + j, at + (j + 1) % sides) for j in range(sides)]
    return V, F, T + [0.0, 1.0]


def on(R, a, z, off=0.0):
    """A place on a band of radius R: `a` round it from the top toward +x."""
    return Vector(((R + off) * math.sin(a), (R + off) * FLAT * math.cos(a), z))


def lug(R, a0, a1, z0, z1, h, n=2, b=0.010):
    """A plate bent round a band."""
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        out.append([on(R, a, z, y) for z, y in ((z0, -0.02), (z0, h - b), (z0 + b, h), (z1 - b, h), (z1, h - b), (z1, -0.02))])
    return loft(out)


def stripe(R, a, w, z0, z1, skew, h=0.008, n=2):
    """One yellow bar laid aslant over a band."""
    out = []
    for i in range(n + 1):
        t = i / n
        c = a + skew * (t - 0.5)
        out.append([on(R, c + s * w / 2, z0 + (z1 - z0) * t, y) for s, y in ((-1, -0.012), (-1, h), (0, h + R * (1 / math.cos(w / 2) - 1)), (1, h), (1, -0.012))])
    return loft(out)


def bolt(r, h, p, n, slot=False):
    """A hex head turned to `n` (its flats broken)."""
    q = Matrix.Translation(Vector(p)) @ Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
    return moved(lathe([(r, -0.02), (r, h * 0.7), (r * 0.80, h), (0.0, h)], 8 if slot else 6, 0, cap=False), q), q


def band(name, bone, R, z0, z1, paint, segs, rim=0.022, flare=0.02, hull=0.5):
    """An iron hoop: broken rims, its rear a little wider than its front."""
    q = [(R * 0.70, z0), (R * (1 + flare) - rim, z0), (R * (1 + flare), z0 + rim), (R, z1 - rim), (R - rim, z1), (R * 0.70, z1)]
    if LIGHT:
        CUT.append(name)
        q = [q[0], (R * (1 + flare), z0), (R, z1), q[5]]
    V, F = lathe(q, segs, 0)
    return add(name, bone, ([Vector((v.x, v.z * FLAT, v.y)) for v in V], F), paint, sharp=30, hull=hull)


def crack(name, bone, skin, pts, w=0.0065):
    out = []
    for i in range(len(pts) - 1):
        a, b = Vector(pts[i]), Vector(pts[i + 1])
        k = max(1, round((b - a).length / 0.09))
        out += [skin(*a.lerp(b, j / k)) for j in range(k)]
    add(name, bone, tube_on(out + [skin(*pts[-1])], w=w, proud=0.0036), flat('#120b0b'), outline=False)


# ── The drill: steel, a brass thread wound round it, studs between ──────────
D0, DL = 0.365, 1.0


def cone(t):
    return D0 * (1 - t) ** 0.88


ts = (0.0, 0.18, 0.40, 0.62, 0.82, 0.93)
V, F = lathe([(0.30, -0.10), (D0 * 0.97, -0.10)] + [(cone(t), t * DL) for t in ts] + [(0.0, DL)], 14 if LIGHT else 18, 0)


def bit(v, n, tag, ao, curv):
    """Turned steel: light in bars along it (it spins, so no light side), dark to the root."""
    a = math.atan2(v.y, v.x)
    t = max(0, min(1, v.z / DL))
    s = 0.5 + 0.5 * math.sin(a * 3 + t * 5)
    c = mix(rgb('#6f7280'), rgb('#dfe3ec'), s * 0.75 + t * 0.35)
    q = noise.noise(Vector((v.x * 9, v.y * 9, v.z * 9)))
    c = mix(c, rgb('#8a5a3c'), max(0, q - 0.15) * 0.9 * (1 - t))
    return mix(c, rgb('#2a2428'), max(0, 0.12 - t) * 4 + (1 - ao) * 0.6)


add('bit', 'drill', ([Vector((v.x, v.z, v.y)) for v in V], F), bit, sharp=50, hull=0.8)
R, T = [], []
turns, per = 4.2, 10 if LIGHT else 15
n = round(turns * per)
for i in range(n + 1):
    t = 0.045 + 0.80 * (i / n) ** 0.92
    a = TAU * turns * i / n
    o, r = Vector((math.cos(a), math.sin(a), 0)), cone(t)
    w = 0.026 * (0.45 + 0.55 * (1 - t))
    z = t * DL
    R.append([o * (r + y) + Vector((0, 0, z + x)) for x, y in ((-w, -0.012), (-w * 0.6, w * 1.35), (w * 0.6, w * 1.35), (w, -0.012))])
add('thread', 'drill', loft(R), brass(-0.36, 0.36), sharp=40, outline=not LIGHT, hull=1.0)
CUT.append('thread')
P[-1].hub = Vector((0, 0, 0.35))
studs = []
for t, k in ((0.130, 8), (0.315, 7), (0.505, 5)):
    for j in range(k):
        a = TAU * (j + t * 3) / k
        # (between two turns of the thread, wherever that runs here)
        u = a / TAU
        best = min(range(-1, 6), key=lambda m: abs((max(0, (u + m + 0.5) / turns)) ** 0.92 * 0.80 + 0.045 - t))
        z = 0.045 + 0.80 * max(0.0, (u + best + 0.5) / turns) ** 0.92
        studs.append((Vector((math.cos(a), math.sin(a), 0)) * (cone(z) + 0.001) + Vector((0, 0, z * DL)), (math.cos(a), math.sin(a), 0.35)))
add('studs', 'drill', rivets(studs, 0.030), brass(-0.36, 0.36), outline=False)
add('shaft', 'drill', moved(lathe([(0.0, -0.52), (0.20, -0.52), (0.20, 0.0), (0.0, 0.0)], 12, 0), FWD), dark(-0.2, 0.2), sharp=40, hull=0.7)

# ── The skull ───────────────────────────────────────────────────────────────
rows = [(-0.50, 0.350, 0.350, -0.340), (-0.36, 0.450, 0.450, -0.360), (-0.12, 0.520, 0.500, -0.250), (0.10, 0.535, 0.500, -0.140), (0.25, 0.520, 0.470, -0.090), (0.345, 0.470, 0.430, -0.060), (0.375, 0.400, 0.370, -0.030)]
S = []
for z, w, t, b in rows:
    c, h = (t + b) / 2, (t - b) / 2
    S.append([(x, c + y, z) for x, y in (sup(TAU * j / 22, w, h, 2.9) for j in range(22))])
SK = add('skull', 'head', loft(S), iron(-0.30, 0.52, 1.0, 2.0, 0.15), sharp=34, hull=0.6)
sk = Skin(SK)
# The socket the drill turns in
add('collar', 'head', moved(lathe([(0.24, 0.30), (0.425, 0.30), (0.430, 0.405), (0.405, 0.435), (0.300, 0.435), (0.290, 0.36)], 20, 0), FWD), dark(-0.42, 0.42), sharp=34, hull=0.7)
add('ringlet', 'head', moved(lathe([(0.36, 0.425), (0.424, 0.425), (0.418, 0.452), (0.375, 0.456)], 20, 0, cap=False), FWD), brass(-0.4, 0.4), sharp=40, outline=False)
P[-1].hub = Vector((0, 0, 0.0))
# The hoop its neck comes out of
add('nape', 'head', ([Vector((v.x, v.z * 0.96 + 0.01, v.y)) for v in lathe([(0.30, -0.545), (0.440, -0.545), (0.465, -0.520), (0.475, -0.425), (0.450, -0.400), (0.30, -0.400)], 14 if LIGHT else 20, 0)[0]], lathe([(1, 0)] * 6, 14 if LIGHT else 20, 0)[1]), iron(-0.46, 0.46, 0.9, 6, 0.30), sharp=30, hull=0.5)
# …and the ball of its neck in it, burning where it bends down to the body
V, F = ellipsoid(0.415, 0.405, 0.255, 16, 7)
add('ball', 'head', ([v + Vector((0, 0.010, -0.490)) for v in V], F), iron(-0.40, 0.42, 1.2, 7, 0.22), sharp=24, hull=0.6)
for k, y in enumerate((0.200, 0.020)):
    w = math.sqrt(1 - ((y - 0.010) / 0.405) ** 2)
    rail = [(Vector((math.sin(a) * 0.415 * w, y, -0.490 - math.cos(a) * 0.255 * w)), Vector((math.sin(a) * 0.5, 0.0, -math.cos(a)))) for a in (-1.25 + 2.5 * j / 8 for j in range(9))]
    add(f'rib{k}', 'head', tube_on(rail, w=0.030, proud=0.026), dark(-0.2, 0.3), sharp=40, outline=False)
V, F = ellipsoid(0.350, 0.300, 0.290, 14, 8)
add('neckcore', 'head', ([v + Vector((0, -0.215, -0.440)) for v in V], F), molten(6.0, lambda v: 0.2 + 1.3 * max(0, v.y + 0.30)), glow=True, outline=False)
# What burns in its throat
V, F = ellipsoid(0.430, 0.235, 0.350, 16, 9)
add('maw', 'head', ([v + Vector((0, -0.150, 0.030)) for v in V], F), molten(3.0, lambda v: 0.15 + 1.1 * max(0, v.y + 0.18) + 0.9 * max(0, -v.z - 0.05)), glow=True, outline=False)

# Its plates
block('brainpan', 'head', 0.560, 0.150, 0.400, (0, 0.475, -0.080), (-0.02, 0, 0), 5, 0.16, 0.05, 2, 0.5)
block('occiput', 'head', 0.640, 0.170, 0.260, (0, 0.400, -0.340), (0.26, 0, 0), 6, 0.18, 0.05, 2, 0.4, dim=0.08)
block('snout', 'head', 0.300, 0.130, 0.350, (0, 0.455, 0.275), (0.12, 0, 0), 7, 0.20, 0.05, 2, 0.4)
for sd, t in ((-1, 'L'), (1, 'R')):
    # A brow, low over the snout: it scowls
    block(f'brow{t}', 'head', 0.330, 0.110, 0.300, (sd * 0.300, 0.408, 0.305), (0.14, sd * 0.16, sd * 0.30), 9 + sd, 0.20, 0.05, 2, 0.45)
    block(f'temple{t}', 'head', 0.150, 0.330, 0.330, (sd * 0.500, 0.170, -0.060), (0, 0, sd * 0.10), 13 + sd, 0.20, 0.06, 2, 0.4)
    block(f'cheek{t}', 'head', 0.130, 0.180, 0.300, (sd * 0.490, 0.075, 0.215), (0.10, sd * 0.30, sd * 0.05), 17 + sd, 0.24, 0.06, 2, 0.35, dim=0.05)
    block(f'gill{t}', 'head', 0.110, 0.400, 0.230, (sd * 0.475, -0.080, -0.300), (0.12, 0, sd * -0.10), 21 + sd, 0.20, 0.06, 1, 0.4, dim=0.10)
    # The eye, deep under it
    e = trs((sd * 0.372, 0.272, 0.338), (-0.10, sd * 0.42, sd * 0.34))
    add(f'socket{t}', 'head', moved(ellipsoid(0.160, 0.098, 0.055, 12, 6), e), flat('#0e0708'), outline=False)
    c = e @ Vector((-sd * 0.012, -0.010, 0.066))
    add(f'eye{t}', 'head', moved(ellipsoid(0.118, 0.062, 0.054, 14, 8), e @ Matrix.Translation((0, -0.006, 0.030))),
        lambda v, n, tag, ao, curv, c=c: ramp([(0, '#fffbd0'), (0.30, '#ffe04a'), (0.62, '#ff8a14'), (1, '#e8300a')], (Vector((v.x, v.y, v.z)) - c).length / 0.120), glow=True, outline=False)
    # The jaw's hinge: a disc with a slotted bolt
    pin = trs((sd * 0.515, -0.160, -0.120), (0, 0, -sd * math.pi / 2))
    add(f'hinge{t}', 'head', moved(lathe([(0.0, -0.05), (0.160, -0.05), (0.160, 0.040), (0.140, 0.060), (0.0, 0.060)], 14, 0), pin), iron(-0.32, 0.0, 0.7, 5 + sd), sharp=36, hull=0.8)
    add(f'pin{t}', 'head', moved(lathe([(0.078, 0.05), (0.078, 0.088), (0.062, 0.100), (0.0, 0.100)], 10, 0, cap=False), pin), steel(-0.24, -0.08), sharp=40, hull=0.8)
    add(f'slot{t}', 'head', moved(rbox(0.120, 0.010, 0.020, 0.002, 1), pin @ trs((0, 0.1005, 0), (0, 0.7, 0))), flat('#17131a'), outline=False)
    # A ram behind it
    add(f'ram{t}', 'head', moved(lathe([(0.0, -0.18), (0.028, -0.18), (0.028, -0.02), (0.046, -0.02), (0.046, 0.16), (0.0, 0.16)], 8, 0), trs((sd * 0.500, -0.215, -0.330), (0.5, 0, 0))), steel(-0.4, -0.05), sharp=40, hull=0.7)
    # Its upper teeth
    rows = [(0.455, -0.055, 0.300, 0.130), (0.490, -0.085, 0.185, 0.105), (0.500, -0.110, 0.080, 0.090)]
    add(f'tooth{t}', 'head', merge([thorn((sd * x, y + 0.02, z), (-sd * 0.10, -1, 0.10), (0, 0, -1), l, 0.046, 0.7, 5, (0.0, 0.5), 0.16) for x, y, z, l in rows]), fang(0, 1), sharp=30, hull=0.9)
    P[-1].hub = Vector((sd * 0.48, 0.0, 0.2))
    add(f'headbolt{t}', 'head', merge([bolt(0.034, 0.024, *sk.cast(o, d))[0] for o, d in (((sd * 2, 0.30, -0.27), (-sd, 0, 0)), ((sd * 2, 0.33, 0.12), (-sd, 0, 0)))]), steel(0.2, 0.4), sharp=30, outline=False)
# The crest: thorns from the snout back, the last the longest
rows = [((0, 0.505, 0.350), 0.130, 0.055, 0.0), ((0, 0.530, 0.120), 0.215, 0.085, 0.0), ((0, 0.520, -0.130), 0.300, 0.110, 0.0), ((0, 0.440, -0.370), 0.330, 0.115, 0.0),
        ((-0.330, 0.480, 0.180), 0.130, 0.055, -0.35), ((0.330, 0.480, 0.180), 0.130, 0.055, 0.35), ((-0.300, 0.450, -0.150), 0.190, 0.075, -0.45), ((0.300, 0.450, -0.150), 0.190, 0.075, 0.45)]
for i, (b, l, w, s) in enumerate(rows):
    add(f'crest{i}', 'head', thorn(b, (s, 1, -0.30), (0, 0, -1), l, w, 0.42), fang(0, 1), sharp=20, hull=1.0)
    CUT.append(f'crest{i}')
crack('crackA', 'head', lambda x, z: sk.cast((x, 2, z), (0, -1, 0)), [(0.32, 0.06), (0.38, -0.02), (0.35, -0.10), (0.41, -0.18)])
crack('crackB', 'head', lambda y, z: sk.cast((-2, y, z), (1, 0, 0)), [(0.36, 0.10), (0.31, 0.04), (0.34, -0.03)])

# ── The lower jaw: a trough with teeth along its rims, a chin, two hooks ────
JW = add('jawbone', 'jaw', loft([
    [(-w, t, z), (-w * 1.04, (t + b) / 2, z), (-w * 0.80, b, z), (0, b - 0.012, z), (w * 0.80, b, z), (w * 1.04, (t + b) / 2, z), (w, t, z), (w - 0.075, t, z), (w * 0.80 - 0.07, b + 0.075, z), (0, b + 0.066, z), (0.07 - w * 0.80, b + 0.075, z), (0.075 - w, t, z)]
    for z, w, t, b in ((-0.10, 0.440, 0.050, -0.140), (0.08, 0.450, -0.030, -0.245), (0.30, 0.440, -0.100, -0.320), (0.52, 0.400, -0.140, -0.350), (0.72, 0.330, -0.160, -0.345))]), iron(-0.34, 0.04, 1.0, 8, 0.05), sharp=32, hull=0.7)
block('chin', 'jaw', 0.560, 0.200, 0.200, (0, -0.255, 0.755), (-0.22, 0, 0), 30, 0.24, 0.06, 2, 0.3)
for sd, t in ((-1, 'L'), (1, 'R')):
    block(f'jowl{t}', 'jaw', 0.090, 0.180, 0.380, (sd * 0.440, -0.190, 0.200), (0.24, sd * 0.02, sd * 0.10), 32 + sd, 0.22, 0.05, 2, 0.35)
    rows = [(0.405, -0.030, 0.105, 0.120), (0.400, -0.080, 0.235, 0.150), (0.370, -0.125, 0.520, 0.175), (0.200, -0.165, 0.770, 0.130)]
    add(f'fang{t}', 'jaw', merge([thorn((sd * x, y - 0.02, z), (sd * 0.05, 1, 0.12), (0, 0, -1), l, 0.055, 0.7, 5, (0.0, 0.5), 0.14) for x, y, z, l in rows]), fang(0, 1), sharp=30, hull=0.9)
    P[-1].hub = Vector((sd * 0.38, -0.05, 0.4))
    # A hook: an arm on a pin at the jaw's flank, its claw out in front
    m = f'jaw{t}'
    add(f'knuckle{t}', m, moved(lathe([(0.0, -0.085), (0.080, -0.085), (0.080, 0.075), (0.060, 0.090), (0.0, 0.090)], 10, 0), trs((sd * 0.035, -0.245, 0.0))), iron(-0.33, -0.15, 0.6, 9 + sd), sharp=34, hull=0.8)
    rail = [((0.030, -0.245, 0.04), 0.062, 0.070), ((0.075, -0.262, 0.17), 0.055, 0.072), ((0.075, -0.265, 0.32), 0.052, 0.074), ((0.035, -0.240, 0.44), 0.050, 0.072)]
    add(f'arm{t}', m, loft([[(sd * x + u * w, y + v * h, z) for u, v in ((-1, -0.6), (-0.6, -1), (0.6, -1), (1, -0.6), (1, 0.6), (0.6, 1), (-0.6, 1), (-1, 0.6))] for (x, y, z), w, h in rail]), iron(-0.33, -0.17, 0.8, 12 + sd), sharp=34, hull=0.7)
    hook, tg = [], []
    for k in range(7):
        u = k / 6
        # up and in, round the front of the drill
        c = Vector((sd * (0.040 - 0.155 * u ** 1.6), -0.250 + 0.015 * u + 0.300 * u ** 2.4, 0.400 + 0.300 * math.sin(u * 1.75)))
        w = 0.082 * (1 - u) ** 0.75 * (1 if k else 0.85) + 0.002
        hook.append([c + Vector((math.cos(TAU * j / 6) * w * 0.8, math.sin(TAU * j / 6) * w * (0.35 + 0.65 * (1 - u)), math.sin(TAU * j / 6) * -w * u)) for j in range(6)])
        tg += [0.15 + 0.85 * u] * 6
    V, F = loft(hook)
    add(f'hook{t}', m, (V, F, tg + [0.15, 1.0]), fang(0, 1), sharp=34, hull=0.9)

# ── The body ────────────────────────────────────────────────────────────────
STRIPED = (0, 3, 5)


def segment(i):
    b, R = f'seg{i}', seg_r(i)
    s = R / 0.5
    n = (14 if LIGHT else 20) - (2 if i > 3 else 0) - (2 if i > 5 else 0)
    # The core it all sits on, white-hot where a gap shows it
    q = [(0.40, -0.40), (0.60, -0.36), (0.76, -0.30), (0.80, -0.24), (0.80, 0.06), (0.80, 0.26), (0.76, 0.33), (0.55, 0.40)]
    V, F = lathe([(r * R, z) for r, z in q], n, 0)
    add(f'core{i}', b, ([Vector((v.x, v.z * FLAT, v.y)) for v in V], F), molten(i * 2.3, lambda v: 0.16 + 5.0 * min(abs(v.z + 0.045), abs(v.z - 0.31), abs(v.z + 0.30)) ** 1.0), glow=True, outline=False)
    striped = i in STRIPED
    A = band(f'band{i}', b, R, -0.015, 0.270, iron(-R, R, 1.0, i * 3.1, 0.78 if striped else 0.0), n, 0.024 * s + 0.004)
    band(f'cuff{i}', b, R * 0.93, -0.255, -0.075, iron(-R, R, 1.2, i * 5.3 + 1, 0.30), n, 0.020 * s + 0.004, 0.012)
    top = R * 1.012
    if striped:
        k = 9
        bars = [stripe(top, -1.02 + 2.04 * (j + 0.5) / k, 0.125, 0.030, 0.225, 0.30, 0.006) for j in range(k)]
        add(f'stripes{i}', b, merge(bars), rust(coat('#ffd84a', '#f2a818', '#8a5410', -R * 0.2, R, edge='#fff0a8', edge_k=0.4, crease='#241004'), 0.8, i * 1.9), sharp=40, outline=False)
        P[-1].hub = Vector((0, 0, 0.12))
    bolts, small = [], []
    for sd in (-1, 1):
        a = sd * 1.62
        add(f'lug{i}{"LR"[sd > 0]}', b, lug(top, a - 0.40, a + 0.40, 0.012, 0.246, 0.032 * s + 0.004), hewnish(i * 2 + sd, R), sharp=30, hull=1.0)
        bolts.append(bolt(0.062 * s + 0.006, 0.030 * s, on(top, a, 0.128, 0.030 * s + 0.004), on(1, a, 0))[0])
        small += [(on(top, a + da, 0.128 + dz, 0.032 * s + 0.004), on(1, a + da, 0)) for da, dz in ((-0.29, 0.07), (0.29, -0.07), (-0.29, -0.07), (0.29, 0.07))][:2 if i > 4 else 4]
        # Its feet: a cleat either side of the belly
        add(f'cleat{i}{"LR"[sd > 0]}', b, moved(rbox(0.120 * s, 0.085 * s, 0.200, 0.014, 1), trs((sd * 0.56 * R, -0.80 * R * FLAT, 0.125), (0, 0, sd * 0.62))), dark(-R, -0.6 * R), sharp=30, hull=0.8)
    add(f'bolts{i}', b, merge(bolts), steel(-0.06, 0.06), sharp=30, hull=0.9)
    P[-1].hub = Vector((0, 0, 0.128))
    add(f'studs{i}', b, rivets(small, 0.016 * s + 0.003), steel(-0.12, 0.12), outline=False)
    # The fin on its back, a thorn behind it
    add(f'fin{i}', b, thorn((0, R * FLAT * 0.97, 0.110), (0, 1, -0.35), (0, 0, -1), 0.260 * s + 0.060, 0.125 * s + 0.010, 0.42), fang(0, 1), sharp=20, hull=1.0)
    add(f'barb{i}', b, thorn((0, R * 0.93 * FLAT * 0.97, -0.165), (0, 1, -0.45), (0, 0, -1), 0.130 * s + 0.040, 0.070 * s + 0.008, 0.45, cuts=(0.0, 0.5)), fang(0, 1), sharp=20, hull=1.0)
    CUT.extend((f'fin{i}', f'barb{i}'))
    if i in (1, 4, 6) and not LIGHT:
        bs = Skin(A)
        crack(f'crackS{i}', b, lambda a, z: bs.round_z(a, z), [(0.55, 0.255), (0.72, 0.18), (0.62, 0.11), (0.78, 0.03)])
        crack(f'crackT{i}', b, lambda a, z: bs.round_z(a, z), [(-0.42, 0.02), (-0.55, 0.09), (-0.46, 0.15), (-0.60, 0.21)])


def round_z(self, a, z):
    d = Vector((math.sin(a), math.cos(a), 0))
    return self.cast(d * 2 + Vector((0, 0, z)), -d)


Skin.round_z = round_z


def hewnish(k, R):
    return iron(-R * 0.55, R * 0.45, 0.8, k * 2.7, -0.0)


for i in range(SEGS):
    segment(i)

# Its tail: three hoops more, thorns round them, a spike
b, R = f'seg{SEGS - 1}', seg_r(SEGS - 1)
add('tailcore', b, moved(lathe([(R * 0.60, -0.30), (R * 0.62, -0.40), (R * 0.44, -0.62), (R * 0.20, -0.74), (0.0, -0.76)], 10, 0), FWD @ trs(s=(1, 1, FLAT))), molten(9.0, lambda v: 0.35), glow=True, outline=False)
for k, (r, z0, z1) in enumerate(((0.80, -0.430, -0.320), (0.62, -0.560, -0.465), (0.46, -0.680, -0.595))):
    band(f'tail{k}', b, R * r, z0, z1, iron(-R, R, 1.1, 40 + k * 3), 10, 0.016, -0.03, 0.8)
    sp = [thorn((math.sin(a) * R * r * 0.95, math.cos(a) * R * r * 0.95 * FLAT, (z0 + z1) / 2), (math.sin(a), math.cos(a), -0.55), (0, 0, -1), 0.150 - 0.022 * k, 0.040, 0.7, 4, (0.0, 0.5), 0.3) for a in (0.0, 1.45, -1.45)]
    add(f'tailthorn{k}', b, merge(sp), fang(0, 1), sharp=20, hull=1.0)
    P[-1].hub = Vector((0, 0, (z0 + z1) / 2))
add('sting', b, thorn((0, 0, -0.665), (0, 0.10, -1), (0, 1, 0), 0.430, 0.105, 0.85, 6, (0.0, 0.3, 0.65), 0.30), fang(0, 1), sharp=26, hull=1.0)

finish(P, BONES, 'BurrowWyrm', lambda b: 'drill' if b == 'drill' else 'head' if b == 'head' or b[:3] == 'jaw' else b)
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'

# ── What is ever seen of it ─────────────────────────────────────────────────
AT = {}
for name, parent, p in BONES:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(p)
PAR = {n: (q, p) for n, q, p in BONES}


def laid(at, pitch, turns, opened=0.0, push=0.0):
    """The head at `at`, its nose `pitch` down; the body behind it, bending by
    `turns` [(yaw, pitch) a joint]."""
    M = {'root': Matrix.Identity(4)}
    yxz = lambda y, x: Matrix.Rotation(y, 4, 'Y') @ Matrix.Rotation(x, 4, 'X')  # noqa: E731
    M['head'] = Matrix.Translation(at) @ yxz(0, pitch)
    M['drill'] = M['head'] @ Matrix.Translation((0, 0, 0.42 + push))
    M['jaw'] = M['head'] @ trs(PAR['jaw'][1], (opened * 0.62, 0, 0))
    for sd, t in ((-1, 'L'), (1, 'R')):
        M[f'jaw{t}'] = M['jaw'] @ trs(PAR[f'jaw{t}'][1], (0, sd * opened * 0.7, 0))
    c, y, x = Vector(at), 0.0, 0.0
    for i in range(SEGS):
        dy, dx = turns[i % len(turns)]
        y, x = y + dy, x + dx
        q = yxz(y, x)
        c = c - q.to_3x3() @ Vector((0, 0, NECK if i == 0 else GAP))
        M[f'seg{i}'] = Matrix.Translation(c) @ q
    return {n: M[n] @ AT[n].inverted() for n in M}


SEEN = [
    laid((0, 0.5, 0), 0, [(0, 0)], 0.15),
    laid((0, 6, 0), -0.3, [(0.45, 0.1), (0.35, -0.1), (0.4, 0)], 1.35, 0.32),
    laid((0, 6, 0), 0.4, [(-0.45, -0.3), (-0.35, -0.35), (-0.3, -0.3), (0.2, 0.3)], 0.6, 0.15)
]
UNDER, LOW = -55.0, 0.02
