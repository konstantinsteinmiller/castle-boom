"""
The Crimson, the foreign red hero of the Wake-Up Call's window show (roadmap
#3d-reddish-hero), sculpted after the one drawn in code (src/game/models/
rival.ts): Flux grown up. Flux's own head in crimson with teal eyes, a brow
that means it, a swept white crest and a green gem; a V of armour with the hex
reactor, blades on his shoulders, a long golden mane, finned thrusters, high
flared boots, the cannon on his right arm (+X as authored), a shield on his left.

Same skeleton as the drawn one (plus a bone under each shoulder plate), so the
same poses move him. Run like the Masters' scripts: `KIT` the folder; builds
the scene "Crimson"; `export_sculpt.py` takes its ORDER, EXTRA, THICK, FINE.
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
from master_parts import coat, merge, moved, spline, foot_cut, Skin, path, tube_on, tube, box  # noqa: E402
from android_parts import *  # noqa: E402,F403

# src/game/models/rivalBones.ts
BONES = [
    ('hips', None, (0, 1.08, 0)), ('spine', 'hips', (0, 0.1, 0)), ('chest', 'spine', (0, 0.2, 0)), ('neck', 'chest', (0, 0.28, 0)), ('head', 'neck', (0, 0.04, 0)),
    ('tail0', 'neck', (0, 0.24, -0.2)), ('tail1', 'tail0', (0, -0.2, -0.02)), ('tail2', 'tail1', (0, -0.2, -0.01)), ('tail3', 'tail2', (0, -0.19, 0)),
    ('pack', 'chest', (0, 0.13, -0.19)), ('flameL', 'pack', (-0.085, -0.15, -0.03)), ('flameR', 'pack', (0.085, -0.15, -0.03)),
    ('shoulderL', 'chest', (-0.33, 0.19, 0)), ('elbowL', 'shoulderL', (0, -0.29, 0)), ('ward', 'elbowL', (0, -0.26, 0.02)),
    ('shoulderR', 'chest', (0.33, 0.19, 0)), ('elbowR', 'shoulderR', (0, -0.29, 0)), ('muzzle', 'elbowR', (0.035, -0.56, 0)),
    ('hipL', 'hips', (-0.135, -0.07, 0)), ('kneeL', 'hipL', (-0.008, -0.45, 0)), ('ankleL', 'kneeL', (0, -0.44, 0)),
    ('hipR', 'hips', (0.135, -0.07, 0)), ('kneeR', 'hipR', (0.008, -0.45, 0)), ('ankleR', 'kneeR', (0, -0.44, 0)),
    ('padL', 'chest', (-0.33, 0.19, 0)), ('padR', 'chest', (0.33, 0.19, 0))
]
ORDER = [b[0] for b in BONES]
THICK = 0.0135
FINE = 'zzz'
EXTRA = {'height': [2.05], 'mirror': [1], 'gloss': [1]}

P = []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.002)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

def red(y0, y1, **k):
    return gloss(coat('#f0323c', '#cf1b29', '#7c0a1a', y0, y1, edge='#ff9d8a', edge_k=0.55, crease='#2c0410', **k), '#ffd9c8', 0.42, 0.86)


def wine(y0, y1, **k):
    return coat('#a81426', '#7e0d1e', '#430611', y0, y1, edge='#e8505a', edge_k=0.5, crease='#1c020a', **k)


def white(y0, y1, **k):
    return coat('#ffffff', '#ece9f2', '#a9a6c0', y0, y1, edge='#ffffff', edge_k=0.6, crease='#3a3658', **k)


def gold(y0, y1, **k):
    return gloss(coat('#ffd75e', '#f5ab26', '#a35c10', y0, y1, edge='#fff3b8', edge_k=0.7, crease='#3e1c04', **k), '#fffbe0', 0.6, 0.82)


def dark(y0, y1, **k):
    return coat('#4b4d5c', '#2b2c38', '#13131b', y0, y1, edge='#8a8ca4', edge_k=0.5, crease='#050508', **k)


TEAL = [(0, '#f2ffff'), (0.45, '#8ff4ff'), (0.8, '#3fd9f2'), (1, '#1aa6c8')]
teal = flat('#5cf2ff')


def core(c, r):
    c = Vector(c)
    return lambda v, n, tag, ao, curv: ramp(TEAL, (v - c).length / r)


# ── Head: Flux's, two thirds of its size over an adult's shoulders ──────────
K = Skull((0, 0.226, 0), (0.216, 0.226, 0.226))
HK = 0.65
RED = red(0.0, 0.46)
android_head(add, K, HK, dict(
    glass='#0a1220', shell=RED, jaw=wine(-0.02, 0.24), mask=red(-0.02, 0.17), ear=RED,
    band=('#07060c', '#1d1c28', '#a09cb4', '#6a6678'),
    lens=[(0, '#ffffff'), (0.34, '#f2ffff'), (0.46, '#a8fff4'), (0.62, '#4ff0e0'), (0.8, '#1fd8d0'), (0.94, '#10b4c4'), (1, '#0e9ab4')],
    halo=[(0, '#0b6f86'), (0.66, '#0b5f74'), (0.76, '#0a475a'), (0.88, '#0b2433'), (1, '#0a1220')],
    band_h=0.036, vee=0.17, brow=0.10, detail=0.86, slant=0.20, lid=0.60, chin=0.26, flare=0.85, eye_el=-0.45, split=0.40))


def fin(rows, side, segs=8):
    """A blade: rows of (point, half chord, half thickness), chord along `side`."""
    R = []
    for i, (p, w, t, *s) in enumerate(rows):
        p = Vector(p)
        a, b = Vector(rows[max(0, i - 1)][0]), Vector(rows[min(len(rows) - 1, i + 1)][0])
        up = (b - a).normalized()
        x = Vector(s[0] if s else side)
        x = (x - up * x.dot(up)).normalized()
        o = up.cross(x)
        # A lens with a sharp leading and trailing edge
        R.append([p + x * w * q + o * t * r for q, r in ((-1, 0), (-0.55, 0.8), (0.05, 1), (0.6, 0.7), (1, 0), (0.6, -0.7), (0.05, -1), (-0.55, -0.8))])
    return loft(R)


# The crest: a white keel from the brow back over the crown, gold under it
def crest(rows, name, paint, wide):
    R = []
    for i, (th, h, w) in enumerate(rows):
        q = Vector((0, math.sin(th), math.cos(th)))
        c = K.c + Vector((0, q.y * K.r.y, q.z * K.r.z))
        R.append([c + q * z + Vector((x * w, 0, 0)) for x, z in ((-1, -0.02), (-1, h * 0.35), (-0.45, h * 0.86), (0, h), (0.45, h * 0.86), (1, h * 0.35), (1, -0.02))])
    return add(name, 'head', loft(R), paint, sharp=30, hull=0.8)


crest([(0.56, 0.010, 0.024), (0.80, 0.026, 0.034), (1.15, 0.030, 0.036), (1.55, 0.030, 0.034), (1.95, 0.024, 0.028), (2.3, 0.010, 0.016)], 'crestbase', gold(0.30, 0.50), 1)
SW = [((0, 0.406, 0.170), 0.010, 0.012), ((0, 0.450, 0.108), 0.026, 0.017), ((0, 0.474, 0.020), 0.036, 0.019), ((0, 0.482, -0.080), 0.040, 0.017), ((0, 0.484, -0.180), 0.034, 0.013), ((0, 0.498, -0.270), 0.020, 0.008), ((0, 0.524, -0.350), 0.002, 0.001)]
add('crest', 'head', fin(SW, (0, 1, 0.2)), white(0.38, 0.58), sharp=34)
# The gem in its setting, and a gold chevron along the brow
G = K.frame(0, 0.50, 0.020)
add('setting', 'head', lathe([(0.0, -0.02), (0.052, -0.02), (0.056, 0.006), (0.046, 0.018), (0.036, 0.014), (0.0, 0.012)], 6, 0.003, 1), gold(0.28, 0.42), hull=1).xf(G @ trs(r=(math.pi / 2, 0, 0), s=(0.92, 1, 1.18)))
add('gem', 'head', lathe([(0.036, 0.010), (0.030, 0.026), (0.014, 0.034), (0.0, 0.035)], 6, 0, cap=False),
    lambda v, n, tag, ao, curv: ramp([(0, '#0fb870'), (0.5, '#35ffa2'), (1, '#e6fff2')], 0.5 + 0.5 * (n.y * 0.7 - n.x * 0.5)), glow=True, outline=False, sharp=10).xf(G @ trs(r=(math.pi / 2, 0, 0), s=(0.92, 1, 1.18)))


def head_sides(sd, t):
    # The chevron: gold, from the gem's foot out and up over the band
    def at(u, v):
        az = 0.17 + 0.62 * u
        lo = BAND_HI + 0.10 * max(0, 1 - az / 0.7) + 0.045 + 0.26 * u
        return sd * az, lo + (0.150 - 0.110 * u) * v
    add(f'chevron{t}', 'head', K.wrap(at, 4, 1, 0.020, bu=0.06, bv=0.20, sink=0.004), gold(0.26, 0.36), hull=0.8)
    # Blades off the ears, white over gold, swept up and back
    o = Vector((sd * 0.222, 0.236, -0.036))
    add(f'blade{t}', 'head', fin([(o + Vector((sd * 0.006, -0.040, 0.030)), 0.026, 0.012), (o + Vector((sd * 0.018, 0.024, -0.010)), 0.044, 0.016), (o + Vector((sd * 0.038, 0.098, -0.080)), 0.038, 0.013), (o + Vector((sd * 0.066, 0.196, -0.190)), 0.002, 0.001)], (0, 0.5, 1)), white(0.2, 0.44), sharp=34)
    add(f'bladelow{t}', 'head', fin([(o + Vector((sd * 0.004, -0.030, -0.020)), 0.022, 0.010), (o + Vector((sd * 0.018, 0.004, -0.076)), 0.030, 0.011), (o + Vector((sd * 0.040, 0.050, -0.180)), 0.001, 0.001)], (0, 1, 0.4)), gold(0.18, 0.32), sharp=34)
    m = K.frame(sd * (math.pi / 2 + 0.22), 0.03, 0.0) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    add(f'earlight{t}', 'head', lathe([(0.020, 0.054), (0.017, 0.0625), (0.0, 0.064)], 10, 0, cap=False), teal, glow=True, outline=False).xf(m)


both(head_sides)
add('neckcore', 'neck', lathe([(0.062, -0.05), (0.056, -0.02), (0.060, -0.010), (0.054, 0.004), (0.058, 0.014), (0.052, 0.028), (0.056, 0.040), (0.052, 0.075)], 12, 0, cap=False), dark(-0.05, 0.08), outline=False)

# ── The mane ────────────────────────────────────────────────────────────────

HAIR = [(0, '#e08a20'), (0.25, '#ffb636'), (0.55, '#ffd552'), (0.82, '#ffec9c'), (1, '#fffbe0')]


def lock(base, down, side, length, width, bend=0.0, flick=0.0, thick=0.42, rings=6):
    """A lock of hair: a keel down its middle, thin at its edges, drawn to a
    point; it bows by `bend` and flicks out at the tip. Tag: how lit."""
    b, d, s = Vector(base), Vector(down).normalized(), Vector(side)
    s = (s - d * s.dot(d)).normalized()
    o = s.cross(d)
    R, T = [], []
    for i in range(rings + 1):
        u = i / rings
        w = width * (0.62 + 1.25 * u - 0.55 * u * u) * (1 - u) ** 0.62 * 1.08 if i < rings else width * 0.012
        c = b + d * length * u + s * length * (bend * math.sin(math.pi * u) + flick * u ** 3) + o * length * 0.05 * math.sin(math.pi * u)
        for x, y, l in ((-1, 0, 0.30), (-0.52, 0.70, 0.62), (-0.05, 1.0, 1.0), (0.50, 0.66, 0.50), (1, 0, 0.22), (0.40, -0.75, 0.15), (-0.40, -0.75, 0.15)):
            R.append(c + s * w * x + o * w * thick * y)
            T.append(max(0, min(1, l * (0.62 + 0.42 * math.sin(math.pi * min(1, u * 1.25))) + (0.18 if u < 0.12 else 0))))
    V, F = loft([R[i:i + 7] for i in range(0, len(R), 7)])
    return V, F, T + [0.2, 0.6]


def hair(v, n, tag, ao, curv):
    return mix(ramp(HAIR, tag), rgb('#8a4412'), (1 - ao) ** 1.4 * 0.55)


# (their outer side looks back, −Z: `side` runs from his left to his right)
def mane(bone, locks):
    for i, (x, z, w, l, lean, bend, flick) in enumerate(locks):
        add(f'{bone}{i}', bone, lock((x, 0.035, z), (lean, -1, 0.02), (-1, 0, 0), l, w, bend, flick), hair, sharp=44, hull=0.75)


add('clasp', 'tail0', lathe([(0.040, -0.030), (0.066, -0.030), (0.076, -0.014), (0.076, 0.014), (0.066, 0.030), (0.040, 0.030)], 14, 0, sz=0.78, cap=False), gold(-0.03, 0.03), hull=0.8).xf(trs((0, 0.030, 0.0), (-0.55, 0, 0)))
add('claspgem', 'tail0', ellipsoid(0.020, 0.024, 0.012, 10, 5), flat('#35ffa2'), glow=True, outline=False).xf(trs((0, 0.000, -0.062), (-0.55, 0, 0)))
mane('tail0', [(0.0, -0.030, 0.072, 0.34, 0.0, 0.02, 0.0), (-0.058, -0.004, 0.052, 0.34, -0.20, -0.05, 0.10), (0.058, -0.004, 0.052, 0.33, 0.22, 0.05, -0.12), (-0.028, 0.026, 0.050, 0.30, -0.05, 0, 0), (0.030, 0.026, 0.050, 0.30, 0.05, 0, 0)])
mane('tail1', [(0.012, -0.034, 0.078, 0.35, 0.02, -0.03, 0.03), (-0.066, -0.010, 0.056, 0.36, -0.22, -0.05, 0.14), (0.070, -0.008, 0.056, 0.37, 0.20, 0.06, -0.12), (-0.02, 0.022, 0.060, 0.32, -0.02, 0, 0)])
mane('tail2', [(-0.010, -0.032, 0.074, 0.36, -0.03, 0.04, -0.05), (-0.060, -0.004, 0.052, 0.38, -0.20, -0.05, 0.16), (0.058, -0.008, 0.052, 0.36, 0.22, 0.06, -0.16), (0.02, 0.020, 0.054, 0.32, 0.02, 0, 0)])
mane('tail3', [(0.0, -0.024, 0.062, 0.42, 0.0, -0.05, 0.10), (-0.044, -0.002, 0.042, 0.34, -0.18, -0.06, 0.20), (0.044, -0.004, 0.042, 0.37, 0.18, 0.06, -0.18), (0.0, 0.016, 0.044, 0.31, 0.0, 0.03, 0)])

# ── Torso: a dark suit under a V of armour ──────────────────────────────────
T = [(-0.130, 0.098, 0.080, 0.0), (-0.090, 0.106, 0.086, 0.002), (-0.040, 0.126, 0.098, 0.006), (0.020, 0.160, 0.116, 0.010), (0.080, 0.192, 0.130, 0.012),
     (0.140, 0.212, 0.134, 0.008), (0.190, 0.206, 0.122, 0.0), (0.232, 0.150, 0.094, -0.006), (0.262, 0.082, 0.066, -0.008)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.4, 20) for y, rx, rz, cz in T]), dark(-0.13, 0.2), sharp=60)
BODY = Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.4, 96) for y, rx, rz, cz in spline(T)]), None)
front = onto(BODY, fallback=0.05)
TB = Skin(BODY).back
rear = lambda x, y: -(TB(x, y)[0].z if abs(x) < 0.2 else -0.05)  # noqa: E731
f_ = lambda sd, o: curve([(sd * q[0], *q[1:]) for q in o], 0.040)  # noqa: E731


def flipped(geo):
    """A plate laid on the front, turned to lie on the back."""
    return moved(geo, Matrix.Rotation(math.pi, 4, 'Y'))


def breast(sd, t):
    # The breastplate: folded along a line from the reactor to the armpit
    keel = lambda x, y: front(x, y) + 0.006 + 0.020 * max(0, 1 - abs((y - 0.100 - 0.25 * (abs(x) - 0.06)) / 0.09))  # noqa: E731
    add(f'breast{t}', 'chest', plate(f_(sd, [(0.018, 0.206), (0.090, 0.226), (0.170, 0.204), (0.208, 0.150), (0.204, 0.080), (0.160, 0.030, 's'), (0.098, 0.004), (0.060, 0.012), (0.086, 0.062), (0.070, 0.128), (0.018, 0.158)]), keel, h=0.020, depth=0.03, bevel=0.008, grid=0.036), red(0.0, 0.22), sharp=26, hull=0.7)
    # A white wing over it, out from the reactor
    add(f'wing{t}', 'chest', plate(f_(sd, [(0.066, 0.140), (0.108, 0.168), (0.200, 0.196), (0.176, 0.160), (0.128, 0.128), (0.080, 0.108)]), keel, h=0.034, depth=0.02, bevel=0.006, grid=0.0), white(0.10, 0.20), sharp=26, hull=0.7)
    # Gold under it, down to the waist; a lame of dark red below
    add(f'rib{t}', 'chest', plate(f_(sd, [(0.034, 0.030), (0.060, 0.012), (0.110, -0.004), (0.156, 0.014), (0.128, -0.026), (0.078, -0.034), (0.034, -0.006)]), front, h=0.018, depth=0.02, bevel=0.006, grid=0), gold(-0.04, 0.03), sharp=26, hull=0.7)
    add(f'lame{t}', 'chest', plate(f_(sd, [(0.012, -0.034), (0.074, -0.042), (0.120, -0.036), (0.104, -0.080), (0.060, -0.090), (0.012, -0.076)]), front, h=0.013, depth=0.02, bevel=0.005, grid=0), wine(-0.10, -0.02), sharp=26, hull=0.6)
    # His back: a red plate each side of the pack
    add(f'scapula{t}', 'chest', flipped(plate(f_(-sd, [(0.012, 0.212), (0.090, 0.222), (0.172, 0.196), (0.200, 0.130), (0.176, 0.050), (0.110, -0.010), (0.040, -0.040), (0.012, -0.040)]), rear, h=0.018, depth=0.02, bevel=0.007, grid=0.06)), red(-0.04, 0.22), sharp=30, hull=0.6)


both(breast)
H = Matrix.Translation((0, 0.092, front(0, 0.092)))
add('socket', 'chest', hex_ring(0.052, 0.078, -0.02, 0.040), gold(0.02, 0.17), sharp=20, outline=False).xf(H)
add('well', 'chest', hex_slab(0.056, -0.01, 0.020), flat('#0a0d18'), outline=False, sharp=20).xf(H)
add('reactor', 'chest', hex_slab(0.044, 0.016, 0.034, 0.008), core(H @ Vector((0, 0, 0.034)), 0.050), glow=True, outline=False, sharp=20).xf(H)
add('collar', 'chest', lathe([(0.066, 0.222), (0.116, 0.222), (0.124, 0.240), (0.106, 0.276), (0.100, 0.292), (0.088, 0.292), (0.070, 0.262)], 18, 0, sz=0.92, cap=False), white(0.21, 0.30), sharp=36, hull=0.7).xf(trs((0, 0.0, -0.008), (0.05, 0, 0)))
add('collarrim', 'chest', lathe([(0.108, 0.208), (0.134, 0.212), (0.134, 0.228), (0.108, 0.232)], 18, 0, sz=0.90, cap=False), gold(0.20, 0.24), outline=False).xf(trs((0, 0.0, -0.008), (0.05, 0, 0)))

# The waist: a segmented midriff
W = [(-0.11, 0.112, 0.090, 0, 0), (-0.05, 0.108, 0.088, 0, 0), (0.02, 0.102, 0.084, 0, 0), (0.09, 0.106, 0.088, 0, 0.002), (0.13, 0.110, 0.090, 0, 0.004)]
add('waist', 'spine', along(W, 14, 2.4), dark(-0.1, 0.13), sharp=60, outline=False)
for i, (y, r) in enumerate(((-0.022, 0.112), (0.034, 0.109), (0.090, 0.113))):
    add(f'band{i}', 'spine', lathe([(0.092, y - 0.022), (r, y - 0.020), (r + 0.004, y - 0.006), (r, y + 0.018), (0.092, y + 0.022)], 18, 0, sz=0.86, n=2.3, cap=False), dark(y - 0.03, y + 0.02), sharp=36, hull=0.5)

# ── Pelvis ──────────────────────────────────────────────────────────────────
PV = [(-0.128, 0.050, 0.060, 0, -0.004), (-0.098, 0.090, 0.090, 0, -0.004), (-0.050, 0.150, 0.116, 0, 0), (0.0, 0.168, 0.122, 0, 0), (0.040, 0.146, 0.110, 0, 0), (0.056, 0.120, 0.094, 0, 0)]
add('pelvis', 'hips', along(PV, 18, 2.4), red(-0.13, 0.06), sharp=60)
add('belt', 'hips', lathe([(0.110, 0.030), (0.158, 0.030), (0.166, 0.040), (0.166, 0.062), (0.154, 0.072), (0.110, 0.072)], 20, 0, sz=0.78, n=2.3, cap=False), gold(0.03, 0.07), sharp=30, hull=0.7)
B_ = Matrix.Translation((0, 0.050, 0.128))
add('buckle', 'hips', hex_ring(0.024, 0.044, -0.02, 0.018), white(0.0, 0.1), sharp=20, outline=False).xf(B_)
add('bucklelight', 'hips', hex_slab(0.028, -0.01, 0.010), core(B_ @ Vector((0, 0, 0.01)), 0.034), glow=True, outline=False, sharp=20).xf(B_)
# The tasset: a white blade down the front, a red one behind
tz = lambda x, y: 0.120 - 0.30 * abs(x) + 0.10 * (y + 0.05)  # noqa: E731
add('tasset', 'hips', plate(curve([(-0.050, 0.030), (0.050, 0.030), (0.056, -0.040), (0.030, -0.120), (0.0, -0.176), (-0.030, -0.120), (-0.056, -0.040)], 0.05), tz, h=0.014, depth=0.012, bevel=0.006, grid=0.0, back=True), white(-0.18, 0.03), sharp=20, hull=0.9)
add('tassetline', 'hips', plate(curve([(-0.013, 0.008), (0.013, 0.008), (0.012, -0.070), (0.0, -0.116), (-0.012, -0.070)], 0.05), tz, h=0.018, depth=0.0, bevel=0.002, grid=0), gold(-0.12, 0.01), outline=False)
add('rearplate', 'hips', flipped(plate(curve([(-0.066, 0.030), (0.066, 0.030), (0.070, -0.050), (0.0, -0.140), (-0.070, -0.050)], 0.06), lambda x, y: 0.122 - 0.25 * abs(x) + 0.05 * y, h=0.012, depth=0.012, bevel=0.006, grid=0, back=True)), wine(-0.14, 0.03), sharp=20, hull=0.9)


def skirt(sd, t):
    # Plates over the hips, flaring out
    m = trs((sd * 0.150, 0.020, -0.004), (0, sd * math.pi / 2, 0))
    s = lambda x, y: 0.016 - 1.2 * x * x - 0.26 * min(0, y)  # noqa: E731
    add(f'skirt{t}', 'hips', plate(curve([(-0.076, 0.022), (0.076, 0.022), (0.092, -0.050), (0.062, -0.110), (0.0, -0.150), (-0.070, -0.104), (-0.092, -0.050)], 0.05), s, h=0.014, depth=0.010, bevel=0.007, grid=0.05, back=True), red(-0.16, 0.03), sharp=26, hull=0.9).xf(m)
    add(f'skirtline{t}', 'hips', plate(curve([(-0.030, 0.006), (0.030, 0.006), (0.026, -0.060), (0.0, -0.112), (-0.026, -0.060)], 0.05), s, h=0.021, depth=0.0, bevel=0.004, grid=0), gold(-0.12, 0.01), sharp=26, hull=0.8).xf(m)


both(skirt)

# ── The thruster pack ───────────────────────────────────────────────────────
add('pack', 'pack', loft([ring(y, rx, rz, cz, 3.2, 14) for y, rx, rz, cz in ((-0.128, 0.060, 0.040, 0.01), (-0.112, 0.110, 0.062, 0.004), (-0.02, 0.138, 0.074, 0.0), (0.070, 0.128, 0.070, 0.0), (0.112, 0.090, 0.050, 0.01), (0.122, 0.050, 0.03, 0.014))]), wine(-0.13, 0.13), sharp=34)
add('packspine', 'pack', plate(curve([(-0.034, 0.090), (0.034, 0.090), (0.044, 0.0), (0.0, -0.090), (-0.044, 0.0)], 0.06), lambda x, y: 0.064 - 0.35 * abs(x), h=0.018, depth=0.02, bevel=0.007, grid=0), white(-0.09, 0.09), sharp=20).xf(trs(r=(0, math.pi, 0)))
add('packlight', 'pack', rbox(0.018, 0.060, 0.02, 0.006, 1), teal, glow=True, outline=False).xf(trs((0, 0.018, -0.076)))


def jet(sd, t):
    add(f'nozzle{t}', 'pack', lathe([(0.0, -0.02), (0.034, -0.020), (0.036, -0.006), (0.036, 0.010), (0.050, 0.060), (0.046, 0.074), (0.030, 0.082), (0.0, 0.082)][::1], 14, 0.004, 1), gold(-0.16, -0.05)).xf(trs((sd * 0.085, -0.072, -0.030), (math.pi, 0, 0)))
    add(f'nozzlein{t}', 'pack', lathe([(0.0, 0.0), (0.038, 0.0), (0.038, 0.004), (0.0, 0.004)], 12, 0), flat('#ff8a2a'), glow=True, outline=False).xf(trs((sd * 0.085, -0.1565, -0.030)))
    # Two swept wings each side
    o = Vector((sd * 0.105, 0.020, -0.045))
    add(f'finhi{t}', 'pack', fin([(o, 0.052, 0.014), (o + Vector((sd * 0.075, 0.075, -0.035)), 0.060, 0.013), (o + Vector((sd * 0.170, 0.180, -0.090)), 0.044, 0.009), (o + Vector((sd * 0.262, 0.318, -0.160)), 0.002, 0.001)], (sd * 0.4, -1, 0.25)), white(0.0, 0.36), sharp=34)
    add(f'finlo{t}', 'pack', fin([(o + Vector((0, -0.055, 0)), 0.042, 0.012), (o + Vector((sd * 0.090, -0.040, -0.050)), 0.046, 0.011), (o + Vector((sd * 0.250, 0.030, -0.140)), 0.002, 0.001)], (sd * 0.1, -1, 0.2)), red(-0.10, 0.06), sharp=34)
    add(f'fingold{t}', 'pack', fin([(o + Vector((sd * 0.03, 0.040, -0.028)), 0.020, 0.018), (o + Vector((sd * 0.095, 0.118, -0.060)), 0.022, 0.017), (o + Vector((sd * 0.170, 0.226, -0.106)), 0.002, 0.004)], (sd * 0.4, -1, 0.25)), gold(0.04, 0.26), outline=False)
    for i, (r, l) in enumerate(((0.046, 0.36),)):
        R = [ring(-l * u, r * w, r * w, 0.012 * i, segs=8) for u, w in ((0.0, 0.75), (0.16, 1.0), (0.45, 0.72), (0.78, 0.30), (1.0, 0.02))]
        add(f'flame{i}{t}', f'flame{t}', loft(R), lambda v, n, tag, ao, curv: ramp([(0, '#fffbe4'), (0.25, '#ffe58c'), (0.5, '#ffb040'), (1, '#ff5a1c')], -v.y / 0.36), glow=True, outline=False)


both(jet)


# ── Shoulders ───────────────────────────────────────────────────────────────

def slab(rows, segs=14, n=3.2):
    """Armour lofted along x: rows of (x, y low, y high, half depth, z middle)."""
    R = []
    for x, y0, y1, hz, cz in rows:
        out = []
        for j in range(segs):
            z, y = sup(TAU * (j + 0.5) / segs, hz, (y1 - y0) / 2, n)
            out.append((x, (y0 + y1) / 2 + y, cz + z))
        R.append(out)
    return loft(R)


def shoulder(sd, t):
    m = trs(s=(sd, 1, 1))
    # The plate: a shell over the joint, drawn up and out to a blade
    PAD = [(-0.104, 0.004, 0.052, 0.044, 0), (-0.080, -0.026, 0.088, 0.092, 0), (-0.020, -0.050, 0.122, 0.128, 0), (0.046, -0.064, 0.138, 0.134, -0.002), (0.104, -0.066, 0.144, 0.118, -0.006), (0.150, -0.044, 0.146, 0.084, -0.014), (0.180, 0.006, 0.150, 0.044, -0.024), (0.200, 0.062, 0.156, 0.022, -0.032), (0.216, 0.118, 0.166, 0.006, -0.038)]
    add(f'pad{t}', f'pad{t}', slab(PAD, 14, 2.6), red(-0.07, 0.15), sharp=46).xf(m)
    add(f'padrim{t}', f'pad{t}', slab([(-0.060, -0.052, -0.022, 0.100, 0), (0.000, -0.076, -0.040, 0.132, 0), (0.062, -0.088, -0.050, 0.135, 0), (0.112, -0.086, -0.046, 0.124, -0.006), (0.156, -0.066, -0.022, 0.088, -0.014), (0.182, -0.024, 0.010, 0.046, -0.024)], 12, 3.2), gold(-0.09, -0.02), sharp=36, hull=0.7).xf(m)
    add(f'padblade{t}', f'pad{t}', fin([(Vector((sd * 0.020, 0.108, -0.004)), 0.066, 0.022), (Vector((sd * 0.100, 0.146, -0.014)), 0.078, 0.022), (Vector((sd * 0.180, 0.200, -0.034)), 0.056, 0.016), (Vector((sd * 0.256, 0.318, -0.072)), 0.002, 0.001)], (0, 0.15, 1)), white(0.08, 0.29), sharp=34)
    add(f'padlow{t}', f'pad{t}', fin([(Vector((sd * 0.140, 0.020, -0.012)), 0.056, 0.022), (Vector((sd * 0.204, 0.056, -0.026)), 0.044, 0.015), (Vector((sd * 0.286, 0.136, -0.052)), 0.002, 0.001)], (0, 0.1, 1)), red(0.0, 0.12), sharp=34)
    # A light set in front and behind
    for q, z in ((0, 0.122), (1, -0.122)):
        g = trs((sd * 0.044, 0.034, z * 0.985), (0 if q == 0 else math.pi, 0, 0))
        add(f'padring{q}{t}', f'pad{t}', lathe([(0.0, -0.01), (0.036, -0.01), (0.036, 0.008), (0.028, 0.014), (0.0, 0.014)], 12, 0), gold(-9, 9), outline=False).xf(g @ trs(r=(math.pi / 2, 0, 0)))
        add(f'padlight{q}{t}', f'pad{t}', lathe([(0.025, 0.012), (0.020, 0.020), (0.0, 0.022)], 12, 0, cap=False), teal, glow=True, outline=False).xf(g @ trs(r=(math.pi / 2, 0, 0)))
    # The arm under it
    add(f'ball{t}', f'shoulder{t}', ellipsoid(0.072, 0.072, 0.072, 12, 7), dark(-0.07, 0.07), outline=False)
    A = [(-0.300, 0.036, 0.038, 0, 0), (-0.262, 0.046, 0.048, 0, 0), (-0.200, 0.060, 0.062, 0, 0), (-0.130, 0.064, 0.066, 0, 0), (-0.060, 0.056, 0.058, 0, 0), (-0.02, 0.05, 0.05, 0, 0)]
    add(f'arm{t}', f'shoulder{t}', along(A, 12, 2.2), dark(-0.3, 0.0), sharp=60)
    add(f'armplate{t}', f'shoulder{t}', shell_on(A, sd * math.pi / 2 - 1.05, sd * math.pi / 2 + 1.05, -0.235, -0.110, h=0.014, nu=4, nv=1, n=2.2, edge=lambda u: (-0.215 - 0.030 * math.sin(math.pi * u), -0.10)), red(-0.24, -0.10), sharp=30, hull=0.7)
    add(f'elbowball{t}', f'elbow{t}', ellipsoid(0.062, 0.060, 0.063, 12, 7), dark(-0.06, 0.06))
    add(f'elbowcap{t}', f'elbow{t}', lathe([(0.0, 0.0), (0.040, 0.0), (0.038, 0.018), (0.022, 0.026), (0.0, 0.026)], 12, 0), gold(-9, 9), hull=0.8).xf(trs((sd * 0.044, 0, 0), (0, 0, -sd * math.pi / 2)))


both(shoulder)

# ── His left: a gauntlet with the shield's emitter ──────────────────────────
GA = [(-0.284, 0.082, 0.082, 0, 0), (-0.262, 0.094, 0.094, 0, 0), (-0.200, 0.088, 0.088, 0, 0), (-0.120, 0.072, 0.072, 0, 0), (-0.066, 0.062, 0.062, 0, 0), (-0.046, 0.050, 0.050, 0, 0)]
add('gauntlet', 'elbowL', along(GA, 16, 2.4), red(-0.29, -0.04), sharp=50)
add('cuff', 'elbowL', lathe([(0.060, -0.300), (0.090, -0.300), (0.103, -0.288), (0.103, -0.262), (0.092, -0.252), (0.060, -0.252)], 16, 0, n=2.4, cap=False), gold(-0.30, -0.25), sharp=30, hull=0.8)
add('cufftop', 'elbowL', lathe([(0.045, -0.078), (0.068, -0.078), (0.074, -0.062), (0.066, -0.046), (0.045, -0.046)], 14, 0, n=2.4, cap=False), white(-0.08, -0.04), sharp=30, hull=0.7)
add('emitterbase', 'elbowL', shell_on(GA, -math.pi / 2 - 0.85, -math.pi / 2 + 0.85, -0.25, -0.09, h=0.024, nu=3, nv=2, n=2.4, edge=lambda u: (-0.180 - 0.070 * math.sin(math.pi * u), -0.115 + 0.040 * math.sin(math.pi * u))), white(-0.26, -0.08), sharp=26)
add('emitter', 'elbowL', lathe([(0.0, -0.01), (0.034, -0.01), (0.032, 0.008), (0.018, 0.016), (0.0, 0.017)], 6, 0, sz=1.35), core((-0.12, -0.160, 0), 0.05), glow=True, outline=False, sharp=20).xf(trs((-0.106, -0.168, 0), (0, 0, math.pi / 2 - 0.12)))
fist(add, 'elbowL', 'L', dark(-0.44, -0.30), dy=-0.13, k=1.0)

# ── His right: the cannon ───────────────────────────────────────────────────
C = Matrix.Translation((0.035, -0.54, 0))
c_ = lambda prof, segs=20, bev=0.004, **k: lathe(prof, segs, bev, 1, **k)  # noqa: E731
add('gunbody', 'elbowR', c_([(0.050, 0.500), (0.086, 0.486), (0.112, 0.440), (0.128, 0.370), (0.136, 0.290), (0.050, 0.290)][::-1], 22), red(0.25, 0.5)).xf(C)
add('gunneck', 'elbowR', c_([(0.050, 0.262), (0.122, 0.262), (0.122, 0.300), (0.050, 0.300)], 20, 0), flat('#15151e'), outline=False).xf(C)
add('gundrum', 'elbowR', c_([(0.070, 0.120), (0.140, 0.120), (0.148, 0.150), (0.148, 0.236), (0.138, 0.268), (0.070, 0.268)], 22, 0.006), red(0.10, 0.27)).xf(C)
add('gunring', 'elbowR', c_([(0.080, 0.086), (0.148, 0.086), (0.158, 0.098), (0.158, 0.120), (0.146, 0.132), (0.080, 0.132)], 22), gold(0.08, 0.13)).xf(C)
add('gunmouth', 'elbowR', c_([(0.076, 0.004), (0.088, -0.006), (0.118, -0.006), (0.130, 0.006), (0.138, 0.090), (0.080, 0.096), (0.076, 0.060), (0.076, 0.004)], 22, cap=False), dark(0.0, 0.1), sharp=34).xf(C)
add('gunlip', 'elbowR', c_([(0.084, -0.008), (0.090, -0.016), (0.108, -0.016), (0.114, -0.008), (0.108, 0.002), (0.090, 0.002)], 22, 0, cap=False), teal, glow=True, outline=False).xf(C)
add('gunbore', 'elbowR', lathe([(0.079, 0.012), (0.074, 0.056), (0.0, 0.064)], 18, 0, cap=False), lambda v, n, tag, ao, curv: ramp([(0, '#eaffff'), (0.4, '#7df3ff'), (1, '#127ea6')], math.hypot(v.x - 0.0, v.z) / 0.08), glow=True, outline=False).xf(C)
P[-1].hub = Vector((0.035, 9.0, 0))
add('gunband', 'elbowR', c_([(0.090, 0.396), (0.124, 0.396), (0.128, 0.404), (0.122, 0.424), (0.112, 0.428), (0.090, 0.428)], 20, 0), white(0.38, 0.44), hull=0.7).xf(C)


def gun_side(sd, t):
    o = C @ trs(r=(0, 0, 0))
    # A gold fin along each flank, a slot of light in front of it
    add(f'gunfin{t}', 'elbowR', moved(fin([((0, 0.080, sd * 0.140), 0.020, 0.010), ((0, 0.180, sd * 0.158), 0.034, 0.012), ((0, 0.330, sd * 0.160), 0.034, 0.011), ((0, 0.520, sd * 0.196), 0.002, 0.001)], (0, 0, sd)), o), gold(0.05, 0.5), sharp=34)
    for a in (0.55, math.pi - 0.55):
        q = Matrix.Rotation(sd * a, 4, 'Y')
        add(f'gunslot{t}{int(a * 10)}', 'elbowR', moved(rbox(0.026, 0.066, 0.016, 0.006, 1), C @ q @ Matrix.Translation((0, 0.194, 0.1455))), teal, glow=True, outline=False)


both(gun_side)
add('gunsight', 'elbowR', moved(plate(curve([(-0.030, 0.0), (0.030, 0.0), (0.038, 0.10), (0.0, 0.160), (-0.038, 0.10)], 0.06), lambda x, y: 0.0 - 0.3 * abs(x), h=0.020, depth=0.02, bevel=0.006, grid=0), C @ trs((0.128, 0.270, 0), (0, math.pi / 2, 0))), white(0.25, 0.45), sharp=20)


# ── Legs ────────────────────────────────────────────────────────────────────

def leg(sd, t):
    H_ = [(-0.450, 0.056, 0.060, 0, 0), (-0.390, 0.062, 0.068, 0, 0.004), (-0.280, 0.082, 0.090, 0, 0.008), (-0.160, 0.094, 0.102, sd * 0.004, 0.006), (-0.070, 0.092, 0.100, sd * 0.004, 0), (0.0, 0.070, 0.080, 0, 0), (0.03, 0.05, 0.055, 0, 0)]
    add(f'thigh{t}', f'hip{t}', along(H_, 14, 2.3), dark(-0.45, 0.03), sharp=60)
    # The thigh's armour: a front that comes to a point over the knee, a white stripe down the outside
    add(f'cuisse{t}', f'hip{t}', shell_on(H_, -1.25, 1.25, -0.32, -0.08, h=0.018, nu=6, nv=3, n=2.3, edge=lambda u: (-0.250 - 0.100 * math.sin(math.pi * u) ** 1.5, -0.075)), red(-0.36, -0.07), sharp=34, hull=0.8)
    add(f'stripe{t}', f'hip{t}', shell_on(H_, sd * 1.00 - 0.28, sd * 1.00 + 0.28, -0.29, -0.09, h=0.027, nu=1, nv=2, n=2.3, edge=lambda u: (-0.240 - 0.050 * math.sin(math.pi * u), -0.098)), white(-0.3, -0.08), sharp=26, hull=0.8)
    add(f'ham{t}', f'hip{t}', shell_on(H_, math.pi - 1.0, math.pi + 1.0, -0.30, -0.10, h=0.014, nu=3, nv=2, n=2.3, edge=lambda u: (-0.24 - 0.06 * math.sin(math.pi * u), -0.10)), wine(-0.3, -0.1), sharp=30, hull=0.7)
    add(f'kneeball{t}', f'knee{t}', ellipsoid(0.066, 0.066, 0.068, 12, 7), dark(-0.07, 0.07))
    S = [(-0.436, 0.112, 0.118, 0, -0.004), (-0.410, 0.136, 0.142, 0, -0.004), (-0.360, 0.134, 0.142, 0, -0.004), (-0.280, 0.116, 0.126, 0, -0.004), (-0.180, 0.096, 0.110, 0, -0.004), (-0.100, 0.086, 0.098, 0, -0.002), (-0.060, 0.078, 0.086, 0, 0), (-0.045, 0.066, 0.070, 0, 0)]
    add(f'boot{t}', f'knee{t}', along(S, 18, 2.4), red(-0.44, -0.04), sharp=50)
    # The greave down its front, split by a gold line; the calf's fin
    add(f'greave{t}', f'knee{t}', shell_on(S, -0.62, 0.62, -0.36, -0.09, h=0.018, nu=2, nv=3, n=2.4, edge=lambda u: (-0.340 - 0.040 * math.sin(math.pi * u), -0.130 + 0.050 * math.sin(math.pi * u))), white(-0.4, -0.08), sharp=24, hull=0.8)
    add(f'greaveline{t}', f'knee{t}', shell_on(S, -0.17, 0.17, -0.34, -0.12, h=0.028, nu=1, nv=2, n=2.4, edge=lambda u: (-0.318 - 0.030 * math.sin(math.pi * u), -0.13)), red(-0.36, -0.1), sharp=24, hull=0.8)
    add(f'hem{t}', f'knee{t}', lathe([(0.095, -0.446), (0.132, -0.446), (0.148, -0.432), (0.147, -0.402), (0.137, -0.392), (0.095, -0.392)], 20, 0, sz=1.045, n=2.4, cap=False), gold(-0.45, -0.39), sharp=30, hull=0.8).xf(trs((0, 0, -0.004)))
    add(f'bootlight{t}', f'knee{t}', shell_on(S, sd * math.pi / 2 - 0.20, sd * math.pi / 2 + 0.20, -0.36, -0.20, h=0.012, nu=1, nv=2, n=2.4, bev=0.006), teal, glow=True, outline=False)
    add(f'bootframe{t}', f'knee{t}', shell_on(S, sd * math.pi / 2 - 0.36, sd * math.pi / 2 + 0.36, -0.385, -0.175, h=0.008, nu=1, nv=2, n=2.4), gold(-0.39, -0.17), hull=0.6)
    add(f'calf{t}', f'knee{t}', fin([(Vector((0, -0.330, -0.120)), 0.030, 0.014), (Vector((0, -0.220, -0.128)), 0.042, 0.015), (Vector((0, -0.110, -0.150)), 0.032, 0.011), (Vector((0, 0.030, -0.205)), 0.002, 0.001)], (0, 0.2, -1)), white(-0.34, 0.03), sharp=34)
    # The knee: a gold guard with a point, over the joint
    kz = lambda x, y: 0.076 - 0.55 * abs(x) + (0.10 * y if y > 0 else 0.16 * y)  # noqa: E731
    add(f'guard{t}', f'knee{t}', plate(curve([(0.0, 0.128), (0.044, 0.050), (0.066, -0.010), (0.044, -0.070), (0.0, -0.096), (-0.044, -0.070), (-0.066, -0.010), (-0.044, 0.050)], 0.05), kz, h=0.024, depth=0.02, bevel=0.007, grid=0.0, back=True), gold(-0.1, 0.12), sharp=22, hull=0.9)
    add(f'guardgem{t}', f'knee{t}', plate(curve([(0.0, 0.046), (0.020, 0.0), (0.0, -0.040), (-0.020, 0.0)], 0.05), kz, h=0.031, depth=0.0, bevel=0.003, grid=0), teal, glow=True, outline=False)
    # The foot: a sole, a red shoe that slopes to a white toe
    SOLE = [(-0.128, 0.070, -0.094, -0.120), (-0.112, 0.092, -0.090, -0.120), (0.0, 0.106, -0.090, -0.120), (0.110, 0.122, -0.090, -0.120), (0.200, 0.118, -0.090, -0.118), (0.252, 0.088, -0.092, -0.114), (0.272, 0.050, -0.096, -0.110)]
    add(f'sole{t}', f'ankle{t}', loft([foot_cut(z, rx, a, b, segs=12, n=3.5) for z, rx, a, b in SOLE]), dark(-0.12, -0.08), sharp=40, hull=0.8)
    SHOE = [(-0.118, 0.060, 0.000, -0.096), (-0.100, 0.088, 0.034, -0.098), (-0.030, 0.100, 0.052, -0.098), (0.050, 0.108, 0.036, -0.098), (0.120, 0.114, 0.002, -0.098), (0.190, 0.108, -0.030, -0.098), (0.236, 0.080, -0.052, -0.098), (0.256, 0.046, -0.068, -0.096)]
    add(f'shoe{t}', f'ankle{t}', loft([foot_cut(z, rx, a, b, segs=14) for z, rx, a, b in SHOE]), red(-0.1, 0.05), sharp=44)
    TOE = [(0.128, 0.060, 0.004, -0.060), (0.140, 0.112, 0.010, -0.092), (0.196, 0.112, -0.018, -0.092), (0.244, 0.084, -0.042, -0.092), (0.266, 0.048, -0.060, -0.090)]
    add(f'toe{t}', f'ankle{t}', loft([foot_cut(z, rx, a, b, segs=12) for z, rx, a, b in TOE]), white(-0.1, 0.01), sharp=36, hull=0.8)
    add(f'instep{t}', f'ankle{t}', plate(curve([(-0.030, 0.02), (0.030, 0.02), (0.046, -0.080), (0.0, -0.128), (-0.046, -0.080)], 0.06), lambda x, y: -0.25 * abs(x), h=0.014, depth=0.02, bevel=0.005, grid=0), gold(-0.02, 0.06), sharp=22, hull=0.8).xf(trs((0, 0.036, 0.042), (-math.pi / 2 + 0.40, 0, 0), (1, -1, 1)) if False else Matrix.Translation((0, 0.040, 0.040)) @ Matrix((( -1, 0, 0), (0, 0.42, 0.9075), (0, -0.9075, 0.42))).to_4x4())
    add(f'heel{t}', f'ankle{t}', fin([(Vector((0, -0.080, -0.100)), 0.030, 0.026), (Vector((0, -0.020, -0.126)), 0.034, 0.024), (Vector((0, 0.050, -0.166)), 0.002, 0.002)], (0, 0.2, -1)), gold(-0.09, 0.05), sharp=34, hull=0.8)


both(leg)

GROUP = {'neck': 'head', 'head': 'head', 'padL': 'torso', 'padR': 'torso', 'pack': 'torso', 'hips': 'torso', 'spine': 'torso', 'chest': 'torso'}
finish(P, BONES, 'Crimson', lambda b: 'mane' if b.startswith('tail') else GROUP.get(b, b))


# ── What is ever seen of him: standing, aiming, in a stride, at the parry ───

AT = {}
for name, parent, p in BONES:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(p)


def posed(**r):
    M = {}
    for name, parent, p in BONES:
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ trs(p, r.get(name, (0, 0, 0)))
    return {n: M[n] @ AT[n].inverted() for n in M}


SEEN = [
    posed(shoulderR=(-0.14, 0, 0.2), elbowR=(-0.34, 0, 0), shoulderL=(-0.08, 0, -0.22), elbowL=(-0.35, 0, 0), tail0=(0.35, 0, 0), kneeL=(0.1, 0, 0), kneeR=(0.1, 0, 0)),
    posed(shoulderR=(-1.57, 0.1, 0), padR=(-0.7, 0, 0), shoulderL=(0.7, 0, -0.7), padL=(0.3, 0, -0.3), elbowL=(-1.0, 0, 0), hipL=(-1.0, 0, 0), kneeL=(1.5, 0, 0), ankleL=(0.3, 0, 0), hipR=(0.5, 0, 0), kneeR=(0.5, 0, 0), ankleR=(0.3, 0, 0), neck=(0.3, 0, 0), tail0=(1.0, 0, 0.1), tail1=(0.4, 0, 0), tail2=(0.3, 0, 0), tail3=(0.3, 0, 0)),
    posed(shoulderR=(-2.85, 0, 0.18), padR=(-1.2, 0, 0.1), shoulderL=(-1.45, 0.5, 0.12), padL=(-0.6, 0, 0), elbowL=(-1.2, 0, 0), hipL=(0.6, 0, 0), kneeL=(1.2, 0, 0), hipR=(-1.2, 0, 0), kneeR=(1.6, 0, 0), neck=(-0.4, 0, 0), tail0=(0.0, 0, -0.1), tail1=(-0.2, 0, 0))
]
UNDER, LOW = -35.0, 0.02
