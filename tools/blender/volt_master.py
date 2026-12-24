"""
The Volt Master, sculpted after the reference painting
(promotion/hero/volt-master.jpeg, roadmap #3d-volt): a crest of golden bolts in
a riveted purple headband, a black respirator under cut white-blue eyes, tesla
coils on the shoulders, copper windings round the forearms and a ball of
lightning for each hand. Same skeleton as every Master, so every pose moves him.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/volt_master.py').read(), 'volt', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "VoltMaster" (and touches no other); `export_sculpt.py`
reads the scene, hand edits included. `L` is x < 0.
"""
import sys
import importlib
import math
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit
importlib.reload(sculpt_kit)
import master_parts
importlib.reload(master_parts)
from sculpt_kit import *  # noqa: E402,F403
from master_parts import *  # noqa: E402,F403

P = []
# His arena's light is purple and turns gold to mustard: the loader lights his
# body by this much more (linear red, green, blue)
# `arcs`: where lightning crackles off him, drawn live by src/game/fx/arcs.ts
# (bone, middle, radius, which way, how far, how many)
EXTRA = {'light': [2.1, 1.88, 1.15], 'arcs': []}


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


def gold(y0, y1, **k):
    return coat('#ffe66e', '#ffc621', '#cf7a10', y0, y1, edge='#fff8c8', edge_k=0.6, crease='#5a2a08', **k)


def purple(y0, y1, **k):
    return coat('#a064ea', '#6832b6', '#371868', y0, y1, edge='#dfbcff', edge_k=0.5, **k)


def dark(y0, y1, **k):
    return coat('#4a4a60', '#2c2b3e', '#171624', y0, y1, edge='#8482a4', **k)


def copper(y0, y1, **k):
    return coat('#ffbe80', '#e88238', '#8e3c16', y0, y1, edge='#ffdcae', edge_k=0.6, **k)


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


# ── Geometry of his own ─────────────────────────────────────────────────────

BOLT = [(0.30, 1.0), (-0.20, 0.50), (-0.02, 0.52), (-0.23, 0.18), (-0.09, 0.20), (-0.14, 0.0),
        (0.12, 0.0), (0.22, 0.31), (0.07, 0.29), (0.25, 0.63), (0.08, 0.60)]


def bolt(length, width, thick, turn=1, bevel=0.012, shape=BOLT):
    """A bolt of lightning cut from plate, bevelled on both faces, standing on
    y = 0. Tags: height, + 2 on the flat of a face."""
    o = [Vector((turn * x * width, y * length)) for x, y in shape]
    if area2(o) < 0:
        o.reverse()
    n = len(o)
    I = inset(o, bevel)
    V = [Vector((p.x, p.y, 0)) for p in o] + [Vector((p.x, p.y, thick)) for p in I] + [Vector((p.x, p.y, -thick)) for p in I]
    T = [p.y / length for p in o] + [2 + p.y / length for p in I] * 2
    F = []
    for i in range(n):
        j = (i + 1) % n
        F += [(i, j, n + j, n + i), (j, i, 2 * n + i, 2 * n + j)]
    tri = delaunay_2d_cdt(I, [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-6)[2]
    F += [tuple(n + i for i in t) for t in tri] + [tuple(2 * n + i for i in reversed(t)) for t in tri]
    return V, F, T


def lit(v, n, tag, ao, curv):
    """The golden bolts: pale rims round a face that burns up from amber."""
    if tag > 1.5:
        return ramp([(0, '#e98a10'), (0.35, '#ffb81e'), (0.75, '#ffd93c'), (1, '#fff3a0')], tag - 2)
    return ramp([(0, '#c4680c'), (0.4, '#ffdf6a'), (1, '#fffbd6')], tag)


def cyan(v, n, tag, ao, curv):
    return ramp([(0, '#7ff0ff'), (1, '#f2ffff')], tag - 2 if tag > 1.5 else tag)


def coil(name, bone, m, k=1.0, segs=10):
    """A little tesla coil: three rings of light on a post, a ball on top."""
    o = [(0.0, -0.012), (0.046, -0.012), (0.050, 0.004), (0.026, 0.012), (0.021, 0.022), (0.052, 0.028), (0.052, 0.040), (0.020, 0.045), (0.020, 0.055),
         (0.044, 0.060), (0.044, 0.071), (0.017, 0.076), (0.017, 0.085), (0.034, 0.090), (0.034, 0.100), (0.012, 0.106)]
    V, F = lathe([(r * k, y * k) for r, y in o], segs, 0, cap=False)
    tone = lambda v: math.hypot(v.x, v.z) / k  # noqa: E731
    T = [0.0 if v.y < 0.014 * k or tone(v) < 0.028 and v.y < 0.088 * k else 1.0 for v in V]
    add(name, bone, (V, F, T), lambda v, n, tag, ao, curv: mix(rgb('#5a2ba2'), rgb('#c9e8ff'), tag), glow=True, sharp=50, hull=0.7).xf(m)
    add(f'{name}ball', bone, ellipsoid(0.022 * k, 0.022 * k, 0.022 * k, 8, 5), flat('#efffff'), glow=True, outline=False).xf(m @ trs((0, 0.118 * k, 0)))


# ── Head ────────────────────────────────────────────────────────────────────

# The brow dips to a point between the eyes: that is his scowl
HG = helmet_geo([(0, 0.004), (0.086, 0.046), (0.160, 0.080), (0.172, 0.014), (0.160, -0.060), (0.104, -0.096), (0.096, -0.150), (0.064, -0.190), (0.0, -0.200)])
SHELL, LIP = gold(-0.04, 0.36), rgb('#ffeaa0')
MASK = rgb('#12111c')


def shell(v, n, tag, ao, curv):
    # Under the mouth the black runs on over the rim, down to the throat
    if abs(v.x) < 0.120 and v.y < 0.040 and v.z > 0.05:
        return MASK
    return mix(LIP, rgb('#c67a18'), max(0, 0.2 - v.y) * 3) if tag > 0.5 else SHELL(v, n, tag, ao, curv)


add('helmet', 'head', HG, shell, sharp=50)
V, F = ellipsoid(0.19, 0.192, 0.196, 20, 12)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.002)) for v in V], F), coat('#201e30', '#12111c', '#0b0a12', 0.0, 0.36, edge='#3a3752', edge_k=0.5), outline=False)
face = onto(FACE)

# The respirator: a grey snout with a hard ridge down it and slits each side
snout = lambda x, y: face(0, 0.06) + 0.034 - 0.42 * abs(x) - 0.10 * (0.06 - y)  # noqa: E731
o = [(0.0, 0.152), (0.030, 0.108), (0.086, 0.088), (0.088, 0.036), (0.056, -0.018), (0.0, -0.030)]
V, F = plate(curve(o + [(-x, y) for x, y in o[-2:0:-1]], 0.032), snout, h=0.014, depth=0.075, bevel=0.009, grid=0.030)
add('respirator', 'head', (V, F), coat('#8d8ca4', '#5c5b72', '#2e2d40', -0.03, 0.12, edge='#c6c6da', edge_k=0.6), sharp=30, hull=0.6)


def head_parts(sd, t):
    # Slits of the respirator
    S = []
    for i in range(3):
        y = 0.052 - 0.021 * i
        w = 0.058 - 0.010 * i
        q = [(sd * 0.020, y + 0.005), (sd * w, y + 0.010), (sd * w, y - 0.001), (sd * 0.020, y - 0.005)]
        S.append(plate(curve(q, 0.05), snout, h=0.0165, depth=0.0, bevel=0.0015, grid=0))
    add(f'slits{t}', 'head', merge(S), flat('#14131e'), outline=False)
    # Eyes: blades of light, high outside, cut off by the brow
    e = [(0.024, 0.158), (0.066, 0.118, 's'), (0.112, 0.112, 's'), (0.148, 0.150, 's'), (0.158, 0.228), (0.090, 0.200)]
    c = Vector((sd * 0.094, 0.158))
    add(f'eye{t}', 'head', plate(curve([(sd * q[0], *q[1:]) for q in e], 0.018), face, h=0.012, depth=0.012, bevel=0.005, grid=0.022),
        lambda v, n, tag, ao, curv: ramp([(0, '#ffffff'), (0.45, '#d8fbff'), (0.8, '#7fe6ff'), (1, '#3fb8f4')], (Vector((v.x, v.y)) - c).length / 0.070), glow=True, outline=False)
    # Cheek guards: gold, from the ear down to the chin
    g = [(0.104, 0.098), (0.166, 0.128), (0.196, 0.112), (0.188, 0.044), (0.150, -0.022), (0.094, -0.036), (0.100, 0.030)]
    add(f'cheek{t}', 'head', plate(curve([(sd * x, y) for x, y in g], 0.034), helm_front, h=0.022, depth=0.02, bevel=0.009, grid=0.030), gold(-0.04, 0.14), hull=0.5)
    # Ears: a purple drum with a ring and a lens of light
    m = trs((sd * 0.214, 0.170, -0.012), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.0, -0.02), (0.084, -0.02), (0.090, 0.010), (0.080, 0.034), (0.062, 0.038), (0.054, 0.026), (0.0, 0.026)], 16, 0), purple(0.08, 0.26)).xf(m)
    add(f'earlight{t}', 'head', lathe([(0.0, 0.018), (0.046, 0.022), (0.044, 0.034), (0.030, 0.038), (0.024, 0.032), (0.018, 0.046), (0.0, 0.050)], 14, 0.003),
        lambda v, n, tag, ao, curv: ramp([(0, '#f4ffff'), (0.5, '#8feaff'), (1, '#4aa8f0')], math.hypot(v.y - 0.17, v.z + 0.012) / 0.05), glow=True, outline=False).xf(m)
    # A ribbed cable from the ear up into the headband behind it
    add(f'earcable{t}', 'head', tube(bow((sd * 0.236, 0.226, -0.050), (sd * 0.180, 0.316, -0.150), (sd * 0.074, 0.050, -0.040), 12), 0.017, 6, 0.16), lambda v, n, tag, ao, curv: mix(rgb('#a86cf4'), rgb('#d4b4ff'), max(0, curv) * 1.6), hull=0.5)


both(head_parts)

# The headband: riveted purple steel, drawn up to a peak and down between the eyes
band = trs((0, 0.302, -0.006), (-0.06, 0, 0))
add('band', 'head', lathe([(0.196, -0.036), (0.228, -0.040), (0.242, -0.030), (0.246, 0.0), (0.240, 0.028), (0.226, 0.038), (0.196, 0.036)], 26, 0, n=2.2, cap=False), purple(0.25, 0.35), sharp=50, hull=0.7, thin=0.004).xf(band)
brow = lambda x, y: 0.252 - 1.75 * x * x - 0.30 * max(0, y - 0.31) - 0.35 * max(0, 0.27 - y)  # noqa: E731
o = [(0.0, 0.440), (0.036, 0.350), (0.112, 0.342), (0.118, 0.270), (0.050, 0.252), (0.0, 0.196)]
add('peak', 'head', plate(curve(o + [(-x, y) for x, y in o[-2:0:-1]], 0.032), brow, h=0.016, depth=0.036, bevel=0.009, grid=0.036), purple(0.19, 0.44), hull=0.6)
R = [((x, y, brow(x, y) + 0.016), (3.0 * x, 0.1, 1)) for x, y in ((0, 0.392), (0, 0.306), (0, 0.238), (0.076, 0.306), (-0.076, 0.306))]
for i in range(9):
    a = math.radians(48 + 264 * i / 8)
    x, z = sup(math.pi / 2 - a, 0.246, 0.246, 2.2)
    R.append((band @ Vector((x, 0, z)), (x, 0, z)))
add('bandrivets', 'head', rivets(R, 0.014), purple(0.2, 0.4), outline=False)
V, F = ellipsoid(0.200, 0.140, 0.200, 24, 9)
add('skull', 'head', (V, F), gold(0.24, 0.46), hull=0.4).xf(trs((0, 0.318, -0.012)))


def crest(name, x, z, length, width, roll, pitch=0.0, yaw=0.0, turn=1, y=0.33, thick=0.018):
    add(name, 'head', bolt(length, width, thick, turn), lit, glow=True, sharp=20, hull=1.0, thin=0.008).xf(trs((x, y, z), (pitch, yaw, roll)))


# Five in front, the tallest in the middle; four behind, turned to be seen from the side
crest('bolt0', -0.010, 0.080, 0.560, 0.340, 0.02, -0.10, 0.0, 1, 0.34, 0.024)
crest('bolt1', -0.110, 0.060, 0.350, 0.250, 0.34, -0.10, -0.25, -1)
crest('bolt2', 0.112, 0.060, 0.370, 0.260, -0.36, -0.10, 0.25, 1)
crest('bolt3', -0.172, 0.010, 0.300, 0.220, 0.72, -0.06, -0.50, -1, 0.30)
crest('bolt4', 0.174, 0.010, 0.320, 0.230, -0.74, -0.06, 0.50, 1, 0.30)
crest('bolt5', -0.070, -0.060, 0.460, 0.290, 0.18, -0.34, 0.75, -1, 0.34, 0.021)
crest('bolt6', 0.076, -0.070, 0.430, 0.280, -0.22, -0.40, -0.75, 1, 0.34, 0.021)
crest('bolt7', 0.0, -0.150, 0.400, 0.280, 0.0, -0.62, 0.0, -1, 0.31, 0.021)
crest('bolt8', 0.0, -0.030, 0.420, 0.270, 0.0, -0.30, 1.40, 1, 0.38, 0.021)

for q in P:
    q.xf(trs(s=(1.13, 1.13, 1.13)))

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.185), (0.074, 0.212), (0.064, 0.222), (0.074, 0.232), (0.070, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.104, 0.084, 0.0), (-0.098, 0.132, 0.108, 0.0), (-0.070, 0.156, 0.124, 0.004), (-0.030, 0.180, 0.138, 0.008), (0.020, 0.201, 0.150, 0.012),
     (0.070, 0.214, 0.158, 0.012), (0.115, 0.210, 0.154, 0.008), (0.152, 0.186, 0.138, 0.002), (0.178, 0.150, 0.116, 0.0), (0.192, 0.106, 0.090, 0.0)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.5, 24) for y, rx, rz, cz in T]), gold(-0.12, 0.19), sharp=60)
front = onto(Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(T)]), None), fallback=0.05)
add('collar', 'chest', lathe([(0.080, 0.150), (0.146, 0.160), (0.152, 0.176), (0.130, 0.200), (0.098, 0.214), (0.080, 0.202)], 22, 0, sz=0.88, cap=False), purple(0.14, 0.22))
R = []
for i in range(12):
    a = TAU * (i + 0.5) / 12
    R.append(((math.sin(a) * 0.144, 0.189, math.cos(a) * 0.144 * 0.88), (math.sin(a), 0.9, math.cos(a))))
add('collarrivets', 'chest', rivets(R, 0.0095), purple(0.15, 0.20), outline=False)
# The hem of the breastplate
add('hem', 'chest', lathe([(0.100, -0.116), (0.138, -0.116), (0.154, -0.104), (0.158, -0.086), (0.150, -0.074), (0.110, -0.074)], 22, 0, sz=0.83, n=2.4, cap=False), purple(-0.12, -0.07), hull=0.5)


def pec(sd, t):
    # The gold halves of the breastplate, each with a bolt let in
    o = [(0.014, 0.140), (0.096, 0.146), (0.166, 0.112), (0.182, 0.040, 's'), (0.166, -0.040), (0.100, -0.066), (0.014, -0.070)]
    add(f'pec{t}', 'chest', plate(curve([(sd * q[0], *q[1:]) for q in o], 0.03), front, h=0.014, depth=0.016, bevel=0.007, grid=0.04), gold(-0.09, 0.16), hull=0.5)
    m = Matrix.Rotation(sd * -0.30, 2)
    q = [m @ Vector((sd * (x - 0.03) * 0.084, (y - 0.5) * 0.098)) + Vector((sd * 0.112, 0.068)) for x, y in BOLT]
    add(f'mark{t}', 'chest', plate(curve([tuple(p) for p in q], 0.2), front, h=0.021, depth=0.0, bevel=0.003, grid=0), lambda v, n, tag, ao, curv: ramp([(0, '#58d4ff'), (1, '#e8ffff')], (v.y - 0.02) / 0.10), glow=True, outline=False)


both(pec)
disc = lambda r, cy=0.006: [Vector((math.cos(TAU * i / 22) * r, cy + math.sin(TAU * i / 22) * r)) for i in range(22)]  # noqa: E731
over = lambda k: (lambda x, y: front(0, 0.006) + k - 0.7 * x * x)  # noqa: E731
add('corering', 'chest', plate(disc(0.068), over(0.014), h=0.013, depth=0.04, bevel=0.008, grid=0), purple(-0.07, 0.08), hull=0.7)
add('core', 'chest', plate(disc(0.050), over(0.027), h=0.004, depth=0.01, bevel=0.004, grid=0.02, dome=0.010),
    lambda v, n, tag, ao, curv: ramp([(0, '#b8f8ff'), (0.6, '#5fdcf8'), (1, '#2a9ade')], math.hypot(v.x, v.y - 0.006) / 0.05), glow=True, outline=False)
q = [((x - 0.03) * 0.086, 0.006 + (y - 0.5) * 0.084) for x, y in BOLT]
add('corebolt', 'chest', plate(curve(q, 0.2), over(0.041), h=0.006, depth=0.008, bevel=0.002, grid=0), flat('#ffffff'), glow=True, outline=False)


def pauldron(sd, t):
    # A gold cap in a riveted purple rim, a tesla coil standing on it
    at = trs((sd * 0.296, 0.098, -0.004), (0, 0, -sd * 0.42))
    add(f'pad{t}', 'chest', ellipsoid(0.112, 0.098, 0.116, 18, 10), gold(0.0, 0.19)).xf(at)
    add(f'padrim{t}', 'chest', lathe([(0.092, -0.062), (0.118, -0.058), (0.128, -0.042), (0.128, -0.018), (0.116, -0.008), (0.098, -0.012)], 18, 0, cap=False), purple(0.0, 0.14), hull=0.6).xf(at)
    R = []
    for i in range(8):
        a = TAU * (i + 0.5) / 8
        R.append((at @ Vector((math.cos(a) * 0.128, -0.030, math.sin(a) * 0.128)), at.to_3x3() @ Vector((math.cos(a), 0, math.sin(a)))))
    add(f'padrivets{t}', 'chest', rivets(R, 0.010), purple(0.0, 0.12), outline=False)
    # On the outer back of the cap: an arm swung up passes in front of it
    top = at @ trs((sd * 0.010, 0.088, -0.030), (-0.30, 0, sd * 0.10))
    coil(f'coil{t}', 'chest', top, 1.12)
    tip = top @ Vector((0, 0.128, 0))
    EXTRA['arcs'] += [2, *(round(x, 4) for x in tip), 0.022, sd * 0.35, 0.8, 0.0, 0.19, 3]


both(pauldron)

# His back: a generator, its slits lit, two small coils on top
back = trs((0, 0.050, -0.160), (0.10, 0, 0))
add('pack', 'chest', rbox(0.206, 0.185, 0.074, 0.022), purple(-0.04, 0.14)).xf(back)
add('packplate', 'chest', rbox(0.150, 0.140, 0.030, 0.010, 1), gold(-0.03, 0.12), hull=0.5).xf(back @ trs((0, -0.002, -0.030)))
for i in range(3):
    add(f'slit{i}', 'chest', rbox(0.110 - 0.014 * i, 0.018, 0.02, 0.006, 1), lambda v, n, tag, ao, curv: ramp([(0, '#efffff'), (1, '#56cdf6')], abs(v.x) / 0.06), glow=True, outline=False).xf(back @ trs((0, 0.040 - 0.040 * i, -0.040)))
both(lambda sd, t: coil(f'packcoil{t}', 'chest', back @ trs((sd * 0.066, 0.094, 0.0), (-0.45, 0, -sd * 0.25)), 0.80, 7))

add('waist', 'spine', lathe([(0.0, -0.080), (0.100, -0.080), (0.108, -0.050), (0.096, -0.036), (0.110, -0.022), (0.112, 0.006), (0.098, 0.018), (0.112, 0.032), (0.112, 0.095)], 16, 0, sz=0.86, cap=False), dark(-0.08, 0.1), sharp=60)
H = [(0.066, 0.132, 0.110), (0.044, 0.152, 0.124), (0.008, 0.158, 0.128), (-0.030, 0.142, 0.122), (-0.064, 0.100, 0.108), (-0.090, 0.060, 0.086), (-0.100, 0.030, 0.050)]
PELVIS = add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 24) for y, rx, rz in H]), gold(-0.1, 0.08), sharp=60)
add('belt', 'hips', lathe([(0.118, 0.026), (0.156, 0.024), (0.167, 0.036), (0.164, 0.070), (0.148, 0.082), (0.118, 0.082)], 22, 0, sz=0.83, cap=False), purple(0.02, 0.08), hull=0.6)
R = []
for i in range(10):
    a = math.radians(40 + 280 * i / 9)
    R.append(((math.sin(a) * 0.166, 0.052, math.cos(a) * 0.166 * 0.83), (math.sin(a), 0, math.cos(a))))
add('beltrivets', 'hips', rivets(R, 0.0095), purple(0.03, 0.07), outline=False)
add('buckle', 'hips', plate(curve([(-0.044, 0.088), (0.044, 0.088), (0.056, 0.052), (0.040, 0.012), (-0.040, 0.012), (-0.056, 0.052)], 0.03), lambda x, y: 0.138 - 1.2 * x * x, h=0.020, depth=0.04, bevel=0.010, grid=0.04, dome=0.004), gold(0.01, 0.09), hull=0.7)

# ── Arms: copper windings, and a ball of lightning for a hand ───────────────


def arm(sd, t):
    sh, el = f'shoulder{t}', f'elbow{t}'
    add(f'arm{t}', sh, lathe([(0.0, -0.02), (0.056, -0.03), (0.056, -0.088), (0.048, -0.096), (0.056, -0.104), (0.053, -0.215)], 13, 0, cap=False), dark(-0.22, 0.0), hull=0.6)
    # The flange at the elbow
    add(f'flange{t}', el, lathe([(0.0, 0.052), (0.062, 0.052), (0.094, 0.036), (0.118, 0.016), (0.124, -0.004), (0.122, -0.030), (0.108, -0.040), (0.0, -0.044)], 20, 0), purple(-0.04, 0.05), sharp=45, hull=0.7)
    # Five windings
    C = [(0.0, -0.030), (0.082, -0.034)]
    for i in range(5):
        y = -0.038 - 0.023 * i
        C += [(0.088, y), (0.105, y - 0.0115)]
    add(f'winding{t}', el, lathe(C + [(0.088, -0.153), (0.082, -0.158)], 14, 0, cap=False), lambda v, n, tag, ao, curv: mix(rgb('#7a3012'), copper(-0.16, 0.0)(v, n, tag, ao, curv), (math.hypot(v.x, v.z) - 0.088) / 0.012), sharp=80, hull=0.4)
    # The cuff that holds the ball
    add(f'cuff{t}', el, lathe([(0.080, -0.146), (0.122, -0.146), (0.134, -0.158), (0.136, -0.192), (0.124, -0.208), (0.100, -0.212)], 22, 0, cap=False), purple(-0.21, -0.14), hull=0.8)
    R = []
    for i in range(8):
        a = TAU * (i + 0.5) / 8
        d = Vector((math.cos(a), 0, math.sin(a)))
        R += [(d * 0.136 + Vector((0, -0.176, 0)), d), (d * 0.123 + Vector((0, -0.014, 0)), d)]
    add(f'cuffrivets{t}', el, rivets(R, 0.0105), purple(-0.2, 0.02), outline=False)
    add(f'glassring{t}', el, lathe([(0.070, -0.198), (0.104, -0.202), (0.110, -0.214), (0.102, -0.226), (0.080, -0.226)], 18, 0, cap=False), flat('#a9d6ff'), glow=True, outline=False)
    V, F = ellipsoid(0.098, 0.092, 0.098, 16, 10)
    ball = Vector((0, -0.268, 0))
    add(f'ball{t}', el, (V, F), lambda v, n, tag, ao, curv: ramp([(0, '#7fe4ff'), (0.35, '#c4f8ff'), (0.7, '#ffffff')], (-0.19 - v.y) / 0.17), glow=True, hull=0.5, thin=0.006).xf(Matrix.Translation(ball))
    # Copper cables looping from flange to cuff, front and back
    add(f'cables{t}', el, merge([tube(bow((sd * 0.052, 0.004, z * 0.104), (sd * 0.056, -0.176, z * 0.118), (sd * 0.030, 0, z * 0.066), 10), 0.0125, 5, 0.14) for z in (-1, 1)]), copper(-0.18, 0.02), hull=0.5)
    # Lightning crawling off the ball
    EXTRA['arcs'] += [5 if sd < 0 else 7, *ball, 0.098, 0.0, -0.55, 0.0, 0.17, 6]


both(arm)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee, foot, A = f'hip{t}', f'knee{t}', f'foot{t}', 0.225
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 14, 8), dark(-0.07, 0.07), hull=0.5)
    add(f'thigh{t}', hip, lathe([(0.0, -0.01), (0.068, -0.02), (0.070, -0.085), (0.058, -0.094), (0.068, -0.103), (0.062, -0.235)], 13, 0, cap=False), dark(-0.24, 0.0), hull=0.6)
    add(f'shin{t}', knee, lathe([(0.0, -0.010), (0.080, -0.010), (0.090, -0.040), (0.098, -0.110), (0.107, -0.180), (0.108, -0.235)], 16, 0, sz=1.03, cap=False), purple(-0.24, 0.0), sharp=45)
    add(f'kneering{t}', knee, lathe([(0.060, 0.022), (0.084, 0.024), (0.100, 0.012), (0.104, -0.010), (0.094, -0.028), (0.070, -0.030)], 14, 0, cap=False), dark(-0.03, 0.03), hull=0.5)
    # Knee: a blunt gold plate
    o = [(0.040, 0.074), (0.066, 0.040), (0.066, -0.030), (0.034, -0.072)]
    add(f'kneecap{t}', knee, plate(curve(o + [(-x, y) for x, y in o[::-1]], 0.032), lambda x, y: 0.100 - 4.0 * x * x + 0.04 * y, h=0.024, depth=0.038, bevel=0.012, grid=0.04, dome=0.006), gold(-0.07, 0.08), hull=0.6)
    # A steel stud on the outside of the shaft
    m = trs((sd * 0.098, -0.150, 0.0), (0, 0, -sd * math.pi / 2))
    add(f'stud{t}', knee, lathe([(0.0, -0.01), (0.040, -0.01), (0.040, 0.014), (0.026, 0.022), (0.022, 0.016), (0.0, 0.018)], 11, 0), coat('#b9b8cc', '#7c7b94', '#403f56', -0.19, -0.11, edge='#ececf6', edge_k=0.6), hull=0.5).xf(m)
    # The boot turns on the ankle joint (drawn from the knee)
    add(f'ankle{t}', knee, lathe([(0.090, -0.020), (0.114, -0.022), (0.124, -0.010), (0.124, 0.010), (0.114, 0.022), (0.090, 0.020)], 16, 0, cap=False), purple(-0.24, -0.16), hull=0.5).xf(trs((0, -0.198, 0.004), (0.20, 0, 0), (1, 1, 1.02)))
    B = -0.309
    S = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.102, -0.180), (0.096, 0.104, -0.190), (0.134, 0.101, -0.203),
         (0.170, 0.090, -0.220), (0.196, 0.070, -0.240), (0.212, 0.044, -0.260), (0.217, 0.018, -0.278)]
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, A + B) for z, rx, top in S]), purple(A - 0.32, A - 0.17), sharp=60)
    # (0.955: the two soles stand 4 mm apart, never through each other)
    sole = [(x * 0.955, z) for x, z in ((0.052, -0.122), (0.110, -0.096), (0.112, 0.030), (0.114, 0.130), (0.086, 0.230))]
    o = curve([(x, z, 's') for x, z in sole] + [(-x, z, 's') for x, z in sole[::-1]], 0.052)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n, c0 = len(o), len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), coat('#5a3a8e', '#38205f', '#1e1138', A - 0.34, A - 0.30))


both(leg)

SC = finish(P, BONES, 'VoltMaster', lambda b: 'torso' if b in TORSO else b)
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:14])
