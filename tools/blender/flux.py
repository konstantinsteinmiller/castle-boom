"""
Flux, sculpted (roadmap #3d-flux): the one drawn in code (src/game/models/hero.ts),
shape for shape and number for number, because the owner likes that look; only
the ear pods sit where the first sculpt had them. Clean pearl, no added lines.
The fat pearl cannon is on his right arm (+X as authored).

Same skeleton as the drawn one, plus an ankle in each boot.
Colours that a kit repaints are slots, told by a piece's name: `main:`,
`accent:`, `buster:`, `core:`, `visor:` (hero.ts `HeroColors`); the rest stays.

Run like the Masters' scripts; builds the scene "Flux".

The weak device's Shade is packed from this scene too, to lite/shade.bin
(src/game/models/fluxPaint.ts mirrors its arm and adds the sabre):
    SKIP='gun|buster|core:plasma|sight|armR|domeseam|capline|ink|crease|knuckle|earcup|earcap|neck'
    LITE=0.10, LITE_HULL=0.22, FINE='eye|band'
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
from master_parts import coat, merge, moved, spline, foot_cut, Skin, path, tube_on, box  # noqa: E402
from android_parts import *  # noqa: E402,F403

# src/game/models/figureBones.ts
BONES = [
    ('hips', None, (0, 0.51, 0)), ('spine', 'hips', (0, 0.1, 0)), ('chest', 'spine', (0, 0.14, 0)), ('head', 'chest', (0, 0.21, 0)),
    ('shoulderL', 'chest', (-0.235, 0.07, 0)), ('elbowL', 'shoulderL', (0, -0.17, 0)),
    ('shoulderR', 'chest', (0.235, 0.07, 0)), ('elbowR', 'shoulderR', (0, -0.17, 0)),
    ('hipL', 'hips', (-0.125, -0.05, 0)), ('kneeL', 'hipL', (0, -0.16, 0)), ('hipR', 'hips', (0.125, -0.05, 0)), ('kneeR', 'hipR', (0, -0.16, 0)),
    ('ankleL', 'kneeL', (0, -0.18, 0)), ('ankleR', 'kneeR', (0, -0.18, 0))
]
ORDER = [b[0] for b in BONES]
THICK = 0.014
FINE = 'eye|band|chin|cheek'
EXTRA = {'height': [1.62], 'mirror': [1], 'gloss': [1]}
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
# (palette.ts: heroPearl, heroSuit, heroSuitDeep, heroVisor)

def pearl(y0, y1, ao=0.42):
    """His pearl, plain and clean: a touch darker low down and where parts meet."""
    return coat('#f7f6f3', '#f4f3f0', '#d9d8dc', y0, y1, edge='#ffffff', edge_k=0.0, crease='#5c5f78', ao_k=ao)


def suit(y0, y1):
    return coat('#4a505e', '#3a3f4b', '#282c37', y0, y1, edge='#6a7286', edge_k=0.35, crease='#12141c', ao_k=0.6)


deep = flat('#252932')
black = gloss(coat('#23272f', '#161a22', '#0d1016', -0.5, 0.2, edge='#3a4250', edge_k=0.4, crease='#050608'), '#7f8698', 0.35, 0.84)
AMBER = [(0, '#ffc24a'), (0.5, '#ffb02e'), (1, '#ff9f1a')]


def blob(fn, segs=24, rings=14):
    """hero.ts `blob`: a ball, every point of it moved by `fn`."""
    V, F = ellipsoid(1, 1, 1, segs, rings)
    return [Vector(fn(Vector(v))) for v in V], F


def pill(r, l, segs=22, k=5):
    """An upright capsule: a cylinder `l` long between two half balls."""
    R = []
    for side in (-1, 1):
        for i in range(k):
            a = math.pi / 2 * ((k - i if side < 0 else i) / k) if True else 0
            R.append((math.cos(a) * r, side * (l / 2 + math.sin(a) * r)))
    prof = [(0.0, -l / 2 - r)] + [q for q in R if q[0] > 1e-4] + [(0.0, l / 2 + r)]
    return lathe(prof, segs, 0)


def torus(R_, r, y=0.0, segs=24, n=8, sz=1.0):
    P_ = [(R_ + math.cos(TAU * i / n) * r, y + math.sin(TAU * i / n) * r) for i in range(n)]
    return lathe(P_ + P_[:1], segs, 0, sz=sz, cap=False)


def bead(name, bone, m, R_, r, sx=1.0, sz=1.0, n=26):
    """A thin dark line round something."""
    sp = []
    for i in range(n):
        a = TAU * i / n
        sp.append((m @ Vector((math.sin(a) * R_ * sx, 0, math.cos(a) * R_ * sz)), m.to_3x3() @ Vector((math.sin(a), 0.4, math.cos(a)))))
    add(name, bone, tube_on(sp, w=r, proud=r * 0.6, closed=True), deep, outline=False)


# ── Head ────────────────────────────────────────────────────────────────────
K = Skull((0, 0.345, 0), (0.341, 0.341, 0.341))
SLOT = {'dome': 'main:', 'jaw': 'main:', 'chin': 'main:', 'cheek': 'main:', 'ear': 'main:', 'earcap': 'main:', 'band': 'visor:'}


def head_add(name, *a, **k):
    base = name.rstrip('LRM')
    return add((SLOT.get(base, '') if not name.startswith('earcup') else '') + name, *a, **k)


android_head(head_add, K, 1.0, dict(
    glass='#201311', shell=pearl(0.30, 0.70), jaw=pearl(-0.02, 0.30), mask=pearl(0.0, 0.26, 0.3), ear=pearl(0.26, 0.44),
    band=('#08060e', '#1c1a26', '#766b72', '#46434f'),
    lens=[(0, '#fffde6'), (0.33, '#fffde6'), (0.39, '#fff56f'), (0.46, '#fee11e'), (0.55, '#fdd715'), (0.65, '#ffcd16'), (0.75, '#fec513'), (0.84, '#ffb80e'), (0.93, '#ff9f1a'), (1, '#ff9f1a')],
    halo=[(0, '#b04205'), (0.64, '#b04205'), (0.72, '#9a3509'), (0.8, '#6e260d'), (0.88, '#4a1c11'), (1, '#201311')],
    seams=True, split=0.45, detail=1.1, ink=True, gap=0.020, band_h=0.030, dome_h=0.012, chin_h=(0.024, 0.006), cheek_h=(0.018, 0.006)))
add('neck', 'head', lathe([(0.0, -0.06), (0.058, -0.05), (0.058, 0.05), (0.0, 0.06)], 16, 0), suit(-0.06, 0.06), outline=False).xf(Matrix.Translation((0, 0.02, -0.01)))

# ── Torso ───────────────────────────────────────────────────────────────────
CP = [(0.0, -0.13), (0.12, -0.128), (0.136, -0.1), (0.152, -0.05), (0.172, 0.0), (0.19, 0.05), (0.195, 0.085), (0.186, 0.12), (0.16, 0.15), (0.118, 0.17), (0.07, 0.18), (0.0, 0.182)]
add('barrel', 'chest', lathe(CP, 26, 0, sz=0.8), suit(-0.14, 0.10), sharp=60)
BR = add('accent:breast', 'chest', blob(lambda v: (v.x * 0.228, v.y * (0.13 if v.y > 0 else 0.142) + 0.07, v.z * (0.19 if v.z > 0 else 0.188)), 34, 20), pearl(-0.08, 0.12), sharp=70)
add('collar', 'chest', torus(0.072, 0.022, 0.0, 24, 8, 0.9), suit(-0.03, 0.03), sharp=70, hull=0.7).xf(Matrix.Translation((0, 0.182, -0.004)))
# The hex reactor: a dark hexagonal frame, an amber hex in it
H = Matrix.Translation((0, 0.052, 0.184)) @ Matrix.Rotation(math.pi / 6 * 0, 4, 'Z')
add('socket', 'chest', hex_ring(0.0415, 0.067, -0.035, 0.0135, 0.005), deep, sharp=20, hull=1.0).xf(H)
add('core:reactor', 'chest', hex_slab(0.0412, -0.004, 0.0100, 0.0005), lambda v, n, tag, ao, curv: ramp(AMBER, math.hypot(v.x, v.y - 0.052) / 0.046), glow=True, outline=False, sharp=20).xf(H)
# The waist: dark, two shallow steps in it
W = [(-0.075, 0.096), (-0.055, 0.122), (-0.028, 0.140), (0.004, 0.1465), (0.030, 0.146), (0.036, 0.1425), (0.042, 0.146), (0.080, 0.140), (0.105, 0.118)]
add('waist', 'spine', lathe([(0.0, W[0][0])] + [(r, y) for y, r in W] + [(0.0, W[-1][0])], 26, 0, sz=0.80), suit(-0.07, 0.12), sharp=60, hull=0.8)
PEL = add('accent:pelvis', 'hips', blob(lambda v: (v.x * 0.186, v.y * (0.1 if v.y < 0 else 0.085) - 0.008, v.z * 0.148 - 0.004), 30, 16), pearl(-0.12, 0.04), sharp=70)


# ── Arms ────────────────────────────────────────────────────────────────────

def cap_shape(v):
    k = 1 + 0.12 * v.y * v.y if v.y < 0 else 1
    return v.x * 0.124 * k, v.y * (0.104 if v.y > 0 else 0.075), v.z * 0.118 * k


def arm(sd, t):
    m = Matrix.Translation((sd * 0.026, 0, 0))
    add(f'accent:cap{t}', f'shoulder{t}', blob(cap_shape, 28, 16), pearl(-0.07, 0.06), sharp=70).xf(m)
    bead(f'capline{t}', f'shoulder{t}', m @ Matrix.Translation((0, 0.060, 0)), 0.1005, 0.0046, 1.02, 0.965)
    if t == 'L':  # (the right one sits deep in the cannon's root)
        add(f'elbowball{t}', f'elbow{t}', ellipsoid(0.05, 0.05, 0.05, 12, 8), deep, outline=False)


both(arm)
add('main:armL', 'shoulderL', pill(0.068, 0.04), pearl(-0.18, -0.04), sharp=70).xf(Matrix.Translation((0, -0.088, 0)))
add('main:gauntlet', 'elbowL', pill(0.074, 0.03, 24), pearl(-0.17, -0.02), sharp=70).xf(Matrix.Translation((0, -0.075, 0)))
fist(add, 'elbowL', 'L', suit(-0.29, -0.16), dy=0.0, k=1.0)
add('armR', 'shoulderR', pill(0.062, 0.04, 18), suit(-0.18, -0.03), sharp=70).xf(Matrix.Translation((0, -0.088, 0)))

# The cannon (hero.ts `busterProfile`): a fat pearl barrel, one black band, a
# black lip, a bright ring in it and the plasma deep inside
C = Matrix.Translation((0.045, -0.4, 0))
gun = lambda prof, segs=32, cap=True: lathe(prof, segs, 0, cap=cap)  # noqa: E731
gp = pearl(-0.46, -0.02)
add('gunroot', 'elbowR', gun([(0.0, 0.42), (0.068, 0.430), (0.040, 0.443), (0.0, 0.445)], 18), suit(-0.02, 0.06), outline=False, sharp=60).xf(C)
add('buster:butt', 'elbowR', gun([(0.06, 0.279), (0.1545, 0.279), (0.1535, 0.297), (0.150, 0.320), (0.138, 0.360), (0.118, 0.395), (0.092, 0.420), (0.062, 0.436), (0.0, 0.440)]), gp, sharp=60).xf(C)
add('gunband', 'elbowR', gun([(0.10, 0.215), (0.157, 0.215), (0.161, 0.222), (0.1625, 0.250), (0.160, 0.276), (0.155, 0.282), (0.10, 0.282)]), black, sharp=60, hull=0.6).xf(C)
add('buster:barrel', 'elbowR', gun([(0.09, 0.028), (0.1265, 0.030), (0.134, 0.050), (0.144, 0.085), (0.152, 0.130), (0.156, 0.180), (0.157, 0.218), (0.09, 0.218)]), gp, sharp=60).xf(C)
add('gunlip', 'elbowR', gun([(0.076, 0.050), (0.076, 0.016), (0.084, 0.004), (0.100, 0.0), (0.116, 0.004), (0.124, 0.016), (0.1262, 0.032), (0.10, 0.050), (0.076, 0.050)], cap=False), black, sharp=60, hull=0.7).xf(C)
add('core:gunring', 'elbowR', torus(0.100, 0.0095, 0.002, 32, 6), flat('#ffa62a'), glow=True, outline=False).xf(C)
add('gunbore', 'elbowR', gun([(0.077, 0.014), (0.075, 0.030), (0.070, 0.050), (0.060, 0.066), (0.0, 0.070)], 20, cap=False), deep, outline=False).xf(C)
P[-1].hub = Vector((0.045, 9.0, 0))
add('core:plasma', 'elbowR', ellipsoid(0.066, 0.066, 0.066, 16, 10), lambda v, n, tag, ao, curv: ramp(AMBER, math.hypot(v.x - 0.045, v.z) / 0.066), glow=True, outline=False).xf(C @ Matrix.Translation((0, 0.050, 0)))
# The sight window on its front: an oval of black glass
add('sight', 'elbowR', blob(lambda v: (v.x * 0.036, v.y * 0.052, v.z * 0.016), 18, 10), black, sharp=70, hull=0.8).xf(C @ Matrix.Translation((0, 0.165, 0.1515)))


# ── Legs ────────────────────────────────────────────────────────────────────

def leg(sd, t):
    add(f'hipball{t}', f'hip{t}', ellipsoid(0.056, 0.056, 0.056, 12, 8), deep, outline=False)
    add(f'main:thigh{t}', f'hip{t}', pill(0.088, 0.03, 26, 6), pearl(-0.18, -0.02), sharp=70).xf(Matrix.Translation((0, -0.072, 0)))
    add(f'kneeball{t}', f'knee{t}', ellipsoid(0.056, 0.056, 0.056, 12, 8), deep, outline=False)
    SH = [(0.0, -0.2), (0.086, -0.198), (0.096, -0.18), (0.1, -0.15), (0.105, -0.1), (0.108, -0.05), (0.106, -0.02), (0.094, 0.002), (0.07, 0.01), (0.0, 0.012)]
    add(f'main:shin{t}', f'knee{t}', lathe(SH, 26, 0), pearl(-0.20, -0.02), sharp=60).xf(Matrix.Translation((0, -0.02, 0)))
    # The knee pad, a rounded plate
    add(f'main:guard{t}', f'knee{t}', blob(lambda v: (v.x * 0.074, v.y * 0.08, v.z * 0.042), 22, 14), pearl(-0.08, 0.05), sharp=70).xf(trs((0, -0.008, 0.078), (-0.15, 0, 0)))
    add(f'ankleband{t}', f'knee{t}', torus(0.1, 0.022, 0.0, 24, 8), deep, sharp=70, hull=0.7).xf(Matrix.Translation((0, -0.16, 0)))

    # The boot and its sole, on the ankle (0.18 under the knee)
    def boot(v):
        toe = max(0, v.z)
        return v.x * 0.13 * (1 + 0.12 * toe), max(-0.066, v.y * (0.076 if v.y < 0 else 0.12)), v.z * (0.232 if v.z > 0 else 0.142)
    add(f'main:boot{t}', f'ankle{t}', blob(boot, 32, 20), pearl(-0.10, 0.05), sharp=70).xf(Matrix.Translation((sd * 0.002, -0.038, 0.05)))
    add(f'sole{t}', f'ankle{t}', blob(lambda v: (v.x * 0.134 * (1 + 0.1 * max(0, v.z)), v.y * 0.026, v.z * (0.238 if v.z > 0 else 0.146)), 30, 8), deep, sharp=70, hull=0.8).xf(Matrix.Translation((sd * 0.002, -0.094, 0.05)))


both(leg)

GROUP = {'head': 'head', 'hips': 'torso', 'spine': 'torso', 'chest': 'torso', 'shoulderL': 'torso', 'shoulderR': 'torso'}
finish(P, BONES, 'Flux', lambda b: GROUP.get(b, b))

# ── What is ever seen of him ────────────────────────────────────────────────
AT = {}
for name, parent, p in BONES:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(p)


def posed(**r):
    M = {}
    for name, parent, p in BONES:
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ trs(p, r.get(name, (0, 0, 0)))
    return {n: M[n] @ AT[n].inverted() for n in M}


SEEN = [
    posed(shoulderL=(0, 0, -0.18), elbowL=(-0.25, 0, 0), shoulderR=(-0.1, 0, 0.3), elbowR=(-0.35, 0, 0)),
    posed(shoulderR=(-2.75, 0, 0.9), elbowR=(-0.2, 0, 0), shoulderL=(0.6, 0, -0.5), elbowL=(-1.2, 0, 0), hipL=(-0.85, 0, -0.05), kneeL=(1.3, 0, 0), hipR=(0.7, 0, 0.05), kneeR=(0.6, 0, 0), head=(-0.15, 0.3, 0.08), chest=(0.2, 0.2, 0), ankleL=(0.3, 0, 0)),
    posed(shoulderR=(-1.57, 0, 0.1), shoulderL=(-1.1, 0, -0.4), elbowL=(-0.6, 0, 0), hipL=(0.7, 0, -0.1), kneeL=(1.0, 0, 0), hipR=(-1.0, 0, 0.1), kneeR=(1.3, 0, 0), head=(0.15, -0.4, 0), chest=(-0.1, -0.2, 0))
]
UNDER, LOW = -35.0, 0.02
