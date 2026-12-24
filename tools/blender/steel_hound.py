"""
The Steel Hound, sculpted (roadmap #3d-steel-hound) after the promotion picture:
a wolf of riveted, rusting iron with a furnace in it. Slots glow in its chest,
its flanks and along its back, two punched stacks smoke on its shoulders, a
spiked collar burns, bolted discs carry its plated legs, and its tail is a
chain with an ember at the end.

The drawn one's skeleton (src/game/models/figureBones.ts): a back that bends at
the rump, elbows back, knees forward, hocks back. Metres at scale 1; the game draws it 1.15 times that.

Run like the Masters' scripts; builds the scene "SteelHound".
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
from mathutils import noise  # noqa: E402
from sculpt_kit import *  # noqa: E402,F403
from master_parts import coat, merge, moved, rivets, spline, foot_cut, tube, Skin, box  # noqa: E402
from android_parts import flat  # noqa: E402

# src/game/models/figureBones.ts
BONES = [
    ('root', None, (0, 0, 0)), ('body', 'root', (0, 1.02, 0)), ('neck', 'body', (0, 0.18, 0.62)), ('head', 'neck', (0, 0.26, 0.3)),
    ('jaw', 'head', (0, -0.14, 0.04)), ('rump', 'body', (0, 0.04, -0.34)), ('tail0', 'rump', (0, 0.12, -0.4)), ('tail1', 'tail0', (0, 0, -0.34)), ('tail2', 'tail1', (0, 0, -0.32))
]
LEGS = {'F': (('thigh', 'body', (0.36, -0.08, 0.5)), ('shin', 'thigh', (0, -0.34, -0.13)), ('paw', 'shin', (0, -0.48, 0.05))),
        'H': (('thigh', 'rump', (0.36, -0.12, -0.16)), ('shin', 'thigh', (0, -0.31, 0.17)), ('hock', 'shin', (0, -0.31, -0.24)), ('paw', 'hock', (0, -0.2, 0)))}
# (in figureBones.ts's order)
for sd, t in ((-1, 'L'), (1, 'R')):
    for end in 'FH':
        BONES += [(f'{n}{end}{t}', on if len(on) == 4 and on in ('body', 'rump') else f'{on}{end}{t}', (sd * q[0], q[1], q[2])) for n, on, q in LEGS[end]]


def along_leg(end, n):
    """How long the piece of leg after this joint is, and its slant at rest."""
    names = [q[0] for q in LEGS[end]]
    _, y, z = LEGS[end][names.index(n) + 1][2]
    return math.hypot(y, z), math.atan2(-z, -y)


ORDER = [b[0] for b in BONES]
THICK = 0.017
FINE = 'eye|tooth|brow'
EXTRA = {'height': [1.84], 'scale': [1.15]}
P = []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.003)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

def rust(base, k=1.0, seed=0.0, size=5.0):
    """Rust in blotches over a paint, thickest low down and in the corners."""
    R0, R1 = rgb('#b8602c'), rgb('#74381f')

    def f(v, n, tag, ao, curv):
        c = base(v, n, tag, ao, curv)
        q = noise.noise(Vector((v.x * size + seed, v.y * size - seed, v.z * size))) + 0.5 * noise.noise(Vector((v.x, v.y, v.z)) * size * 2.7)
        w = max(0, min(1, (q - 0.12 - 0.16 * max(0, n.y)) * 5.0)) * 0.78 * k
        return mix(c, mix(R1, R0, max(0, min(1, 0.5 + 0.5 * n.y))), w)
    return f


def iron(y0, y1, k=1.0, seed=0.0):
    return rust(coat('#a5a2a4', '#625e62', '#272329', y0, y1, edge='#e6dcd0', edge_k=0.75, crease='#0d090b'), k, seed)


def dark(y0, y1):
    return coat('#5a5153', '#352e31', '#161214', y0, y1, edge='#8c8280', edge_k=0.5, crease='#070506')


def steel(y0, y1):
    return coat('#ffffff', '#cfc8c2', '#756a68', y0, y1, edge='#ffffff', edge_k=0.8, crease='#2a2022')


FIRE = [(0, '#fff6b8'), (0.35, '#ffd24a'), (0.7, '#ff9422'), (1, '#f25a10')]


def fire(c, r):
    c = Vector(c)
    return lambda v, n, tag, ao, curv: ramp(FIRE, (v - c).length / r)


def slot(name, bone, m, w, h, d=0.03):
    """A glowing slot in a dark frame, its face along +Z of `m`."""
    c = m @ Vector((0, 0, d / 2))
    add(f'frame{name}', bone, rbox(w + 0.034, h + 0.030, d * 1.3, 0.010, 1), dark(-9, 9), outline=False).xf(m)
    add(f'slot{name}', bone, rbox(w, h, d * 1.75, 0.012, 1), fire(c, max(w, h) * 0.62), glow=True, outline=False).xf(m)


def face(p, n, roll=0.0):
    """A frame at `p` whose Z looks along `n`, its Y as upright as can be."""
    z = Vector(n).normalized()
    x = Vector((0, 1, 0)).cross(z)
    x = Vector((1, 0, 0)) if x.length < 1e-4 else x.normalized()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    return Matrix.Translation(p) @ m @ Matrix.Rotation(roll, 4, 'Z')


def disc(name, bone, x, y, z, r, sd, deep=0.05, paint=None, slotted=True):
    """A bolted joint cover facing out to the side."""
    m = trs((x, y, z), (0, 0, -sd * math.pi / 2))
    add(f'{name}rim', bone, lathe([(0.0, -deep), (r, -deep), (r * 1.02, 0.0), (r * 0.94, 0.018), (r * 0.80, 0.018), (r * 0.76, 0.004), (0.0, 0.004)], 18, 0.003), paint or iron(y - r, y + r), sharp=40, hull=0.7).xf(m)
    add(f'{name}hub', bone, lathe([(0.0, 0.0), (r * 0.60, 0.0), (r * 0.58, 0.020), (r * 0.46, 0.030), (0.0, 0.030)], 14, 0.003), iron(y - r * 0.6, y + r * 0.6, 0.6, 2), sharp=40, outline=False).xf(m)
    if slotted:
        add(f'{name}slot', bone, rbox(r * 0.16, 0.012, r * 0.86, 0.003, 1), flat('#120d0f'), outline=False).xf(m @ trs((0, 0.030, 0), (0, 0.7, 0)))


def cone(p, d, r, h, segs=5, bend=0.0):
    """A tooth, a claw or a spike from `p` along `d`; `bend` curls it down."""
    d = Vector(d).normalized()
    u = d.cross(Vector((0, 1, 0)))
    u = u.normalized() if u.length > 1e-4 else Vector((1, 0, 0))
    w = u.cross(d)
    R = []
    for k, q in ((-0.15, 1.0), (0.45, 0.72), (0.82, 0.34), (1.0, 0.06)):
        c = Vector(p) + d * (h * k) - Vector((0, bend * h * max(0, k) ** 2, 0))
        R.append([tuple(c + u * math.cos(TAU * i / segs) * r * q + w * math.sin(TAU * i / segs) * r * q) for i in range(segs)])
    return loft(R)


def hide(rows, segs=22, n=2.5, k=1):
    """A body of slices along Z: (z, half width, top, bottom)."""
    return loft([foot_cut(z, rx, a, b, segs=segs, n=n) for z, rx, a, b in (spline(rows, k) if k else rows)])


# ── The barrel ──────────────────────────────────────────────────────────────
CHEST = [(0.06, 0.330, 0.300, -0.290), (0.18, 0.390, 0.335, -0.350), (0.34, 0.415, 0.350, -0.385), (0.52, 0.400, 0.335, -0.375), (0.66, 0.330, 0.290, -0.320), (0.76, 0.215, 0.215, -0.225), (0.81, 0.100, 0.120, -0.130)]
CH = add('chest', 'body', hide(CHEST), iron(-0.40, 0.36, 0.8, 1), sharp=55)
CS = Skin(CH)
WAIST = [(-0.42, 0.290, 0.270, -0.170), (-0.28, 0.305, 0.285, -0.215), (-0.12, 0.312, 0.290, -0.255), (0.10, 0.325, 0.290, -0.296)]
WA = add('waist', 'body', hide(WAIST, 20), dark(-0.28, 0.30), sharp=55, hull=0.7)
WS = Skin(WA)
RUMP = [(-0.80, 0.110, 0.200, 0.000), (-0.76, 0.215, 0.255, -0.090), (-0.66, 0.290, 0.290, -0.165), (-0.52, 0.330, 0.305, -0.205), (-0.40, 0.330, 0.305, -0.210), (-0.33, 0.310, 0.292, -0.195)]
RU = add('rump', 'body', hide(RUMP), iron(-0.22, 0.31, 0.9, 3), sharp=55)
RS = Skin(RU)
# A riveted band round the chest's rear edge and the rump's front one
for nm, S__, z, rx, a, b in (('girth', CS, 0.085, 0.352, 0.316, -0.306), ('girth2', RS, -0.345, 0.326, 0.303, -0.206)):
    add(nm, 'body', loft([foot_cut(z + dz, rx, a, b, grow=g, segs=22) for dz, g in ((-0.030, -0.01), (-0.028, 0.012), (0.028, 0.012), (0.030, -0.01))]), iron(-0.32, 0.34, 0.4, 5), sharp=40, hull=0.7)
    add(nm + 'riv', 'body', rivets([(Vector((q[0], q[1], z)), Vector((q[0] / rx, q[1] / 0.3, 0)).normalized()) for q in foot_cut(z, rx, a, b, grow=0.013, segs=12)], 0.014), steel(-0.4, 0.4), outline=False)
# The furnace in its chest: four slots across the front, bowed as its breast is
for i in range(4):
    y = 0.030 - i * 0.078
    for sd, t in ((-1, 'L'), (1, 'R')):
        p, n = CS.cast((sd * (0.150 - i * 0.008), y, 2.0), (0, 0, -1))
        slot(f'c{i}{t}', 'body', face(p - n * 0.012, n, sd * 0.10), 0.190 - i * 0.014, 0.034)


def flank(sd, t):
    # A plate on its flank with three upright slots
    p, n = WS.cast((sd * 2, 0.02, -0.13), (-sd, 0, 0))
    m = face(p + n * 0.004, n)
    add(f'flank{t}', 'body', rbox(0.300, 0.330, 0.060, 0.022, 1), iron(-0.15, 0.20, 0.9, 7 + sd), sharp=40).xf(m)
    for i in range(3):
        slot(f'f{i}{t}', 'body', m @ trs(((i - 1) * 0.076, 0.0, 0.020), (0, 0, 0.06)), 0.032, 0.215)
    add(f'flankriv{t}', 'body', rivets([(m @ Vector((x, y, 0.031)), n) for x in (-0.128, 0.128) for y in (-0.142, 0.142)], 0.013), steel(-0.2, 0.2), outline=False)
    # Its breast is plated: a riveted shield on each side, and one over the shoulder
    def lay(nm, pts, S__, h, paint, seg=0.07):
        surf = lambda u, v: S__.cast((sd * 2, v, u), (-sd, 0, 0))[0].x * sd  # noqa: E731
        V, F = plate(curve(pts, seg), surf, h=h, depth=0.03, bevel=0.009, grid=0.09)
        add(f'{nm}{t}', 'body', ([(sd * q[2], q[1], q[0]) for q in V], F), paint, sharp=36, hull=0.8)
        add(f'{nm}riv{t}', 'body', rivets([(Vector((sd * (surf(u, v) + h), v, u)), S__.cast((sd * 2, v, u), (-sd, 0, 0))[1]) for u, v in ((sum(q[0] for q in pts) / len(pts) * 0.24 + q[0] * 0.76, sum(q[1] for q in pts) / len(pts) * 0.24 + q[1] * 0.76) for q in pts)], 0.013), steel(-0.4, 0.4), outline=False)
    lay('breast', [(0.150, 0.180), (0.560, 0.200), (0.660, 0.060), (0.620, -0.150), (0.440, -0.240), (0.160, -0.200)], CS, 0.016, iron(-0.26, 0.24, 1.0, 14 + sd))
    lay('haunch', [(-0.700, 0.180), (-0.400, 0.210), (-0.400, -0.080), (-0.640, -0.040)], RS, 0.014, iron(-0.12, 0.24, 1.0, 17 + sd))
    # A pipe along its belly
    add(f'pipe{t}', 'body', tube([(sd * 0.250, -0.210, 0.20), (sd * 0.275, -0.205, 0.02), (sd * 0.262, -0.185, -0.20), (sd * 0.24, -0.150, -0.42)], 0.030, 7), dark(-0.25, -0.12), hull=0.7)
    # The shoulder's yoke over the stack, and the stack itself: punched, tipped back
    m = trs((sd * 0.215, 0.300, 0.300), (-0.42, 0, -sd * 0.20))
    add(f'yoke{t}', 'body', rbox(0.250, 0.110, 0.330, 0.030, 1), iron(0.24, 0.40, 0.8, 9 + sd), sharp=40).xf(trs((sd * 0.215, 0.318, 0.310), (-0.12, 0, -sd * 0.28)))
    add(f'stack{t}', 'body', lathe([(0.060, 0.0), (0.092, 0.0), (0.092, 0.300), (0.110, 0.306), (0.112, 0.356), (0.102, 0.366), (0.080, 0.366), (0.076, 0.300), (0.060, 0.28)], 14, 0.003, cap=False), iron(0.30, 0.68, 0.9, 11 + sd), sharp=40).xf(m)
    add(f'stackfoot{t}', 'body', lathe([(0.0, 0.03), (0.124, 0.030), (0.124, 0.066), (0.110, 0.078), (0.0, 0.078)], 14, 0.003), dark(0.3, 0.42), sharp=40, hull=0.7).xf(m)
    add(f'ember{t}', 'body', lathe([(0.0775, 0.318), (0.050, 0.336), (0.0, 0.342)][::-1], 12, 0, cap=False), fire(m @ Vector((0, 0.342, 0)), 0.085), glow=True, outline=False).xf(m)
    P[-1].hub = m @ Vector((0, -9, 0))
    holes = []
    for row in range(3):
        for j in range(6):
            a = TAU * (j + 0.5 * (row % 2)) / 6
            holes.append(moved(lathe([(0.0, 0.0), (0.017, 0.0), (0.015, 0.0035), (0.0, 0.0035)], 6, 0), trs((math.sin(a) * 0.090, 0.130 + row * 0.058, math.cos(a) * 0.090)) @ Vector((0, 1, 0)).rotation_difference(Vector((math.sin(a), 0, math.cos(a)))).to_matrix().to_4x4()))
    add(f'holes{t}', 'body', merge(holes), flat('#170d0a'), outline=False).xf(m)
    # A short pipe on its rump
    m2 = trs((sd * 0.150, 0.262, -0.560), (-0.50, 0, -sd * 0.24))
    add(f'vent{t}', 'body', lathe([(0.0, 0.0), (0.044, 0.0), (0.040, 0.110), (0.050, 0.114), (0.050, 0.140), (0.030, 0.142), (0.026, 0.120), (0.0, 0.118)], 10, 0.002), iron(0.26, 0.40, 0.5, 4), sharp=40, hull=0.7).xf(m2)


both(flank)
# Its core glows out of its back, under roll bars: the weak spot
BED = [(-0.40, 0.100, 0.315, 0.20), (-0.36, 0.160, 0.335, 0.20), (0.10, 0.160, 0.345, 0.20), (0.14, 0.100, 0.325, 0.20)]
add('bed', 'body', hide(BED, 16, 3.2, 0), dark(0.2, 0.36), sharp=40, hull=0.7)
CORE = [(-0.350, 0.050, 0.340, 0.25), (-0.320, 0.115, 0.362, 0.25), (-0.130, 0.124, 0.378, 0.25), (0.055, 0.115, 0.368, 0.25), (0.090, 0.050, 0.346, 0.25)]
add('core', 'body', hide(CORE, 16, 2.4, 0), lambda v, n, tag, ao, curv: ramp(FIRE, math.hypot(v.x / 0.13, (v.z + 0.13) / 0.27) * 0.9), glow=True, outline=False)
for i in range(4):
    z = -0.330 + i * 0.132
    add(f'bar{i}', 'body', tube([(-0.172, 0.300, z), (-0.150, 0.372, z), (-0.080, 0.408, z), (0.080, 0.408, z), (0.150, 0.372, z), (0.172, 0.300, z)], 0.021, 6), iron(0.30, 0.43, 0.5, i), hull=0.8)
for sd in (-1, 1):
    add(f'rail{sd}', 'body', tube([(sd * 0.166, 0.330, -0.385), (sd * 0.166, 0.340, -0.13), (sd * 0.166, 0.340, 0.120)], 0.021, 6), iron(0.30, 0.36, 0.5, 3), hull=0.7)

# ── The neck, its burning collar ────────────────────────────────────────────
NK = Vector((0, 0.26, 0.30)).normalized()
NQ = Vector((0, 1, 0)).rotation_difference(NK).to_matrix().to_4x4()
NM = lambda k: Matrix.Translation(NK * k) @ NQ  # noqa: E731
add('gorge', 'neck', lathe([(0.10, -0.16), (0.205, -0.150), (0.190, 0.06), (0.176, 0.20), (0.150, 0.33), (0.10, 0.36)], 18, 0), dark(-0.15, 0.32), outline=False).xf(NQ)
for i, (k, r) in enumerate(((0.150, 0.214), (0.235, 0.200), (0.315, 0.184))):
    add(f'nape{i}', 'neck', lathe([(0.10, -0.040), (r + 0.004, -0.040), (r + 0.012, -0.024), (r, 0.032), (0.10, 0.040)], 18, 0.003, cap=False), iron(-0.05 + k * 0.4, 0.22 + k * 0.6, 0.8, i * 3), sharp=40, hull=0.7).xf(NM(k))
COL = NM(0.010)
add('collar', 'neck', lathe([(0.180, -0.052), (0.262, -0.056), (0.276, -0.040), (0.276, 0.034), (0.262, 0.050), (0.180, 0.046)], 22, 0.004, cap=False), iron(-0.24, 0.22, 0.7, 13), sharp=40).xf(COL)
add('collarfire', 'neck', lathe([(0.190, 0.040), (0.252, 0.046), (0.240, 0.076), (0.212, 0.088), (0.190, 0.080)], 22, 0, cap=False), lambda v, n, tag, ao, curv: ramp(FIRE, 0.72 - 0.25 * n.y), glow=True, outline=False).xf(COL)
SP = [cone(COL @ Vector((math.sin(a) * 0.266, -0.004, math.cos(a) * 0.266)), COL.to_3x3() @ Vector((math.sin(a), 0.10, math.cos(a))), 0.036, 0.125, 6) for a in (TAU * (i + 0.5) / 10 for i in range(10))]
add('spikes', 'neck', merge(SP), steel(-0.3, 0.3), sharp=60, hull=0.7)

# ── The head ────────────────────────────────────────────────────────────────
SK = [(-0.170, 0.110, 0.130, -0.060), (-0.130, 0.190, 0.200, -0.120), (-0.040, 0.232, 0.236, -0.130), (0.070, 0.232, 0.226, -0.120), (0.160, 0.200, 0.180, -0.090), (0.215, 0.160, 0.128, -0.080)]
HS = add('skull', 'head', hide(SK, 20, 2.7), iron(-0.14, 0.24, 0.6, 20), sharp=50)
SN = [(0.150, 0.158, 0.120, -0.085), (0.240, 0.146, 0.098, -0.088), (0.380, 0.126, 0.074, -0.086), (0.500, 0.112, 0.062, -0.080), (0.560, 0.096, 0.046, -0.066), (0.584, 0.064, 0.022, -0.044)]
NOSE = add('snout', 'head', hide(SN, 18, 3.2), iron(-0.09, 0.12, 0.5, 21), sharp=46)
NS = Skin(NOSE)
add('bridge', 'head', hide([(0.130, 0.066, 0.196, 0.06), (0.200, 0.064, 0.150, 0.04), (0.360, 0.052, 0.096, 0.03), (0.520, 0.046, 0.082, 0.02), (0.560, 0.036, 0.066, 0.02)], 12, 3.4, 0), iron(0.02, 0.20, 0.4, 22), sharp=36, hull=0.7)
add('nose', 'head', hide([(0.520, 0.040, 0.066, 0.004), (0.548, 0.062, 0.080, -0.006), (0.596, 0.056, 0.070, -0.008), (0.618, 0.030, 0.048, 0.006)], 12, 2.4, 0), coat('#4a4346', '#241e21', '#0d0a0c', -0.01, 0.08, edge='#a89ea0', edge_k=0.6), sharp=50)
add('crest', 'head', hide([(-0.150, 0.040, 0.206, 0.10), (-0.060, 0.056, 0.262, 0.14), (0.060, 0.054, 0.256, 0.14), (0.150, 0.040, 0.204, 0.10)], 10, 3.0, 0), iron(0.14, 0.27, 0.5, 23), sharp=36, hull=0.7)


def brow(sd, t):
    # The eye: a slanted ember deep under an angry brow
    p = Vector((sd * 0.142, 0.098, 0.182))
    n = Vector((sd * 0.62, 0.10, 0.78)).normalized()
    m = face(p, n, sd * 0.34)
    add(f'socket{t}', 'head', moved(ellipsoid(0.082, 0.056, 0.036, 14, 8), m), flat('#160a08'), outline=False)
    add(f'eye{t}', 'head', moved(ellipsoid(0.062, 0.036, 0.036, 14, 8), m @ trs((0, -0.003, 0.012))), fire(m @ Vector((0, -0.003, 0.05)), 0.070), glow=True, outline=False)
    add(f'brow{t}', 'head', rbox(0.200, 0.056, 0.110, 0.016, 1), iron(0.10, 0.20, 0.3, 24), sharp=36, hull=0.8).xf(m @ trs((sd * 0.006, 0.058, -0.002), (0.22, 0, 0)))
    add(f'cheek{t}', 'head', rbox(0.050, 0.150, 0.190, 0.018, 1), iron(-0.12, 0.10, 0.9, 25 + sd), sharp=36, hull=0.8).xf(trs((sd * 0.214, -0.008, 0.055), (0, sd * 0.10, 0)))
    disc(f'hinge{t}', 'head', sd * 0.236, -0.090, 0.030, 0.066, sd, 0.05)
    # The ear: a tall folded plate, dark in its cup
    e = trs((sd * 0.150, 0.190, -0.060), (-0.30, sd * 0.30, -sd * 0.20))
    o = [(-0.070, 0.0), (0.070, 0.0), (0.060, 0.100), (0.012, 0.275), (-0.050, 0.110)]
    V, F = plate(curve([(sd * x, y) for x, y in o], 0.08), lambda x, y: -1.2 * x * x, h=0.026, depth=0.026, bevel=0.010, grid=0)
    add(f'ear{t}', 'head', (V, F), iron(0.18, 0.46, 0.5, 26 + sd), sharp=36, hull=0.9).xf(e)
    V, F = plate(curve([(sd * x * 0.62, 0.030 + y * 0.70) for x, y in o], 0.08), lambda x, y: 0.024 - 1.2 * x * x, h=0.008, depth=0.012, bevel=0.003, grid=0)
    add(f'earcup{t}', 'head', (V, F), flat('#1c1214'), outline=False).xf(e)
    # Upper teeth: fangs in front, a row behind
    T_ = [cone((sd * x, -0.074, z), (sd * 0.05, -1, 0.05), r, h, 5) for x, z, r, h in ((0.030, 0.560, 0.017, 0.056), (0.074, 0.532, 0.026, 0.125), (0.094, 0.462, 0.019, 0.066), (0.102, 0.402, 0.020, 0.074), (0.110, 0.342, 0.019, 0.064), (0.118, 0.284, 0.018, 0.056))]
    add(f'tooth{t}', 'head', merge(T_), steel(-0.20, -0.06), sharp=60, hull=0.8, outline=False)
    add(f'snoutriv{t}', 'head', rivets([NS.cast((sd * 2, 0.010, z), (-sd, 0, 0)) for z in (0.270, 0.350, 0.430, 0.505)], 0.011), steel(-0.1, 0.1), outline=False)
    # The jaw's own side: teeth up, a rail
    T2 = [cone((sd * x, -0.030, z), (sd * 0.05, 1, 0.05), r, h, 5) for x, z, r, h in ((0.026, 0.478, 0.015, 0.046), (0.070, 0.462, 0.024, 0.104), (0.086, 0.392, 0.017, 0.056), (0.094, 0.330, 0.018, 0.060), (0.102, 0.268, 0.016, 0.050))]
    add(f'toothlow{t}', 'jaw', merge(T2), steel(-0.05, 0.08), sharp=60, outline=False)


both(brow)
add('throat', 'head', hide([(0.02, 0.120, -0.060, -0.150), (0.16, 0.122, -0.070, -0.128), (0.34, 0.094, -0.076, -0.104), (0.46, 0.060, -0.078, -0.092)], 12, 2.4, 0), lambda v, n, tag, ao, curv: ramp(FIRE, max(0, (v.z - 0.0) / 0.46)), glow=True, outline=False)
JW = [(-0.050, 0.150, 0.030, -0.080), (0.060, 0.152, 0.000, -0.105), (0.200, 0.128, -0.018, -0.110), (0.360, 0.108, -0.026, -0.108), (0.455, 0.094, -0.026, -0.102), (0.505, 0.066, -0.032, -0.086)]
add('jaw', 'jaw', hide(JW, 16, 3.2), iron(-0.12, 0.02, 0.8, 30), sharp=46)
add('chin', 'jaw', rbox(0.150, 0.070, 0.090, 0.018, 1), iron(-0.13, -0.04, 0.3, 31), sharp=36, hull=0.7).xf(trs((0, -0.082, 0.458)))
add('tongue', 'jaw', hide([(0.04, 0.090, 0.014, -0.06), (0.20, 0.082, 0.004, -0.06), (0.36, 0.066, -0.008, -0.06), (0.43, 0.036, -0.016, -0.05)], 10, 2.2, 0), lambda v, n, tag, ao, curv: ramp(FIRE, 0.25 + max(0, v.z) / 0.5), glow=True, outline=False)

# ── The tail: a chain, an ember burning at its end ──────────────────────────

def link(name, bone, z, turn):
    n = 10
    R = []
    for i in range(n):
        a = TAU * i / n
        R.append((math.cos(a) * 0.046, 0, math.sin(a) * 0.078))
    V, F = [], []
    for i in range(n):
        p = Vector(R[i])
        q = (Vector(R[(i + 1) % n]) - Vector(R[i - 1])).normalized()
        out = q.cross(Vector((0, 1, 0)))
        for j in range(4):
            b = TAU * j / 4
            V.append(tuple(p + out * math.cos(b) * 0.019 + Vector((0, 1, 0)) * math.sin(b) * 0.019))
    for i in range(n):
        for j in range(4):
            F.append((i * 4 + j, i * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + (j + 1) % 4, ((i + 1) % n) * 4 + j))
    p = add(name, bone, (V, F), iron(-0.05, 0.05, 0.7, z * 10), hull=0.6)
    p.hub = None
    p.xf(trs((0, 0, z), (0, 0, turn)))
    return p


add('tailroot', 'tail0', lathe([(0.0, -0.06), (0.105, -0.050), (0.098, 0.030), (0.060, 0.062), (0.0, 0.066)], 14, 0.003), iron(-0.1, 0.1, 0.5, 40), sharp=40, hull=0.7).xf(trs((0, 0, 0), (-math.pi / 2, 0, 0)))
for i in range(8):
    z = -0.105 - i * 0.112
    b = 'tail0' if z > -0.34 else 'tail1' if z > -0.66 else 'tail2'
    link(f'link{i}', b, z + (0 if b == 'tail0' else 0.34 if b == 'tail1' else 0.66), 0.4 if i % 2 else 0.4 + math.pi / 2)
E_ = Vector((0, 0, -0.340))
em = ellipsoid(0.088, 0.088, 0.096, 10, 7)
em = ([tuple(Vector(v) * (1 + 0.22 * noise.noise(Vector(v) * 14))) for v in em[0]], em[1])
add('tailember', 'tail2', em, fire(E_ + Vector((0, 0.03, 0)), 0.11), glow=True, outline=False).xf(Matrix.Translation(E_))
for i, r in enumerate((0.0, math.pi / 2)):
    add(f'cage{i}', 'tail2', lathe([(0.100, -0.016), (0.116, -0.016), (0.116, 0.016), (0.100, 0.016), (0.100, -0.016)], 14, 0, cap=False), dark(-0.1, 0.1), sharp=40, outline=False).xf(Matrix.Translation(E_) @ trs((0, 0, 0), (0, 0, r)))


def lick(v, n, tag, ao, curv):
    return ramp([(0, '#ffe06a'), (0.3, '#ffae2c'), (0.7, '#ff6a14'), (1, '#e23c0c')], tag or 0)


# Flames: off the collar's back and flanks, and streaming from the ember
for i, (a, h) in enumerate(((0.5, 0.17), (1.15, 0.24), (1.75, 0.30), (2.45, 0.24), (3.14, 0.30), (3.83, 0.24), (4.53, 0.30), (5.13, 0.24), (5.78, 0.17))):
    at = COL @ Vector((math.sin(a) * 0.232, 0.055, math.cos(a) * 0.232))
    out = COL.to_3x3() @ Vector((math.sin(a), 0, math.cos(a)))
    add(f'flame{i}', 'neck', tongue(at, Vector((0, 1, -0.55)) + out * 0.42, out.cross(NK), h, 0.040, 0.16, i * 1.9, 0.5, 5, 5), lick, glow=True, outline=False)
for i, (x, y, h) in enumerate(((0, 0.05, 0.26), (0.05, 0.0, 0.19), (-0.05, 0.01, 0.20))):
    add(f'tailflame{i}', 'tail2', tongue(E_ + Vector((x, y, -0.03)), (x * 3, 0.65, -0.75), (1, 0, 0), h, 0.050, 0.16, i * 2.1, 0.7, 5, 5), lick, glow=True, outline=False)


# ── The legs ────────────────────────────────────────────────────────────────

def slab(rows, segs=14, n=3.2, bend=0.0):
    """A limb: slices down Y as (y, half width, half depth, cz)."""
    return loft([ring(y, rx, rz, cz, n, segs) for y, rx, rz, cz in rows])


def leg(end, sd, t):
    front = end == 'F'
    th, sh, hk, pw = (f'{n}{end}{t}' for n in ('thigh', 'shin', 'hock', 'paw'))
    seed = (3 if front else 8) + sd
    L1, A1 = along_leg(end, 'thigh')
    L2, A2 = along_leg(end, 'shin')
    up = trs((sd * 0.030, 0, 0), (A1, 0, 0))
    # Shoulder or haunch: a big bolted disc over a plated upper leg
    add(f'ball{end}{t}', th, ellipsoid(0.120, 0.130, 0.130, 12, 8), dark(-0.13, 0.13), outline=False)
    if front:
        U = [(-L1 - 0.010, 0.056, 0.066, 0.0), (-L1 + 0.050, 0.080, 0.092, 0.0), (-0.200, 0.098, 0.120, 0.006), (-0.080, 0.112, 0.140, 0.006), (0.040, 0.112, 0.136, 0.0), (0.110, 0.086, 0.100, 0.0)]
    else:
        U = [(-L1 - 0.010, 0.060, 0.074, 0.0), (-L1 + 0.050, 0.084, 0.104, -0.006), (-0.200, 0.112, 0.158, -0.026), (-0.070, 0.126, 0.196, -0.022), (0.060, 0.120, 0.180, -0.010), (0.140, 0.088, 0.118, 0.0)]
    add(f'upper{end}{t}', th, slab(spline([(y, a, b, c) for y, a, b, c in U], 1)), iron(-0.36, 0.14, 0.9, seed), sharp=46).xf(up)
    r = 0.112 if front else 0.120
    disc(f'joint{end}{t}', th, sd * 0.150, 0.000, 0.0, r, sd, 0.05)
    add(f'jriv{end}{t}', th, rivets([(Vector((sd * 0.169, math.cos(a) * r * 0.87, math.sin(a) * r * 0.87)), Vector((sd, 0, 0))) for a in (TAU * i / 6 for i in range(6))], 0.011), steel(-0.12, 0.12), outline=False)
    # A riveted plate on the front of the upper leg
    zf = 0.118 if front else 0.128
    V, F = plate(curve([(-0.076, -0.095), (0.076, -0.095), (0.080, -0.190), (0.056, -0.295), (-0.056, -0.295), (-0.080, -0.190)], 0.08), lambda x, y: zf + 0.018 + 0.13 * (y + 0.095) - 2.4 * x * x, h=0.020, depth=0.06, bevel=0.009, grid=0)
    add(f'cuisse{end}{t}', th, (V, F), iron(-0.34, -0.08, 1.0, seed + 2), sharp=36, hull=0.8).xf(up)
    add(f'criv{end}{t}', th, rivets([(up @ Vector((x, y, zf + 0.037 + 0.13 * (y + 0.095) - 2.4 * x * x)), up.to_3x3() @ Vector((x * 4, 0, 1)).normalized()) for x, y in ((-0.054, -0.122), (0.054, -0.122), (-0.040, -0.268), (0.040, -0.268))], 0.012), steel(-0.4, 0.0), outline=False)
    # Elbow or knee: a pin through dark cheeks; the hind one under a round cap
    disc(f'knee{end}{t}', sh, sd * 0.078, 0.0, 0.0, 0.074, sd, 0.16, slotted=False)
    lo = trs((0, 0, 0), (A2, 0, 0))
    k = (L2 - 0.02) / 0.35
    if front:
        S1 = [(-0.350, 0.054, 0.058, 0.0), (-0.300, 0.062, 0.070, 0.0), (-0.170, 0.074, 0.088, 0.004), (-0.070, 0.074, 0.090, -0.002), (-0.010, 0.056, 0.064, 0.0)]
    else:
        S1 = [(-0.350, 0.044, 0.046, 0.0), (-0.290, 0.050, 0.056, -0.002), (-0.170, 0.070, 0.090, -0.014), (-0.070, 0.076, 0.100, -0.012), (-0.010, 0.058, 0.068, 0.0)]
    add(f'lower{end}{t}', sh, slab(spline([(y * k, a, b, c) for y, a, b, c in S1], 1)), dark(-L2, 0.0), sharp=46, hull=0.8).xf(lo)
    # The shin's own plate, in front, stepped at its foot
    w = 1.0 if front else 0.86
    gy = -0.035 if front else -0.060
    V, F = plate(curve([(-0.074 * w, gy * k), (0.074 * w, gy * k), (0.086 * w, -0.170 * k), (0.064 * w, -0.295 * k), (-0.064 * w, -0.295 * k), (-0.086 * w, -0.170 * k)], 0.08), lambda x, y: 0.086 - 2.2 * x * x + (0 if front else 0.07 * (y + 0.1)), h=0.026, depth=0.06, bevel=0.010, grid=0)
    add(f'greave{end}{t}', sh, (V, F), iron(-L2, -0.03, 0.9, seed + 4), sharp=36).xf(lo)
    add(f'griv{end}{t}', sh, rivets([(lo @ Vector((x * w, y * k, 0.1125 - 2.2 * x * x * w * w + (0 if front else 0.07 * (y * k + 0.1)))), lo.to_3x3() @ Vector((x * 3, 0, 1)).normalized()) for x in (-0.048, 0.048) for y in (-0.072, -0.262)], 0.012), steel(-0.4, 0.0), outline=False)
    if not front:
        # The hock: a pinned joint with a heel spur behind, and a short upright foot
        L3, _ = along_leg(end, 'hock')
        disc(f'hockpin{t}', hk, sd * 0.062, 0.0, 0.0, 0.062, sd, 0.125, slotted=False)
        add(f'foot{t}', hk, slab([(-L3 - 0.010, 0.050, 0.052, 0.0), (-0.130, 0.056, 0.060, 0.0), (-0.050, 0.060, 0.066, -0.004), (0.040, 0.048, 0.052, -0.012)]), dark(-0.2, 0.04), sharp=46, hull=0.8)
        add(f'spur{t}', hk, slab([(-0.150, 0.040, 0.022, -0.068), (-0.040, 0.054, 0.030, -0.074), (0.044, 0.048, 0.034, -0.070), (0.078, 0.026, 0.018, -0.062)], 10), iron(-0.15, 0.08, 0.7, seed + 9), sharp=40, hull=0.8)
        V, F = plate(curve([(-0.056, -0.035), (0.056, -0.035), (0.062, -0.165), (-0.062, -0.165)], 0.08), lambda x, y: 0.062 - 2.4 * x * x, h=0.022, depth=0.05, bevel=0.008, grid=0)
        add(f'instep{t}', hk, (V, F), iron(-0.18, -0.02, 0.8, seed + 5), sharp=36, hull=0.8)
    # The ankle, the paw: a stepped block, four toes, four claws
    disc(f'ankle{end}{t}', pw, sd * 0.066, 0.0, 0.0, 0.054, sd, 0.13, slotted=False)
    PAW = [(-0.092, 0.070, -0.010, -0.112), (-0.060, 0.098, 0.018, -0.118), (0.030, 0.116, 0.012, -0.118), (0.090, 0.120, -0.018, -0.118), (0.130, 0.112, -0.044, -0.116)]
    add(f'pad{end}{t}', pw, hide(PAW, 14, 3.4, 0), iron(-0.12, 0.02, 0.8, seed + 6), sharp=40)
    TO, CL = [], []
    for i in range(4):
        x = -0.090 + 0.060 * i
        a = x * 1.6
        m = trs((x, 0, 0.110 - 0.8 * x * x), (0, a, 0))
        TO.append(moved(hide([(-0.03, 0.026, -0.030, -0.116), (0.050, 0.029, -0.034, -0.118), (0.092, 0.025, -0.056, -0.116), (0.104, 0.016, -0.072, -0.108)], 8, 3.0, 0), m))
        CL.append(cone(m @ Vector((0, -0.078, 0.092)), m.to_3x3() @ Vector((0, 0.02, 1)), 0.020, 0.096, 5, bend=0.34))
    add(f'toes{end}{t}', pw, merge(TO), iron(-0.12, -0.02, 0.5, seed + 7), sharp=40, hull=0.8)
    add(f'claws{end}{t}', pw, merge(CL), steel(-0.12, -0.05), sharp=60, hull=0.8, outline=False)


for end in ('F', 'H'):
    both(lambda sd, t: leg(end, sd, t))

# What rides on the rump, laid out over the body, goes to its own bone
for q in P:
    if q.name in ('rump', 'girth2', 'girth2riv') or q.name[:-1] in ('haunch', 'haunchriv', 'vent'):
        q.bone = 'rump'
        q.xf(Matrix.Translation((0, -0.04, 0.34)))

finish(P, BONES, 'SteelHound', lambda b: 'head' if b in ('head', 'jaw') else 'torso' if b in ('body', 'neck', 'rump') else b[-2:] if b[:4] != 'tail' else 'tail')

# ── What is ever seen of it ─────────────────────────────────────────────────
AT = {}
for name, parent, p in BONES:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(p)


def posed(**r):
    M = {}
    for name, parent, p in BONES:
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ trs(p, r.get(name, (0, 0, 0)))
    return {n: M[n] @ AT[n].inverted() for n in M}


def legs(f, h, s=1):
    out = {}
    for t, q in (('L', 1), ('R', s)):
        out |= {f'thighF{t}': (f[0] * q, 0, 0), f'shinF{t}': (f[1], 0, 0), f'pawF{t}': (f[2], 0, 0), f'thighH{t}': (h[0] * q, 0, 0), f'shinH{t}': (h[1], 0, 0), f'hockH{t}': (h[2], 0, 0), f'pawH{t}': (h[3], 0, 0)}
    return out


SEEN = [
    posed(jaw=(0.15, 0, 0), tail0=(0.4, 0, 0), tail1=(-0.2, 0, 0), tail2=(-0.2, 0, 0)),
    posed(neck=(-0.5, 0.2, 0), head=(-0.5, 0, 0), jaw=(0.75, 0, 0), tail0=(0.9, 0.3, 0), tail1=(-0.3, 0.2, 0), rump=(0.3, 0.1, 0), **legs((0.7, -1.0, 0.6), (-0.7, 1.0, -0.6, 0.4), -0.6)),
    posed(neck=(0.2, -0.2, 0), head=(0.2, 0, 0), jaw=(0.7, 0, 0), tail0=(-0.3, -0.3, 0), rump=(-0.3, -0.1, 0), **legs((-1.1, 0.5, 0.6), (0.7, -0.5, 0.5, 0.6)))
]
UNDER, LOW = -35.0, 0.02
