"""
The Lodestone Golem, sculpted (roadmap #3d-lodestone-golem) after the promotion
picture: a golem of hewn sandstone blocks under a crown of dark lodestone ore, an
orange slit of a visor, a red and a blue polar strap bolted round its flanks, an
iron belt, two horseshoe magnets for hands. Its core (its weak spot) sits in an
iron socket on its back; six pieces of scrap wait on bones of their own.

The drawn one's skeleton, and a head, shoulder blocks and ankles of its own
(src/game/models/figureBones.ts). Metres at scale 1; the game draws it 1.4 times that.

Run like the Masters' scripts; builds the scene "LodestoneGolem". With LIGHT = True
the blocks and the ore come plain: what the light version is packed from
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
from master_parts import coat, merge, moved, tube, tube_on, Skin  # noqa: E402
from android_parts import flat  # noqa: E402
from hewn_parts import gem, rivets, shards  # noqa: E402

# src/game/models/figureBones.ts
BONES = [
    ('root', None, (0, 0, 0)), ('body', 'root', (0, 1.15, 0)), ('visor', 'body', (0, 0.14, 0.5)),
    ('shoulderL', 'body', (-0.76, 0.24, 0)), ('elbowL', 'shoulderL', (0, -0.42, 0)), ('handL', 'elbowL', (0, -0.4, 0)), ('hipL', 'body', (-0.3, -0.45, 0.02)), ('kneeL', 'hipL', (0, -0.32, 0)),
    ('shoulderR', 'body', (0.76, 0.24, 0)), ('elbowR', 'shoulderR', (0, -0.42, 0)), ('handR', 'elbowR', (0, -0.4, 0)), ('hipR', 'body', (0.3, -0.45, 0.02)), ('kneeR', 'hipR', (0, -0.32, 0)),
    *((f'scrap{k}', 'root', (math.sin(k / 6 * TAU) * 1.35, 1.8, math.cos(k / 6 * TAU) * 1.35)) for k in range(6)),
    ('head', 'body', (0, 0.34, 0.02)), ('padL', 'body', (-0.76, 0.24, 0)), ('padR', 'body', (0.76, 0.24, 0)), ('ankleL', 'kneeL', (0, -0.24, 0)), ('ankleR', 'kneeR', (0, -0.24, 0))
]
SOLE = -0.14     # under the ankle

LIGHT = hewn_parts.LIGHT = bool(globals().get('LIGHT'))
ORDER = [b[0] for b in BONES]
LOOSE = tuple(f'scrap{k}' for k in range(6))
THICK = 0.016
FINE = 'eye|core|magnet|tips'
EXTRA = {'height': [3.01], 'scale': [1.4]}
P, CUT = [], []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.003)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


# ── Paint ───────────────────────────────────────────────────────────────────

def dust(base, k=1.0, seed=0.0, size=4.0, to='#6e5a46'):
    """Stains and weather over a paint."""
    D = rgb(to)

    def f(v, n, tag, ao, curv):
        q = noise.noise(Vector((v.x * size + seed, v.y * size - seed, v.z * size + seed * 2))) + 0.5 * noise.noise(Vector((v.x + seed, v.y, v.z)) * size * 3.3)
        return mix(base(v, n, tag, ao, curv), D, max(0, min(1, (q - 0.10) * 2.4)) * 0.42 * k)
    return f


def sand(seed=0.0, dim=0.0):
    """Hewn sandstone (`gem`'s tags): every face a tone, its worn ridges pale."""
    D, L, W, C = rgb('#94795a'), rgb('#ffe9c2'), rgb('#fff6e0'), rgb('#22170e')

    def base(v, n, tag, ao, curv):
        h = int(tag + 0.004)
        t = tag - h
        c = W if t > 0.95 else mix(D, L, t)
        c = mix(c, D, max(0, 0.45 - h / 99) * 0.45 + dim)
        return mix(c, C, (1 - ao) ** 0.85 * 0.85)
    return dust(base, 1.0, seed)


def ore(seed=0.0):
    """Lodestone: near black at the root, violet steel facets, an ember here and there."""
    A, D, L, W, E = (rgb(c) for c in ('#17131f', '#332d42', '#8f88a8', '#e2dcf2', '#d0572a'))
    # (a plain spike has no pale ridges to stand out by)
    if LIGHT:
        A, D, L = rgb('#2c2639'), rgb('#4d4660'), rgb('#c2bbd8')

    def f(v, n, tag, ao, curv):
        h = int(tag + 0.004)
        t = tag - h
        h /= 99
        if t > 0.95:
            return mix(mix(L, W, 0.3 + 0.7 * h), A, max(0, 0.35 - h) * 1.4)
        c = mix(D, L, t ** 1.2)
        # The forge it stands in, thrown back by some facets
        if math.sin(t * 91 + seed) > 0.55:
            c = mix(c, E, 0.42 * max(0, 0.8 - h))
        return mix(mix(c, A, max(0, 0.5 - h) * 0.9), A, (1 - ao) * 0.7)
    return f


def iron(y0, y1, k=1.0, seed=0.0):
    return dust(coat('#a3a6b2', '#666a78', '#343642', y0, y1, edge='#dfe3ee', edge_k=0.7, crease='#0d0c14'), 0.8 * k, seed, 7.0, '#5a4030')


def dark(y0, y1):
    return coat('#5d5a62', '#3b3840', '#1d1b22', y0, y1, edge='#918e99', edge_k=0.5, crease='#07060a')


def steel(y0, y1):
    return coat('#ffffff', '#cfd4de', '#7f8596', y0, y1, edge='#ffffff', edge_k=0.8, crease='#22222e')


def polar(sd, y0, y1, seed=0.0):
    """North red on its left (x < 0), south blue on its right."""
    c = ('#ff6a55', '#d92a26', '#861019', '#ffb3a2', '#2a060c') if sd < 0 else ('#6fb0ff', '#2e6be0', '#163a8c', '#bcdcff', '#060f2e')
    return dust(coat(c[0], c[1], c[2], y0, y1, edge=c[3], edge_k=0.7, crease=c[4]), 0.75, seed, 8.0, '#3a2430')


GLOW = {-1: '#ff6a78', 1: '#6aa8ff'}
CORE = [(0, '#ffffff'), (0.42, '#e4f3ff'), (0.75, '#a4d2ff'), (1, '#4f8fe8')]


def lamp(c, r, stops=CORE):
    c = Vector(c)
    return lambda v, n, tag, ao, curv: ramp(stops, (v - c).length / r)


# ── Shapes ──────────────────────────────────────────────────────────────────

def block(name, bone, w, h, d, p, r=(0, 0, 0), seed=0, cut=0.16, tilt=0.045, edges=2, keep=0.45, rim=0.010, floor=None, hull=0.5, dim=0.0):
    """A hewn block of its stone."""
    CUT.append(name)
    return add(name, bone, gem(w, h, d, seed, cut, tilt, trs(p, r), edges, rim, floor, keep), sand(seed * 1.7, dim), sharp=12, hull=1.0 if LIGHT else hull)


def crowd(name, bone, rows, seed, k=1.0, hull=0.45):
    """A cluster of ore."""
    CUT.append(name)
    return add(name, bone, shards([(b, u, l * 1.10 * k, w * 1.34 * k) for b, u, l, w in rows], seed, 5), ore(seed), sharp=12, hull=1.0 if LIGHT else hull)


def crack(name, bone, skin, pts, w=0.0065):
    """A dark crack along `pts`, each a place (x, y) on the skin seen from in front (or as `skin` looks)."""
    out = []
    for i in range(len(pts) - 1):
        a, b = Vector(pts[i]), Vector(pts[i + 1])
        k = max(1, round((b - a).length / 0.09))
        out += [skin(*a.lerp(b, j / k)) for j in range(k)]
    add(name, bone, tube_on(out + [skin(*pts[-1])], w=w, proud=0.0036), flat('#2b1d12'), outline=False)


def hexa(r, turn=0.0):
    return [(math.cos(TAU * i / 6 + turn) * r, math.sin(TAU * i / 6 + turn) * r) for i in range(6)]


def prism(poly, z0, z1, bev=0.006):
    """A slab over a polygon in x/z, its rims broken."""
    def at(k, y):
        return [Vector((x * k, y, z * k)) for x, z in poly]
    r = max(math.hypot(*q) for q in poly)
    b = 1 - bev / r
    return loft([at(b, z0), at(1, z0 + bev), at(1, z1 - bev), at(b, z1)])


def nut(name, bone, p, n, r, h=0.040, hole=True, paint=None):
    """A hex nut (or a bolt's head) turned to `n`."""
    q = Matrix.Translation(Vector(p)) @ Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
    add(name, bone, moved(prism(hexa(r, 0.3), -0.03, h), q), paint or iron(p[1] - r, p[1] + r, 0.6, p[0] * 9), sharp=30, hull=0.9)
    if hole:
        add(f'{name}in', bone, moved(lathe([(0.0, h - 0.004), (r * 0.52, h - 0.004), (r * 0.52, h + 0.004), (r * 0.40, h + 0.005), (0.0, h + 0.002)], 8, 0), q), dark(p[1] - r, p[1] + r), outline=False)


def strap(rail, w, h, up):
    """A flat bar along `rail`, `w` across (x) and `h` thick, lying on what `up` points out of."""
    R = []
    b = min(0.010, h * 0.35)
    for p, n in zip(rail, up):
        p, n = Vector(p), Vector(n).normalized()
        R.append([p + Vector((x, 0, 0)) + n * y for x, y in ((-w / 2, 0), (-w / 2, h - b), (-w / 2 + b, h), (w / 2 - b, h), (w / 2, h - b), (w / 2, 0))])
    return loft(R)


def shoe(R, w, d, arm, y0=0.0, n=10, a0=0.0, a1=math.pi):
    """A horseshoe in x/y, its poles down: a boxed bar `w` × `d` round radius R, `arm` more at each end."""
    path = [(math.cos(a0) * R, -arm, 0.0)] if arm else []
    path += [(math.cos(a) * R, math.sin(a) * R, a) for a in (a0 + (a1 - a0) * i / n for i in range(n + 1))]
    path += [(math.cos(a1) * R, -arm, math.pi)] if arm else []
    b = 0.022
    rows = []
    for x, y, a in path:
        o = Vector((math.cos(a), math.sin(a), 0))
        c = Vector((x, y + y0, 0))
        rows.append([c + o * u + Vector((0, 0, v)) for u, v in ((w / 2, d / 2 - b), (w / 2 - b, d / 2), (b - w / 2, d / 2), (-w / 2, d / 2 - b), (-w / 2, b - d / 2), (b - w / 2, -d / 2), (w / 2 - b, -d / 2), (w / 2, b - d / 2))])
    return loft(rows)


# ── The trunk: two courses of blocks, an iron belt between them ─────────────
add('trunk', 'body', rbox(0.80, 0.76, 0.68, 0.05, 1), flat('#1c140e'), outline=False).xf(trs((0, -0.02, 0)))
UP = []
for i, (sx, sz, w) in enumerate(((-1, 1, 0.475), (1, 1, 0.500), (-1, -1, 0.490), (1, -1, 0.480))):
    UP.append(block(f'chest{i}', 'body', w, 0.300, 0.460, (sx * 0.245 + (0.012 if sz > 0 else -0.008), 0.190, sz * 0.245), (sz * -0.07, sx * sz * 0.10, 0), 3 + i, 0.15))
LO = []
for i, (x, w) in enumerate(((-0.300, 0.300), (0.002, 0.300), (0.305, 0.295))):
    LO.append(block(f'belly{i}', 'body', w, 0.285, 0.420, (x, -0.270, 0.235 - 0.035 * abs(i - 1)), (0.10, (i - 1) * 0.16, 0), 11 + i, 0.15))
for i, sx in enumerate((-1, 1)):
    block(f'loin{i}', 'body', 0.440, 0.290, 0.420, (sx * 0.215, -0.270, -0.225), (-0.10, -sx * 0.12, 0), 16 + i, 0.15)
BE = add('belt', 'body', loft([ring(y, 0.478 + g, 0.462 + g, 0, 3.4, 26) for y, g in ((-0.118, -0.05), (-0.116, 0.020), (-0.106, 0.030), (0.008, 0.034), (0.018, 0.024), (0.020, -0.05))]), iron(-0.13, 0.03, 1.0, 4), sharp=36, hull=0.7)
BS = Skin(BE)
add('beltriv', 'body', rivets([BS.round(a, -0.050) for a in (TAU * (i + 0.5) / 14 for i in range(14)) if abs(math.sin(a)) < 0.70 and (math.cos(a) > 0 or abs(math.sin(a)) > 0.45)], 0.022), steel(-0.08, -0.02), outline=False)
# A red lamp in the belt's middle
p, n = BS.front(0, -0.05)
add('lamp', 'body', rbox(0.070, 0.016, 0.014, 0.004, 1), flat('#ff4a4a'), glow=True, outline=False).xf(Matrix.Translation(p + Vector((0, 0, 0.004))))
cs = Skin(UP[1])
crack('crackA', 'body', cs.front, [(0.40, 0.300), (0.330, 0.230), (0.350, 0.170), (0.270, 0.110), (0.255, 0.070)])
crack('crackB', 'body', cs.front, [(0.350, 0.170), (0.395, 0.120)], 0.005)
cs = Skin(UP[0])
crack('crackC', 'body', cs.front, [(-0.120, 0.320), (-0.170, 0.250), (-0.140, 0.190), (-0.220, 0.130)])
cs = Skin(LO[1])
crack('crackD', 'body', cs.front, [(0.080, -0.170), (0.030, -0.230), (0.060, -0.290), (0.000, -0.350)])
cs = Skin(UP[3])
crack('crackE', 'body', cs.back, [(0.400, 0.300), (0.330, 0.220), (0.360, 0.150), (0.300, 0.090)])

# The polar straps: round each flank, from the belly over the shoulder and down the back
for sd, t in ((-1, 'L'), (1, 'R')):
    rail = [((-0.420, 0.470), (0, 1)), ((-0.150, 0.500), (0, 1)), ((0.200, 0.494), (0, 1)), ((0.335, 0.470), (0.35, 1)), ((0.420, 0.370), (1, 0.7)), ((0.442, 0.200), (1, 0.05)),
            ((0.442, -0.200), (1, -0.05)), ((0.420, -0.370), (1, -0.7)), ((0.335, -0.470), (0.35, -1)), ((0.200, -0.494), (0, -1)), ((-0.150, -0.500), (0, -1)), ((-0.420, -0.470), (0, -1))]
    x = sd * 0.462
    add(f'strap{t}', 'body', strap([(x, y, z) for (y, z), _ in rail], 0.118, 0.042, [(0, a, b) for _, (a, b) in rail]), polar(sd, -0.42, 0.48, sd * 3), sharp=30, hull=1.0 if LIGHT else 0.9)
    CUT.append(f'strap{t}')
    ST = Skin(P[-1])
    spots = [ST.front(x, y) for y in (-0.370, -0.215, -0.050, 0.115, 0.275)] + [ST.back(x, y) for y in (-0.370, -0.215, -0.050, 0.115, 0.275)] + [ST.cast((x, 2, z), (0, -1, 0)) for z in (0.17, -0.17)]
    add(f'strapriv{t}', 'body', rivets(spots, 0.024), steel(-0.4, 0.5), outline=False)
    # The field in it: a live line along its outer edge
    edge = [(x + sd * 0.060, y + 0.017 * a, z + 0.017 * b) for (y, z), (a, b) in rail]
    add(f'striplamp{t}', 'body', strap(edge, 0.013, 0.013, [(0, a, b) for _, (a, b) in rail]), flat(GLOW[sd]), glow=True, outline=False)

# Its core in a socket on its back: the weak spot
BK = Matrix.Translation((0, 0.060, -0.462)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')
add('socket', 'body', lathe([(0.0, -0.08), (0.256, -0.08), (0.262, 0.030), (0.236, 0.070), (0.200, 0.070), (0.182, 0.034), (0.0, 0.030)], 18, 0), iron(-0.22, 0.34, 0.8, 7), sharp=36, hull=0.8).xf(BK)
add('core', 'body', lathe([(0.0, 0.0), (0.184, 0.030), (0.170, 0.080), (0.122, 0.118), (0.060, 0.136), (0.0, 0.140)], 16, 0), lamp(BK @ Vector((0, 0.14, 0)), 0.205), glow=True, outline=False).xf(BK)
for k in range(4):
    a = math.pi / 4 + k * TAU / 4
    add(f'claw{k}', 'body', tube([BK @ Vector((math.cos(a) * r, y, math.sin(a) * r)) for r, y in ((0.236, 0.045), (0.212, 0.112), (0.150, 0.142), (0.095, 0.148))], 0.022, 5), dark(-0.2, 0.34), hull=0.8)
add('socketriv', 'body', rivets([(BK @ Vector((math.cos(a) * 0.222, 0.070, math.sin(a) * 0.222)), (0, 0, -1)) for a in (TAU * k / 4 for k in range(4))], 0.017), steel(-0.2, 0.35), outline=False)

# Smaller stones wedged between the courses
for i, (x, y, z, w, h, d, ry) in enumerate(((-0.395, 0.020, 0.400, 0.150, 0.110, 0.150, 0.5), (0.385, -0.145, 0.395, 0.140, 0.100, 0.150, -0.4), (0.400, 0.345, 0.250, 0.170, 0.100, 0.240, 0.2), (-0.395, 0.340, -0.240, 0.180, 0.100, 0.230, -0.2), (0.330, -0.420, -0.330, 0.200, 0.110, 0.180, 0.3), (-0.320, -0.425, 0.320, 0.190, 0.100, 0.180, 0.25))):
    block(f'wedge{i}', 'body', w, h, d, (x, y, z), (0.06, ry, 0.05), 150 + i, 0.20, 0.08, 1, 0.4)

# The pelvis
block('cod', 'body', 0.330, 0.240, 0.460, (0, -0.520, 0.020), (0, 0, 0), 21, 0.20, 0.06, 2, 0.2)
for i, sx in enumerate((-1, 1)):
    block(f'haunch{i}', 'body', 0.220, 0.170, 0.420, (sx * 0.262, -0.462, 0.010), (0, 0, sx * 0.22), 23 + i, 0.18, 0.06, 1, dim=0.10)

# ── The head: a brow over a slit over a jaw, ore growing out of it ──────────
add('gloom', 'head', rbox(0.600, 0.240, 0.500, 0.02, 1), flat('#0d0a0c'), outline=False).xf(trs((0, 0.235, 0.010)))
block('nape', 'head', 0.560, 0.270, 0.150, (0, 0.225, -0.225), (-0.04, 0, 0), 47, 0.16, 0.05, 2, 0.4)
block('jaw', 'head', 0.640, 0.190, 0.590, (0, 0.065, 0.005), (0.04, 0, 0), 31, 0.13, 0.05, 2, 0.5)
block('chin', 'head', 0.400, 0.150, 0.160, (0.010, 0.075, 0.262), (0.10, 0, 0.02), 33, 0.20, 0.06, 1, 0.3)
for sd, t in ((-1, 'L'), (1, 'R')):
    block(f'cheek{t}', 'head', 0.140, 0.290, 0.480, (sd * 0.300, 0.215, 0.005), (0, 0, sd * 0.05), 35 + sd, 0.16, 0.05, 1, 0.5)
    # The brow in two halves, low in the middle: it scowls
    block(f'brow{t}', 'head', 0.400, 0.120, 0.240, (sd * 0.184, 0.372, 0.236), (0.06, 0, sd * 0.13), 38 + sd, 0.16, 0.04, 1, 0.55)
    nut(f'ear{t}', 'head', (sd * 0.358, 0.235, 0.030), (sd, 0, 0), 0.090, 0.036)
CAP = block('cap', 'head', 0.740, 0.160, 0.640, (0, 0.455, -0.015), (-0.03, 0, 0), 41, 0.14, 0.035, 2, 0.55)
hs = Skin(CAP)
crack('crackF', 'head', hs.front, [(0.230, 0.515), (0.190, 0.480), (0.215, 0.455), (0.170, 0.415)])
for sd, t in ((-1, 'L'), (1, 'R')):
    o = [(0.0, 0.188), (0.115, 0.204), (0.226, 0.236), (0.222, 0.296), (0.110, 0.272), (0.0, 0.256)]
    V, F = plate(curve([(sd * x, y) for x, y in o], 0.05), lambda x, y: 0.276, h=0.014, depth=0.012, bevel=0.004, grid=0)
    add(f'eye{t}', 'head', (V, F), lambda v, n, tag, ao, curv: ramp([(0, '#fff2b0'), (0.45, '#ffc23a'), (1, '#ff7a1a')], abs(v.y - 0.222 - 0.19 * abs(v.x)) / 0.040), glow=True, outline=False)
rows = [((0.010, 0.500, 0.010), (0.03, 1, 0.04), 0.330, 0.098), ((-0.115, 0.500, 0.080), (-0.28, 1, 0.16), 0.215, 0.070), ((0.140, 0.500, 0.070), (0.26, 1, 0.12), 0.245, 0.072), ((-0.020, 0.500, 0.165), (-0.05, 1, 0.42), 0.150, 0.056),
        ((-0.240, 0.495, 0.030), (-0.62, 1, 0.05), 0.170, 0.054), ((0.255, 0.495, 0.000), (0.58, 1, 0.02), 0.180, 0.056), ((0.075, 0.495, 0.190), (0.22, 1, 0.55), 0.115, 0.044), ((-0.110, 0.500, -0.120), (-0.24, 1, -0.32), 0.220, 0.070),
        ((0.120, 0.500, -0.130), (0.24, 1, -0.36), 0.195, 0.066), ((0.0, 0.495, -0.215), (0.0, 1, -0.75), 0.150, 0.056), ((-0.200, 0.495, 0.160), (-0.45, 1, 0.45), 0.105, 0.042), ((0.215, 0.495, 0.150), (0.45, 1, 0.42), 0.110, 0.044)]
crowd('crown', 'head', rows, 50, 1.12)


# ── The arms ────────────────────────────────────────────────────────────────

def arm(sd, t):
    sh, el, hd, pd = f'shoulder{t}', f'elbow{t}', f'hand{t}', f'pad{t}'
    s0 = 60 if sd < 0 else 80
    # The shoulder: two slabs, one over the other, and ore grown on them
    m = (sd * 0.080, 0.150, 0.0)
    block(f'slab{t}', pd, 0.430, 0.220, 0.540, m, (0, 0, -sd * 0.26), s0, 0.18, 0.05, 2, 0.4)
    block(f'under{t}', pd, 0.240, 0.250, 0.480, (sd * 0.215, 0.010, 0.0), (0, 0, -sd * 0.30), s0 + 1, 0.18, 0.05, 2, 0.4, dim=0.06)
    nut(f'padnut{t}', pd, (sd * 0.020, 0.115, 0.268), (0, 0, 1), 0.040, 0.024, False)
    nut(f'padnutb{t}', pd, (sd * 0.020, 0.115, -0.268), (0, 0, -1), 0.040, 0.024, False)
    rows = [((sd * 0.075, 0.235, -0.010), (sd * 0.20, 1, 0.04), 0.300, 0.092), ((sd * -0.030, 0.255, 0.120), (sd * -0.10, 1, 0.42), 0.190, 0.064), ((sd * 0.180, 0.205, 0.120), (sd * 0.62, 1, 0.40), 0.195, 0.064), ((sd * -0.020, 0.250, -0.140), (sd * -0.06, 1, -0.45), 0.190, 0.064),
            ((sd * 0.190, 0.200, -0.110), (sd * 0.66, 1, -0.35), 0.210, 0.066), ((sd * 0.265, 0.150, 0.010), (sd * 1.1, 1, 0.05), 0.165, 0.056), ((sd * 0.090, 0.215, 0.215), (sd * 0.25, 0.8, 1), 0.120, 0.046), ((sd * 0.100, 0.215, -0.215), (sd * 0.25, 0.8, -1), 0.120, 0.046)]
    crowd(f'padore{t}', pd, rows, s0 + 5, 1.10)
    # The upper arm, a ball in the socket
    add(f'ball{t}', sh, ellipsoid(0.170, 0.170, 0.170, 12, 8), dark(-0.17, 0.17), hull=0.6)
    block(f'upper{t}', sh, 0.260, 0.270, 0.270, (0, -0.225, 0), (0, sd * 0.10, 0), s0 + 2, 0.18, 0.05, 2, 0.4)
    # The elbow: a steel axle with a nut on either end
    add(f'axle{t}', el, lathe([(0.0, -0.135), (0.108, -0.135), (0.108, 0.135), (0.0, 0.135)], 12, 0.012), dark(-0.11, 0.11), sharp=40, hull=0.7).xf(trs((0, 0, 0), (0, 0, math.pi / 2)))
    nut(f'elnut{t}', el, (sd * 0.135, 0, 0), (sd, 0, 0), 0.078, 0.034)
    # The forearm: a boxy cuff of two courses
    FA = block(f'fore{t}', el, 0.345, 0.225, 0.350, (0, -0.160, 0), (0, -sd * 0.08, 0), s0 + 3, 0.16, 0.05, 2, 0.4)
    block(f'cuff{t}', el, 0.395, 0.130, 0.400, (0, -0.322, 0), (0, sd * 0.10, 0), s0 + 4, 0.16, 0.05, 1, 0.4)
    nut(f'forenut{t}', el, (sd * 0.165, -0.160, -0.030), (sd, 0, 0), 0.066, 0.036)
    fs = Skin(FA)
    crack(f'crackG{t}', el, fs.front, [(sd * 0.09, -0.070), (sd * 0.03, -0.120), (sd * 0.07, -0.180), (sd * 0.01, -0.235)])
    crack(f'crackH{t}', el, fs.back, [(-sd * 0.10, -0.080), (-sd * 0.04, -0.150), (-sd * 0.09, -0.220)])
    # The hand: a horseshoe held in an iron clamp, its poles silver
    add(f'wrist{t}', hd, lathe([(0.0, 0.040), (0.150, 0.040), (0.150, -0.030), (0.128, -0.052), (0.0, -0.052)], 12, 0), dark(-0.06, 0.05), sharp=36, hull=0.7)
    red = polar(sd, -0.46, -0.02, s0)
    add(f'magnet{t}', hd, shoe(0.196, 0.150, 0.184, 0.085, -0.270, 12), red, sharp=34, hull=0.8)
    tips, glows, ends = [], [], []
    for s2 in (-1, 1):
        x = s2 * 0.196
        tips.append(moved(rbox(0.158, 0.150, 0.192, 0.016, 1), trs((x, -0.440, 0))))
        glows.append(moved(rbox(0.164, 0.014, 0.198, 0.005, 1), trs((x, -0.358, 0))))
        ends.append(moved(rbox(0.090, 0.012, 0.118, 0.004, 1), trs((x, -0.5165, 0))))
    add(f'tips{t}', hd, merge(tips), steel(-0.52, -0.36), sharp=34, hull=1.0)
    P[-1].hub = Vector((0, 9, 0))
    for nm, g in (('seam', glows), ('pole', ends)):
        add(f'{nm}{t}', hd, merge(g), flat(GLOW[sd]), glow=True, outline=False).hub = Vector((0, 9, 0))
    add(f'clamp{t}', hd, rbox(0.150, 0.150, 0.232, 0.014, 1), iron(-0.16, 0.0, 0.7, s0), sharp=34, hull=0.8).xf(trs((0, -0.080, 0)))
    for s2, k in ((1, 'a'), (-1, 'b')):
        nut(f'clampnut{k}{t}', hd, (0, -0.086, s2 * 0.114), (0, 0, s2), 0.042, 0.022, False, steel(-0.13, -0.04))


# ── The legs ────────────────────────────────────────────────────────────────

def leg(sd, t):
    hp, kn, an = f'hip{t}', f'knee{t}', f'ankle{t}'
    s0 = 100 if sd < 0 else 120
    add(f'hipball{t}', hp, ellipsoid(0.140, 0.140, 0.140, 10, 7), dark(-0.14, 0.14), hull=0.5)
    TH = block(f'thigh{t}', hp, 0.280, 0.270, 0.310, (sd * 0.010, -0.150, 0.005), (0, sd * 0.10, 0), s0, 0.18, 0.05, 2, 0.4)
    ts = Skin(TH)
    crack(f'crackI{t}', hp, ts.front, [(sd * 0.08, -0.060), (sd * 0.02, -0.120), (sd * 0.06, -0.180), (0.0, -0.240)])
    add(f'pin{t}', kn, lathe([(0.0, -0.140), (0.104, -0.140), (0.104, 0.140), (0.0, 0.140)], 12, 0.012), dark(-0.1, 0.1), sharp=40, hull=0.7).xf(trs((0, 0, 0), (0, 0, math.pi / 2)))
    nut(f'knut{t}', kn, (sd * 0.138, 0, 0), (sd, 0, 0), 0.078, 0.034)
    block(f'kneecap{t}', kn, 0.250, 0.190, 0.130, (0, 0.012, 0.140), (-0.12, 0, 0), s0 + 1, 0.22, 0.06, 1, 0.3)
    block(f'shin{t}', kn, 0.310, 0.215, 0.330, (0, -0.145, 0.0), (0, -sd * 0.08, 0), s0 + 2, 0.15, 0.05, 2, 0.45)
    # The foot: a slab under a toe cap
    block(f'foot{t}', an, 0.390, 0.230, 0.480, (sd * 0.010, -0.050, 0.030), (0, sd * 0.05, 0), s0 + 3, 0.15, 0.05, 1, 0.5, floor=SOLE)
    block(f'toe{t}', an, 0.420, 0.170, 0.250, (sd * 0.012, -0.080, 0.240), (0.16, -sd * 0.05, 0), s0 + 4, 0.18, 0.05, 1, 0.4, floor=SOLE + 0.003)
    nut(f'footnut{t}', an, (sd * 0.196, -0.030, 0.0), (sd, 0, 0), 0.052, 0.030, False)


for sd, t in ((-1, 'L'), (1, 'R')):
    arm(sd, t)
    leg(sd, t)

# ── The scrap that circles it ───────────────────────────────────────────────


def cog(r, teeth=8, h=0.035):
    """A gear wheel, open in the middle, lying in x/z."""
    out = []
    for i in range(teeth):
        a = TAU * i / teeth
        for da, k in ((-0.30, 0.76), (-0.17, 1.0), (0.17, 1.0), (0.30, 0.76)):
            b = a + da * TAU / teeth * 0.95
            out.append((math.cos(b) * r * k, math.sin(b) * r * k))
    n = len(out)
    hole = [(math.cos(math.atan2(z, x)) * r * 0.36, math.sin(math.atan2(z, x)) * r * 0.36) for x, z in out]
    V = [Vector((x, y, z)) for q, y in ((hole, -h), (out, -h), (out, h), (hole, h)) for x, z in q]
    F = [(a * n + j, a * n + (j + 1) % n, b * n + (j + 1) % n, b * n + j) for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)) for j in range(n)]
    return V, F


def loose(k, name, geo, paint, **o):
    return add(f'{name}{k}', f'scrap{k}', geo, paint, **o)


block('rock', 'scrap0', 0.280, 0.250, 0.260, (0, 0, 0), (0.3, 0.5, 0.2), 141, 0.24, 0.14, 3, 0.2)
rust = dust(coat('#d58a4e', '#9a5a32', '#5a2f1a', -0.18, 0.18, edge='#f0b882', edge_k=0.7, crease='#1c0c06'), 1.0, 3.0, 9.0, '#4a4650')
loose(1, 'cog', cog(0.190), rust, sharp=30, hull=0.8)
P[-1].hub = Vector((0, 0, 0))
loose(1, 'boss', lathe([(0.078, -0.046), (0.106, -0.046), (0.106, 0.046), (0.078, 0.046)], 10, 0, cap=False), iron(-0.05, 0.05), sharp=30, hull=0.8)
loose(2, 'nut', prism(hexa(0.150), -0.052, 0.052, 0.012), steel(-0.12, 0.12), sharp=30, hull=0.9)
loose(2, 'nutin', lathe([(0.0, -0.054), (0.078, -0.054), (0.078, 0.054), (0.0, 0.054)], 10, 0), dark(-0.05, 0.05), outline=False)
q = trs((0, 0, 0), (0, 0, math.pi / 2), (0.88, 0.88, 0.88))
loose(3, 'bolthead', moved(prism(hexa(0.098), 0.120, 0.200, 0.010), q), steel(-0.1, 0.1), sharp=30, hull=0.9)
prof = [(0.0, -0.215), (0.040, -0.215)]
for i in range(5):
    y = -0.195 + i * 0.042
    prof += [(0.056, y), (0.046, y + 0.022)]
loose(3, 'shank', moved(lathe(prof + [(0.050, 0.010), (0.050, 0.125), (0.0, 0.125)], 8, 0), q), iron(-0.06, 0.06), sharp=30, hull=0.7)
V, F = plate(curve([(-0.200, -0.110), (-0.060, -0.140), (0.190, -0.115), (0.170, 0.010), (0.205, 0.120), (0.030, 0.105), (-0.170, 0.130), (-0.140, 0.020)], 0.2), lambda x, y: 0.9 * x * x - 0.02, h=0.020, depth=0.020, bevel=0.007, grid=0.11, back=True)
loose(4, 'plate', (V, F), rust, sharp=30, hull=0.8)
loose(4, 'plateriv', rivets([((x, y, 0.9 * x * x), (0, 0, 1)) for x, y in ((-0.125, -0.080), (0.140, -0.075), (0.145, 0.080), (-0.115, 0.085))], 0.018), steel(-0.1, 0.1), outline=False)
loose(5, 'pipe', moved(lathe([(0.062, -0.180), (0.082, -0.180), (0.082, 0.120), (0.112, 0.120), (0.112, 0.170), (0.062, 0.170)], 12, 0, cap=False), q), iron(-0.1, 0.1, 1.0, 5), sharp=34, hull=0.7)
loose(5, 'pipein', moved(lathe([(0.0, -0.172), (0.066, -0.172), (0.066, 0.162), (0.0, 0.162)], 12, 0), q), flat('#14121a'), outline=False)

finish(P, BONES, 'LodestoneGolem', lambda b: b if b == 'head' or b[:5] == 'scrap' else 'torso' if b in ('body', 'visor') or b[:3] == 'pad' else ('leg' if b[:-1] in ('hip', 'knee', 'ankle') else 'arm') + b[-1])
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'

# ── What is ever seen of it ─────────────────────────────────────────────────
AT = {}
for name, parent, p in BONES:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(p)
# The scrap hides nothing: far off as it is looked at
ASIDE = {f'scrap{k}': (9 + 2 * k, 1.8, 0) for k in range(6)}


def posed(**r):
    M = {}
    for name, parent, p in BONES:
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ trs(ASIDE.get(name, p), r.get(name, (0, 0, 0)))
    return {n: M[n] @ AT[n].inverted() for n in M}


SEEN = [
    posed(shoulderL=(-0.2, 0, -0.28), shoulderR=(-0.2, 0, 0.28), elbowL=(-0.8, 0, 0), elbowR=(-0.8, 0, 0)),
    posed(body=(-0.16, 0, 0), head=(-0.2, 0.3, 0), shoulderL=(-1.5, 0, -0.1), shoulderR=(-1.5, 0, 0.1), elbowL=(-0.3, 0, 0), elbowR=(-0.3, 0, 0), handL=(0, 0.6, 0), handR=(0, -0.6, 0), padL=(0, 0, -0.3), padR=(0, 0, 0.3), hipL=(-0.6, 0, -0.1), kneeL=(0.9, 0, 0), ankleL=(-0.3, 0, 0), hipR=(0.4, 0, 0.1), kneeR=(0.4, 0, 0)),
    posed(body=(-0.12, 0, 0), head=(0.25, -0.3, 0), shoulderL=(-2.85, 0, -0.45), shoulderR=(-2.85, 0, 0.45), elbowL=(-0.45, 0, 0), elbowR=(-1.3, 0, 0), padL=(0, 0, -0.6), padR=(0, 0, 0.6), hipR=(-0.6, 0, 0.1), kneeR=(0.9, 0, 0), ankleR=(-0.3, 0, 0), hipL=(0.4, 0, -0.1), kneeL=(0.4, 0, 0))
]
UNDER, LOW = -50.0, 0.02
