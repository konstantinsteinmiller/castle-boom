"""
The Ice Golem, sculpted (roadmap #246): the Icebreaker Brute's wild cousin, grown
out of the glacier and made of nothing but ice. Hewn blocks for a body, darker old
ice in its joints, crystals standing out of its shoulders and down its back, a
wedge of a skull with a jaw that opens (it breathes frost), a heart glowing deep in
its chest and a bare one on its back (its weak spot). The boulder and the shield it
only carries now and then are in here too, at full size: its pose folds them away.

The Brute's skeleton and a jaw (src/game/models/figureBones.ts), as it moves like
him. Metres at scale 1; the game draws it 1.2 times that.

Run like the Masters' scripts; builds the scene "IceGolem". With LIGHT = True the
blocks and crystals come plain: what the light version is packed from (LITE 0.3,
WHOLE from here), as cut facets do not thin out well.
"""
import sys
import importlib
import math
import re
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit
importlib.reload(sculpt_kit)
import master_parts
importlib.reload(master_parts)
import android_parts
importlib.reload(android_parts)
import hewn_parts
importlib.reload(hewn_parts)
from sculpt_kit import *  # noqa: E402,F403
from master_parts import merge, moved, tube, tube_on, ice  # noqa: E402
from android_parts import flat  # noqa: E402
from hewn_parts import gem, shards  # noqa: E402

# src/game/models/figureBones.ts
BONES = [
    ('hips', None, (0, 1.0, 0)), ('chest', 'hips', (0, 0.38, 0)), ('head', 'chest', (0, 0.48, 0.06)),
    ('shoulderL', 'chest', (-0.62, 0.22, 0)), ('elbowL', 'shoulderL', (0, -0.42, 0)), ('shoulderR', 'chest', (0.62, 0.22, 0)), ('elbowR', 'shoulderR', (0, -0.42, 0)),
    ('hipL', 'hips', (-0.22, -0.08, 0)), ('kneeL', 'hipL', (0, -0.42, 0)), ('hipR', 'hips', (0.22, -0.08, 0)), ('kneeR', 'hipR', (0, -0.42, 0)),
    ('boulder', 'chest', (0, 1.38, 0.12)), ('shield', 'chest', (0, -0.05, 0.78)),
    ('ankleL', 'kneeL', (0, -0.34, 0)), ('ankleR', 'kneeR', (0, -0.34, 0)), ('padL', 'chest', (-0.62, 0.22, 0)), ('padR', 'chest', (0.62, 0.22, 0)),
    ('jaw', 'head', (0, 0.030, 0.020))
]
SOLE = -0.16     # under the ankle

LIGHT = hewn_parts.LIGHT = bool(globals().get('LIGHT'))
WHOLE = r'.'
LOOSE = ('shield',)
ORDER = [b[0] for b in BONES]
THICK = 0.016
FINE = 'eye|heart|core'
EXTRA = {'height': [2.95], 'scale': [1.2]}
P = []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.003)
    if LIGHT:
        k['hull'] = 1.0
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint: three ages of ice ────────────────────────────────────────────────
# Its blocks; the old dark ice they turn on; pale frozen snow on top; the crystals that glow
BLOCK = ice('#2a74c6', '#4696dc', '#a4d9fa', '#cdedff', '#f4fdff', 0.40)
OLD = ice('#11326e', '#1a4c96', '#3f86cc', '#69b0e6', '#9ad4f8', 0.35)
SNOW = ice('#7cbfec', '#a2d6f6', '#e9f8ff', '#ffffff', '#ffffff', 0.35)
SHARD = ice('#1f86e4', '#4bb0f6', '#ccf6ff', '#f2ffff', '#ffffff', 0.4)
COLD = [(0, '#ffffff'), (0.38, '#c9faff'), (0.7, '#5fdcff'), (1, '#1f9be6')]


def cold(c, r):
    c = Vector(c)
    return lambda v, n, tag, ao, curv: ramp(COLD, (v - c).length / r)


def block(name, bone, w, h, d, seed, at=(0, 0, 0), turn=(0, 0, 0), paint=None, cut=0.20, tilt=0.08, edges=3, rim=0.012, floor=None, keep=0.3):
    return add(name, bone, gem(w, h, d, seed, cut, tilt, trs(at, turn), edges, rim, floor, keep), paint or BLOCK, sharp=12, hull=0.4)


def spikes(name, bone, rows, seed, sides=4):
    return add(name, bone, shards(rows, seed, sides), SHARD, glow=True, sharp=12, hull=0.4)


# ── The chest: a boulder of old ice with slabs frozen round it ──────────────
block('barrel', 'chest', 0.80, 0.62, 0.62, 3, (0, 0.060, -0.010), paint=OLD, cut=0.24, edges=4)
for sd, t in ((-1, 'L'), (1, 'R')):
    block(f'breast{t}', 'chest', 0.44, 0.40, 0.25, 11 + sd, (sd * 0.265, 0.175, 0.255), (-0.16, sd * 0.30, sd * 0.10))
    block(f'rib{t}', 'chest', 0.32, 0.22, 0.24, 15 + sd, (sd * 0.235, -0.110, 0.245), (0.18, sd * 0.32, -sd * 0.16))
    block(f'flank{t}', 'chest', 0.20, 0.36, 0.40, 19 + sd, (sd * 0.435, 0.020, 0.010), (0, 0, -sd * 0.20))
    block(f'blade{t}', 'chest', 0.36, 0.44, 0.22, 23 + sd, (sd * 0.265, 0.130, -0.285), (0.14, -sd * 0.26, sd * 0.06))
    block(f'trap{t}', 'chest', 0.36, 0.20, 0.40, 27 + sd, (sd * 0.260, 0.385, -0.030), (0.10, 0, -sd * 0.34), SNOW)
# Its heart, deep in the gap between the slabs: a cut stone alight
add('heart', 'chest', gem(0.200, 0.240, 0.130, 41, 0.30, 0.02, trs((0, 0.075, 0.345), (0, 0, 0.785)), 0, 0.012, keep=0.0), cold((0, 0.10, 0.42), 0.17), glow=True, sharp=12, outline=False)
# The bare one on its back: its weak spot, crystals like a collar round it
add('core', 'chest', gem(0.300, 0.300, 0.200, 47, 0.32, 0.03, trs((0, 0.145, -0.420), (0, 0, 0.785)), 0, 0.014, keep=0.0), cold((0, 0.145, -0.56), 0.24), glow=True, sharp=12, outline=False)
for i in range(6):
    a = TAU * (i + 0.5) / 6
    block(f'socket{i}', 'chest', 0.155, 0.100, 0.150, 50 + i, (math.sin(a) * 0.205, 0.145 + math.cos(a) * 0.205, -0.400), (0, 0, -a), OLD, edges=1, keep=0.5)
rows = []
for x, y, z, l, w, out in ((-0.30, 0.36, -0.22, 0.50, 0.082, -0.55), (-0.11, 0.42, -0.24, 0.62, 0.090, -0.14), (0.12, 0.42, -0.24, 0.54, 0.084, 0.18), (0.31, 0.35, -0.22, 0.46, 0.078, 0.55),
                           (-0.40, 0.18, -0.26, 0.34, 0.066, -0.80), (0.41, 0.19, -0.26, 0.36, 0.066, 0.80), (-0.22, 0.44, -0.10, 0.34, 0.060, -0.30), (0.23, 0.44, -0.10, 0.36, 0.062, 0.34)):
    rows.append(((x, y, z), (out, 1.0, -0.72), l, w))
spikes('spines', 'chest', rows, 60)

# ── The waist and the hips ──────────────────────────────────────────────────
block('waist', 'hips', 0.50, 0.30, 0.42, 71, (0, 0.110, 0), paint=OLD, edges=3)
block('pelvis', 'hips', 0.60, 0.25, 0.46, 72, (0, -0.040, 0), cut=0.22)
block('cod', 'hips', 0.23, 0.26, 0.17, 73, (0, -0.135, 0.205), (0.16, 0, 0), SNOW, edges=2)
for sd, t in ((-1, 'L'), (1, 'R')):
    block(f'tasset{t}', 'hips', 0.19, 0.24, 0.32, 75 + sd, (sd * 0.300, -0.085, 0.030), (0, 0, sd * 0.26), edges=2)
spikes('icicles', 'hips', [((x, y, z), (x * 0.5, -1, z * 0.6), l, 0.032) for x, y, z, l in ((-0.17, -0.12, 0.215, 0.17), (0.17, -0.12, 0.215, 0.20), (-0.13, -0.13, -0.20, 0.19), (0.05, -0.14, -0.21, 0.24), (0.18, -0.13, -0.19, 0.16))], 80)

# ── The skull: a wedge under a heavy brow, a jaw that drops ─────────────────
block('skull', 'head', 0.33, 0.27, 0.33, 91, (0, 0.145, -0.010), (0.06, 0, 0), OLD, cut=0.22, edges=3)
block('brow', 'head', 0.38, 0.095, 0.21, 92, (0, 0.222, 0.115), (0.20, 0, 0), SNOW, cut=0.26, edges=2)
block('snout', 'head', 0.120, 0.110, 0.15, 94, (0, 0.082, 0.165), (0.14, 0, 0), cut=0.28, edges=1)
add('maw', 'head', gem(0.235, 0.080, 0.20, 95, 0.20, 0.02, trs((0, 0.036, 0.085)), 0, 0.006, keep=0.5), cold((0, 0.035, 0.10), 0.16), glow=True, sharp=12, outline=False)
for sd, t in ((-1, 'L'), (1, 'R')):
    block(f'cheek{t}', 'head', 0.100, 0.130, 0.22, 97 + sd, (sd * 0.150, 0.066, 0.045), (0, sd * 0.20, sd * 0.12), edges=1)
    # Eyes: two slanted splinters burning under the brow
    add(f'eye{t}', 'head', gem(0.112, 0.050, 0.050, 101 + sd, 0.30, 0.02, trs((sd * 0.090, 0.148, 0.160), (0.05, sd * 0.30, sd * 0.30)), 0, 0.004, keep=0.0), lambda v, n, tag, ao, curv: rgb('#f2ffff'), glow=True, sharp=12, outline=False)
cr = [((0.0, 0.250, 0.030), (0.0, 1, -0.10), 0.36, 0.062), ((-0.085, 0.235, 0.010), (-0.36, 1, -0.16), 0.29, 0.054), ((0.085, 0.235, 0.010), (0.36, 1, -0.16), 0.31, 0.054),
      ((-0.145, 0.205, -0.020), (-0.90, 1, -0.24), 0.23, 0.046), ((0.145, 0.205, -0.020), (0.90, 1, -0.24), 0.22, 0.046), ((0.0, 0.225, -0.110), (0.05, 1, -0.75), 0.29, 0.056), ((-0.09, 0.205, -0.115), (-0.5, 1, -0.8), 0.22, 0.046), ((0.10, 0.205, -0.115), (0.55, 1, -0.8), 0.23, 0.046)]
spikes('crown', 'head', cr, 105)
spikes('teeth', 'head', [((x, 0.055, z), (x * 0.4, -1, 0.10), l, 0.017) for x, z, l in ((-0.075, 0.185, 0.075), (-0.028, 0.215, 0.055), (0.028, 0.215, 0.055), (0.075, 0.185, 0.075))], 115)
block('chin', 'jaw', 0.255, 0.105, 0.24, 118, (0, -0.052, 0.090), (-0.05, 0, 0), cut=0.22, edges=2)
spikes('beard', 'jaw', [((x, -0.080, z), (x * 1.2, -1, 0.42), l, w) for x, z, l, w in ((0.0, 0.165, 0.19, 0.036), (-0.065, 0.150, 0.14, 0.030), (0.065, 0.150, 0.15, 0.030), (-0.105, 0.085, 0.11, 0.026), (0.105, 0.085, 0.10, 0.026))], 120)
spikes('fangs', 'jaw', [((sd * 0.088, -0.015, 0.180), (sd * 0.15, 1, 0.10), 0.085, 0.020) for sd in (-1, 1)], 126)


# ── The arms ────────────────────────────────────────────────────────────────

def arm(sd, t):
    sh, el, pd = f'shoulder{t}', f'elbow{t}', f'pad{t}'
    L = sd < 0
    # The shoulder: a crag with a cap of snow, a fan of crystals out of it
    m = (0, 0, -sd * 0.26)
    block(f'crag{t}', pd, 0.46, 0.36, 0.50, 131 if L else 138, (sd * 0.120, 0.075, 0.0), m, cut=0.24, edges=4)
    block(f'cap{t}', pd, 0.38, 0.15, 0.42, 145 if L else 146, (sd * 0.115, 0.245, -0.010), m, SNOW, cut=0.26, edges=3)
    rows = [((sd * 0.090, 0.27, 0.030), (sd * 0.16, 1, 0.06), 0.44, 0.080), ((sd * 0.210, 0.22, -0.070), (sd * 0.62, 1, -0.24), 0.38, 0.072), ((sd * 0.215, 0.21, 0.110), (sd * 0.62, 1, 0.36), 0.31, 0.062),
            ((sd * -0.010, 0.25, -0.120), (sd * -0.10, 1, -0.42), 0.32, 0.062), ((sd * 0.010, 0.25, 0.150), (sd * -0.04, 1, 0.50), 0.25, 0.054), ((sd * 0.300, 0.12, 0.020), (sd * 1.15, 0.85, 0.05), 0.30, 0.060)]
    spikes(f'fan{t}', pd, rows, 150 if L else 160)
    block(f'upper{t}', sh, 0.29, 0.40, 0.30, 170 + sd, (0, -0.215, 0), paint=OLD, edges=3)
    # The forearm: a club of ice, wider to the wrist
    block(f'club{t}', el, 0.375, 0.42, 0.385, 175 if L else 178, (sd * 0.012, -0.165, 0.0), (0, 0.10 * sd, 0), cut=0.20, edges=4)
    block(f'cuff{t}', el, 0.425, 0.14, 0.43, 181 if L else 182, (sd * 0.010, -0.300, 0.0), (0, -0.14 * sd, 0), SNOW, cut=0.22, edges=3)
    rows = [((sd * 0.150, y, z), (sd * 0.80, 0.90, z * 2.6), l, w) for y, z, l, w in ((-0.255, 0.105, 0.24, 0.050), (-0.260, -0.060, 0.30, 0.058), (-0.130, 0.050, 0.36, 0.066), (-0.130, -0.110, 0.32, 0.060), (-0.020, -0.020, 0.30, 0.058))]
    spikes(f'feathers{t}', el, rows, 185 if L else 192)
    # The fist: hewn ice, four fingers folded to the palm, a thumb across them
    B = [gem(0.390, 0.230, 0.230, 21 + sd, 0.16, 0.05, trs((0, -0.455, 0.050)), 2, keep=0.0)]
    for i in range(4):
        x = (i - 1.5) * 0.099
        d = -0.012 * abs(i - 1.5)
        B.append(gem(0.106, 0.150, 0.300, 200 + i * 7 + sd, 0.17, 0.05, trs((x, -0.610 - d, 0.004), (0.10, 0, 0)), 1, 0.008, keep=0.7))
        B.append(gem(0.102, 0.200, 0.112, 230 + i * 7 + sd, 0.17, 0.05, trs((x, -0.545 - d, -0.150), (-0.08, 0, 0)), 0, 0.008, keep=0.7))
    B.append(gem(0.120, 0.215, 0.120, 260 + sd, 0.18, 0.06, trs((-sd * 0.205, -0.500, -0.075), (0.35, 0, -sd * 0.18)), 2, 0.008))
    B.append(gem(0.180, 0.095, 0.105, 270 + sd, 0.18, 0.06, trs((-sd * 0.120, -0.425, -0.175), (0.1, 0, sd * 0.25)), 2, 0.008))
    big = trs((0, -0.40, 0), s=(1.12, 1.10, 1.12)) @ trs((0, 0.40, 0))
    for i, b in enumerate(B):
        b = moved(b, big)
        add(('back' if i == 0 else 'thumb' if i > 8 else 'finger') + f'{i}{t}', el, b, BLOCK, sharp=12, hull=0.38)


both(arm)


# ── The legs ────────────────────────────────────────────────────────────────

def leg(sd, t):
    hp, kn, an = f'hip{t}', f'knee{t}', f'ankle{t}'
    L = sd < 0
    block(f'thigh{t}', hp, 0.315, 0.42, 0.335, 281 if L else 284, (sd * 0.012, -0.190, 0.0), (0, sd * 0.10, 0), cut=0.20, edges=4)
    spikes(f'thighice{t}', hp, [((sd * 0.130, y, z), (sd * 1.0, 0.75, z * 3), l, w) for y, z, l, w in ((-0.27, 0.05, 0.22, 0.048), (-0.19, -0.06, 0.26, 0.054), (-0.12, 0.05, 0.18, 0.042))], 287 if L else 290)
    block(f'joint{t}', kn, 0.240, 0.22, 0.250, 293 + sd, (0, 0.0, -0.010), paint=OLD, edges=2)
    block(f'kneecap{t}', kn, 0.250, 0.25, 0.170, 296 if L else 297, (0, 0.010, 0.135), (-0.10, 0, 0), SNOW, cut=0.24, edges=2)
    block(f'shin{t}', kn, 0.345, 0.29, 0.365, 301 if L else 305, (0, -0.195, 0.0), (0, -sd * 0.12, 0), cut=0.18, edges=4)
    spikes(f'greave{t}', kn, [((x, -0.10, z), (x * 2.2, 1.0, z * 2.4), l, 0.044) for x, z, l in ((sd * 0.150, 0.070, 0.20), (sd * 0.155, -0.070, 0.24), (-sd * 0.060, -0.165, 0.19))], 308 if L else 312)
    block(f'heel{t}', an, 0.300, 0.200, 0.260, 315 if L else 316, (0, -0.062, -0.075), cut=0.18, edges=2, floor=SOLE)
    for i, (w, h, d, p, r) in enumerate(((0.210, 0.185, 0.300, (sd * 0.012, -0.076, 0.205), (0.20, 0.03, 0)), (0.170, 0.165, 0.280, (sd * 0.140, -0.084, 0.130), (0.10, sd * 0.24, 0)), (0.150, 0.155, 0.260, (-sd * 0.120, -0.088, 0.135), (0.12, -sd * 0.22, 0)))):
        block(f'toe{i}{t}', an, w, h, d, 320 + i * 5 + sd, p, r, cut=0.22, tilt=0.10, edges=2, floor=SOLE + 0.0025 * (i + 1))


both(leg)

# ── What it carries ─────────────────────────────────────────────────────────
add('boulder', 'boulder', gem(0.98, 0.90, 0.96, 71, 0.21, 0.16, None, 5, 0.018, keep=0.1), BLOCK, sharp=12, hull=0.38)
for i, (p, s, r) in enumerate((((0.30, 0.16, 0.24), 0.42, 0.5), ((-0.32, -0.10, 0.22), 0.46, 1.3), ((0.06, 0.24, -0.32), 0.44, 2.2))):
    add(f'lump{i}', 'boulder', gem(s, s * 0.9, s, 75 + i, 0.22, 0.12, trs(p, (r, r * 1.7, r * 0.6)), 1, 0.013, keep=0.4), BLOCK, sharp=12, hull=0.38)
rows = []
for x, y, z, l in ((0.5, 0.9, 0.2, 0.32), (-0.7, 0.6, 0.3, 0.30), (0.1, 0.4, 0.95, 0.28), (0.9, -0.1, 0.35, 0.30), (-0.85, -0.2, -0.3, 0.30), (0.2, 0.5, -0.9, 0.30), (-0.2, 1.0, -0.2, 0.28)):
    n = Vector((x, y, z)).normalized()
    rows.append((n * 0.40, n, l, 0.066))
add('boulderice', 'boulder', shards(rows, 210), SHARD, glow=True, sharp=12, hull=0.4)

# The shield: a palisade of ice columns, a great snowflake alight in a boss of old ice
for i, (x, w, h, d, z, r) in enumerate(((-0.66, 0.34, 1.12, 0.20, -0.060, 0.10), (-0.36, 0.38, 1.56, 0.25, -0.020, 0.05), (0.0, 0.44, 1.80, 0.29, 0.010, 0.0), (0.37, 0.38, 1.62, 0.25, -0.022, -0.05), (0.67, 0.34, 1.06, 0.20, -0.062, -0.11))):
    add(f'slab{i}', 'shield', gem(w, h, d, 90 + i, 0.16, 0.035, trs((x, 0.05 + 0.03 * (i % 2), z), (0, x * 0.45, r)), 2, 0.016), BLOCK, sharp=12, hull=0.38)
block('boss', 'shield', 0.62, 0.62, 0.18, 98, (0, 0.06, 0.150), (0, 0, 0.785), OLD, cut=0.24, tilt=0.0, edges=0, keep=0.0)
fl = []
for k in range(6):
    r = trs((0, 0, 0), (0, 0, k * TAU / 6))
    up = [((0, y, 0), (0, 0, 1)) for y in (0.018, 0.215)]
    fl.append(moved(tube_on(up, 0.017, 0.015), r))
    for s in (-1, 1):
        fl.append(moved(tube_on([((s * 0.012, 0.115, 0), (0, 0, 1)), ((s * 0.070, 0.170, 0), (0, 0, 1))], 0.012, 0.012), r))
add('flake', 'shield', merge(fl), lambda v, n, tag, ao, curv: ramp(COLD, 0.75 - 0.6 * (tag or 0)), glow=True, outline=False).xf(Matrix.Translation((0, 0.06, 0.243)))
P[-1].hub = Vector((0, 0.06, -5))
add('slabice', 'shield', shards([((-0.70, 0.42, 0.0), (-0.45, 1, 0.1), 0.34, 0.066), ((-0.50, 0.66, 0.02), (-0.20, 1, 0.1), 0.30, 0.060), ((0.52, 0.68, 0.02), (0.18, 1, 0.1), 0.34, 0.064), ((0.74, 0.40, 0.0), (0.5, 1, 0.1), 0.32, 0.062), ((-0.62, -0.42, 0.06), (-0.6, -0.6, 0.5), 0.26, 0.056), ((0.62, -0.42, 0.06), (0.6, -0.6, 0.5), 0.26, 0.056)], 230), SHARD, glow=True, sharp=12, hull=0.4)

for q in P:
    if q.bone in ('head', 'jaw'):
        q.xf(trs((0, -0.010, 0), s=(1.20, 1.16, 1.18)))

finish(P, BONES, 'IceGolem', lambda b: 'head' if b in ('head', 'jaw') else b if b in ('boulder', 'shield') else 'torso' if b in ('hips', 'chest') or b[:3] == 'pad' else ('leg' if b[:-1] in ('hip', 'knee', 'ankle') else 'arm') + b[-1])

# ── What is ever seen of it ─────────────────────────────────────────────────
AT = {}
for name, parent, p in BONES:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(p)
# What it carries hides nothing: off to the side as it is looked at
ASIDE = {'boulder': (7, 1.38, 0), 'shield': (-7, 0, 0.78)}


def posed(**r):
    M = {}
    for name, parent, p in BONES:
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ trs(ASIDE.get(name, p), r.get(name, (0, 0, 0)))
    return {n: M[n] @ AT[n].inverted() for n in M}


SEEN = [
    posed(shoulderL=(-0.38, 0.18, 0), shoulderR=(-0.38, -0.18, 0), elbowL=(-0.7, 0, 0), elbowR=(-0.7, 0, 0)),
    posed(chest=(-0.3, 0, 0), shoulderL=(-2.7, 0, -0.5), shoulderR=(-2.7, 0, 0.5), elbowL=(-0.5, 0, 0), elbowR=(-0.5, 0, 0), padL=(0, 0, -0.5), padR=(0, 0, 0.5), hipL=(-0.6, 0, 0), kneeL=(0.9, 0, 0), ankleL=(-0.3, 0, 0), hipR=(0.4, 0, 0), kneeR=(0.5, 0, 0)),
    posed(chest=(0.5, 0, 0), head=(-0.2, 0, 0), jaw=(0.55, 0, 0), shoulderL=(-1.2, 0, -0.2), shoulderR=(-1.2, 0, 0.2), hipR=(-0.6, 0, 0), kneeR=(0.9, 0, 0), ankleR=(-0.3, 0, 0), hipL=(0.4, 0, 0), kneeL=(0.5, 0, 0))
]
UNDER, LOW = -50.0, 0.02
