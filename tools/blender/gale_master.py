"""
The Gale Master, sculpted after the reference painting
(promotion/hero/gale-master.jpeg, roadmap #3d-gale): sea-green armour in silver
trim, a crest, shoulders and a cape of white feathers, winged ears, a dark
respirator under slanted mint eyes, a jet turbine for each hand and a whirl of
wind in his chest. Same skeleton as every Master, so every pose moves him.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/gale_master.py').read(), 'gale', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "GaleMaster" (and touches no other); `export_sculpt.py`
reads the scene, hand edits included (hand it this script's ORDER and EXTRA).
`L` is x < 0.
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
FAN_Y = -0.216
SWIRL = (0, 0.010, 0.190)
# Three bones of his own after the Masters': they turn all the time, whatever
# he does (src/game/models/sculpted.ts). `spin`, one after the other: the bone
# it hangs on, where, the axis, how fast (radians a second)
SPUN = [('fanL', 'elbowL', (0, FAN_Y, 0)), ('fanR', 'elbowR', (0, FAN_Y, 0)), ('swirl', 'chest', SWIRL)]
ORDER = [b[0] for b in BONES] + [b[0] for b in SPUN]
# (`light`: his body lit this much more, so the white stays white in the shade)
EXTRA = {'light': [1.42, 1.42, 1.42], 'spin': [5, *SPUN[0][2], 0, 1, 0, -8.5, 7, *SPUN[1][2], 0, 1, 0, 8.5, 2, *SWIRL, 0, 0, 1, -2.6]}


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


def teal(y0, y1, **k):
    return coat('#4acbac', '#148370', '#063634', y0, y1, edge='#c8fff0', edge_k=0.5, crease='#06302e', **k)


def moss(y0, y1, **k):
    return coat('#2c6a62', '#154540', '#082424', y0, y1, edge='#9fd4b4', edge_k=0.45, crease='#081c1a', **k)


def silver(y0, y1, **k):
    return coat('#ffffff', '#dfe8ee', '#8496a4', y0, y1, edge='#ffffff', edge_k=0.6, crease='#2c4450', **k)


def dark(y0, y1, **k):
    return coat('#4b5560', '#2a323b', '#141a20', y0, y1, edge='#8c9cab', **k)


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


def mint(r, cx=0.0, cy=0.0):
    """Light: white in the middle, mint to the rim."""
    return lambda v, n, tag, ao, curv: ramp([(0, '#ffffff'), (0.45, '#cffff0'), (0.8, '#6ff5cc'), (1, '#2fcfa2')], math.hypot(v.x - cx, v.y - cy) / r)


# ── Feathers ────────────────────────────────────────────────────────────────

ROWS = [(0.0, 0.16, 0.16), (0.10, 0.60, 0.60), (0.27, 0.95, 0.92), (0.45, 0.98, 1.0), (0.475, 0.62, 0.97), (0.63, 0.84, 0.86), (0.655, 0.80, 0.50), (0.85, 0.46, 0.50)]
SHORT = [(0.0, 0.2, 0.2), (0.14, 0.72, 0.72), (0.40, 1.0, 1.0), (0.62, 0.86, 0.86), (0.65, 0.84, 0.54), (0.86, 0.42, 0.44)]


def feather(base, up, side, length, width, curl=0.0, sweep=0.0, turn=1, rows=ROWS, thick=0.13):
    """One feather: a quill's ridge down both faces, the vane split once on each
    side. `side`: the way its width runs; it curls towards its face and sweeps
    along `side`. Tag: how far along, + 10 on the ridge."""
    base, up, side = Vector(base), Vector(up).normalized(), Vector(side)
    side = (side - up * side.dot(up)).normalized()
    out = up.cross(side)
    R, T = [], []
    for t, a, b in rows:
        if turn < 0:
            a, b = b, a
        c = base + up * length * t + out * curl * length * t * t + side * sweep * length * t * t
        h = max(0.0035, width * thick * (1 - 0.75 * t))
        R.append([c - side * width * a, c + out * h, c + side * width * b, c - out * h])
        T += [t, 10 + t, t, 10 + t]
    V, F = loft(R, True, False)
    tip = len(V)
    V.append(base + up * length + out * curl * length + side * sweep * length)
    k = (len(rows) - 1) * 4
    F += [(tip, k + j, k + (j + 1) % 4) for j in range(4)]
    return V, F, T + [0.0, 1.0]


def plume(v, n, tag, ao, curv):
    """White feathers: a grey quill, grey-blue where they root."""
    t = tag - 10 if tag > 5 else tag
    c = mix(rgb('#9db4c2'), rgb('#ffffff'), min(1, t * 3.4))
    if tag > 5:
        c = mix(c, rgb('#a3b8c6'), 0.5 * (1 - t * 0.6))
    return mix(c, rgb('#4d6a7a'), (1 - ao) * 0.42)


def fan(items):
    return merge([feather(**q) for q in items])


# ── Head ────────────────────────────────────────────────────────────────────

# The brow dips to a point between the eyes: that is his scowl
HG = helmet_geo([(0, 0.004), (0.086, 0.046), (0.160, 0.080), (0.172, 0.014), (0.160, -0.060), (0.104, -0.096), (0.096, -0.150), (0.064, -0.190), (0.0, -0.200)], steps=8)
SHELL, LIP = teal(-0.04, 0.36), rgb('#a8f4dc')
MASK = rgb('#10161a')


def shell(v, n, tag, ao, curv):
    # Under the mouth the black runs on over the rim, down to the throat
    if abs(v.x) < 0.120 and v.y < 0.040 and v.z > 0.05:
        return MASK
    return mix(LIP, rgb('#137a68'), max(0, 0.2 - v.y) * 3) if tag > 0.5 else SHELL(v, n, tag, ao, curv)


add('helmet', 'head', HG, shell, sharp=50)
V, F = ellipsoid(0.19, 0.192, 0.196, 20, 12)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.002)) for v in V], F), coat('#1d2a30', '#10191d', '#080d10', 0.0, 0.36, edge='#33454e', edge_k=0.5), outline=False)
face = onto(FACE)

# The respirator: a dark snout with a hard ridge down it and slits each side
snout = lambda x, y: face(0, 0.06) + 0.036 - 0.46 * abs(x) - 0.10 * (0.06 - y)  # noqa: E731
o = [(0.0, 0.158), (0.026, 0.112), (0.086, 0.092), (0.092, 0.036), (0.058, -0.020), (0.0, -0.034)]
V, F = plate(curve(o + [(-x, y) for x, y in o[-2:0:-1]], 0.032), snout, h=0.014, depth=0.075, bevel=0.009, grid=0.030)
add('respirator', 'head', (V, F), coat('#77848f', '#444f59', '#1f272e', -0.03, 0.13, edge='#b4c4d0', edge_k=0.6), sharp=30, hull=0.6)


def head_parts(sd, t):
    S = []
    for i in range(3):
        y = 0.050 - 0.021 * i
        w = 0.060 - 0.010 * i
        q = [(sd * 0.024, y + 0.004), (sd * w, y + 0.012), (sd * w, y + 0.002), (sd * 0.024, y - 0.005)]
        S.append(plate(curve(q, 0.05), snout, h=0.0165, depth=0.0, bevel=0.0015, grid=0))
    add(f'slits{t}', 'head', merge(S), flat('#0c1114'), outline=False)
    # Eyes: blades of light, high outside, cut off by the brow
    e = [(0.024, 0.160), (0.066, 0.120, 's'), (0.112, 0.114, 's'), (0.148, 0.150, 's'), (0.158, 0.228), (0.090, 0.200)]
    add(f'eye{t}', 'head', plate(curve([(sd * q[0], *q[1:]) for q in e], 0.018), face, h=0.012, depth=0.012, bevel=0.005, grid=0.022), mint(0.072, sd * 0.094, 0.160), glow=True, outline=False)
    # Cheek guards: sea green, from the ear down to the chin, three vents in each
    g = [(0.106, 0.098), (0.166, 0.130), (0.198, 0.114), (0.190, 0.044), (0.150, -0.024), (0.092, -0.042), (0.102, 0.030)]
    add(f'cheek{t}', 'head', plate(curve([(sd * x, y) for x, y in g], 0.034), helm_front, h=0.022, depth=0.02, bevel=0.009, grid=0.030), teal(-0.06, 0.14), hull=0.5)
    S = []
    for i in range(3):
        x = 0.128 + 0.018 * i
        q = [(sd * x, 0.076 + 0.006 * i), (sd * (x + 0.007), 0.078 + 0.006 * i), (sd * (x + 0.002), 0.026 + 0.010 * i), (sd * (x - 0.005), 0.024 + 0.010 * i)]
        S.append(plate(curve(q, 0.05), helm_front, h=0.0245, depth=0.0, bevel=0.0012, grid=0))
    add(f'vents{t}', 'head', merge(S), flat('#0a2a28'), outline=False)
    # Ears: a silver drum, a green ring, a silver boss
    m = trs((sd * 0.214, 0.170, -0.012), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.0, -0.02), (0.082, -0.02), (0.090, 0.008), (0.082, 0.034), (0.064, 0.040), (0.056, 0.026), (0.0, 0.026)], 18, 0), silver(0.08, 0.26)).xf(m)
    add(f'earring{t}', 'head', lathe([(0.0, 0.016), (0.055, 0.018), (0.053, 0.032), (0.036, 0.036), (0.032, 0.028), (0.0, 0.028)], 16, 0), teal(0.11, 0.23), outline=False).xf(m)
    add(f'earboss{t}', 'head', lathe([(0.0, 0.018), (0.024, 0.024), (0.022, 0.040), (0.012, 0.047), (0.0, 0.049)], 12, 0), silver(0.14, 0.20), outline=False).xf(m)
    # A wing sweeps up and back off each ear
    W = []
    for i, (a, l, w) in enumerate(((0.16, 0.350, 0.046), (0.46, 0.330, 0.045), (0.80, 0.275, 0.042), (1.16, 0.205, 0.036))):
        W.append(dict(base=(sd * (0.232 - 0.004 * i), 0.226 - 0.018 * i, -0.030 - 0.016 * i), up=(sd * (0.44 - 0.03 * i), math.cos(a), -math.sin(a)), side=(sd * (0.75 - 0.30 * i), 0, 0.80), length=l, width=w * 1.28, curl=0.10 * sd, turn=1, rows=SHORT))
    add(f'earwing{t}', 'head', fan(W), plume, sharp=24, hull=0.8, thin=0.006)


both(head_parts)

# A silver band round the helmet, drawn up to a peak and down between the eyes
band = trs((0, 0.300, -0.006), (-0.06, 0, 0))
add('band', 'head', lathe([(0.196, -0.030), (0.230, -0.034), (0.242, -0.024), (0.244, 0.0), (0.240, 0.020), (0.228, 0.030), (0.196, 0.028)], 22, 0, n=2.2, cap=False), silver(0.25, 0.34), sharp=50, hull=0.7, thin=0.004).xf(band)
brow = lambda x, y: 0.252 - 1.75 * x * x - 0.30 * max(0, y - 0.31) - 0.35 * max(0, 0.27 - y)  # noqa: E731
o = [(0.0, 0.396), (0.034, 0.342), (0.128, 0.350), (0.136, 0.268), (0.052, 0.250), (0.0, 0.192)]
add('visor', 'head', plate(curve(o + [(-x, y) for x, y in o[-2:0:-1]], 0.032), brow, h=0.016, depth=0.036, bevel=0.009, grid=0.036), silver(0.19, 0.40), hull=0.6)
o = [(0.0, 0.322), (0.070, 0.330), (0.074, 0.312), (0.0, 0.262)]
add('chevron', 'head', plate(curve(o + [(-x, y) for x, y in o[-2:0:-1]], 0.04), brow, h=0.024, depth=0.0, bevel=0.005, grid=0), teal(0.25, 0.34), outline=False)
V, F = ellipsoid(0.200, 0.140, 0.200, 20, 8)
add('skull', 'head', (V, F), teal(0.24, 0.46), hull=0.4).xf(trs((0, 0.318, -0.012)))
# The ridge the crest stands on
add('ridge', 'head', ellipsoid(0.036, 0.040, 0.170, 10, 10), silver(0.38, 0.48), hull=0.5).xf(trs((0, 0.428, -0.040), (-0.16, 0, 0)))


# The crest: rows of feathers from the brow to the nape, each leaning further back
C = []
for z, y, pitch, length, face_z, rolls in ((0.142, 0.402, -0.06, 0.300, 0.35, (-0.46, 0.02, 0.48)), (0.045, 0.450, 0.26, 0.450, 0.8, (-0.52, -0.16, 0.20, 0.56)),
                                   (-0.030, 0.452, 0.56, 0.490, 1.8, (-0.40, 0.04, 0.42)), (-0.100, 0.430, 0.94, 0.450, 2.6, (-0.30, 0.32)), (-0.160, 0.385, 1.34, 0.370, 3.0, (-0.20, 0.22))):
    for i, r in enumerate(rolls):
        C.append(dict(base=(0.052 * r / 0.5, y - 0.03, z), up=(math.sin(r), math.cos(r) * math.cos(pitch), -math.cos(r) * math.sin(pitch)), side=(1, 0, face_z * (1 if r > 0 else -1)),
                      length=length * (1 - 0.22 * abs(r)), width=0.062, curl=-0.10, sweep=0.10 * (1 if r > 0 else -1), turn=1 if r > 0 else -1))
add('crest', 'head', fan(C), plume, sharp=24, hull=0.68, thin=0.006)

for q in P:
    q.xf(trs(s=(1.13, 1.13, 1.13)))

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.185), (0.074, 0.212), (0.064, 0.222), (0.074, 0.232), (0.070, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.104, 0.084, 0.0), (-0.098, 0.132, 0.108, 0.0), (-0.070, 0.156, 0.124, 0.004), (-0.030, 0.180, 0.138, 0.008), (0.020, 0.201, 0.150, 0.012),
     (0.070, 0.214, 0.158, 0.012), (0.115, 0.210, 0.154, 0.008), (0.152, 0.186, 0.138, 0.002), (0.178, 0.150, 0.116, 0.0), (0.192, 0.106, 0.090, 0.0)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.5, 24) for y, rx, rz, cz in T]), teal(-0.14, 0.19), sharp=60)
front = onto(Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(T)]), None), fallback=0.05)
add('collar', 'chest', lathe([(0.080, 0.150), (0.150, 0.158), (0.158, 0.174), (0.136, 0.200), (0.100, 0.216), (0.080, 0.204)], 20, 0, sz=0.88, cap=False), silver(0.14, 0.22))
R = []
for i in range(10):
    a = TAU * (i + 0.5) / 10
    R.append(((math.sin(a) * 0.148, 0.189, math.cos(a) * 0.148 * 0.88), (math.sin(a), 0.9, math.cos(a))))
add('collarrivets', 'chest', rivets(R, 0.0095), silver(0.15, 0.20), outline=False)
# The silver hem of the breastplate, drawn down to a point in front
add('hem', 'chest', lathe([(0.100, -0.112), (0.138, -0.112), (0.156, -0.100), (0.160, -0.086), (0.152, -0.076), (0.110, -0.076)], 20, 0, sz=0.83, n=2.4, cap=False), silver(-0.12, -0.07), hull=0.5)


def pec(sd, t):
    # The breastplate's halves, a panel line between them, three slits low on each side
    o = [(0.012, 0.142), (0.096, 0.148), (0.168, 0.112), (0.184, 0.040, 's'), (0.168, -0.040), (0.100, -0.070), (0.012, -0.074)]
    add(f'pec{t}', 'chest', plate(curve([(sd * q[0], *q[1:]) for q in o], 0.03), front, h=0.016, depth=0.016, bevel=0.007, grid=0.04), teal(-0.10, 0.17), hull=0.5)
    # A silver bar along the lower edge, rising to the side
    o = [(0.080, -0.052), (0.172, -0.010), (0.176, -0.032), (0.106, -0.076), (0.060, -0.080)]
    add(f'bar{t}', 'chest', plate(curve([(sd * x, y) for x, y in o], 0.03), front, h=0.024, depth=0.006, bevel=0.005, grid=0), silver(-0.09, 0.0), hull=0.5)
    S = []
    for i in range(3):
        x, y = 0.128 + 0.012 * i, 0.054 - 0.020 * i
        q = [(sd * x, y + 0.004), (sd * (x + 0.034 - 0.006 * i), y + 0.012), (sd * (x + 0.034 - 0.006 * i), y + 0.003), (sd * x, y - 0.005)]
        S.append(plate(curve(q, 0.05), front, h=0.0185, depth=0.0, bevel=0.0012, grid=0))
    add(f'chestvents{t}', 'chest', merge(S), flat('#0a2a28'), outline=False)


both(pec)
# The whirl of wind in his chest: a lens in a silver ring, three arms that turn in it
CY = SWIRL[1]
disc = lambda r, cy=CY: [Vector((math.cos(TAU * i / 24) * r, cy + math.sin(TAU * i / 24) * r)) for i in range(24)]  # noqa: E731
over = lambda k: (lambda x, y: front(0, CY) + k - 0.7 * (x * x + (y - CY) ** 2))  # noqa: E731
add('corering', 'chest', plate(disc(0.078), over(0.014), h=0.014, depth=0.04, bevel=0.008, grid=0), silver(-0.07, 0.09), hull=0.7)
add('core', 'chest', plate(disc(0.060), over(0.027), h=0.004, depth=0.01, bevel=0.004, grid=0.02, dome=0.006),
    lambda v, n, tag, ao, curv: ramp([(0, '#7df7d2'), (0.5, '#2fc49c'), (1, '#0f7a66')], math.hypot(v.x, v.y - CY) / 0.06), glow=True, outline=False)
A = []
for i in range(3):
    outer, inner = [], []
    for j in range(7):
        k = j / 6
        a = TAU * i / 3 + 3.5 * k
        r, w = 0.006 + 0.046 * k, 0.0085 * math.sin(math.pi * (0.12 + 0.80 * k)) ** 0.8
        outer.append(Vector((math.cos(a) * (r + w), math.sin(a) * (r + w))))
        inner.append(Vector((math.cos(a) * max(0.001, r - w), math.sin(a) * max(0.001, r - w))))
    A.append(plate(outer + inner[::-1], lambda x, y: over(0.036)(x, y + CY) - SWIRL[2], h=0.005, depth=0.004, bevel=0.0012, grid=0))
add('whirl', 'swirl', merge(A), lambda v, n, tag, ao, curv: mix(rgb('#ffffff'), rgb('#c4ffee'), math.hypot(v.x, v.y) / 0.05), glow=True, outline=False)


def pauldron(sd, t):
    # A sea-green cap in a broad silver rim, a silver bolt in front, feathers behind
    at = trs((sd * 0.296, 0.098, -0.004), (0, 0, -sd * 0.42))
    add(f'pad{t}', 'chest', ellipsoid(0.112, 0.094, 0.116, 16, 8), teal(0.0, 0.19)).xf(at)
    add(f'padrim{t}', 'chest', lathe([(0.092, -0.066), (0.120, -0.062), (0.132, -0.046), (0.132, -0.014), (0.118, -0.002), (0.098, -0.008)], 18, 0, cap=False), silver(-0.02, 0.14), hull=0.6).xf(at)
    m = at @ trs((sd * 0.030, -0.026, 0.126), (math.pi / 2, 0, 0))
    add(f'padbolt{t}', 'chest', lathe([(0.0, -0.01), (0.034, -0.01), (0.036, 0.010), (0.028, 0.017), (0.020, 0.013), (0.016, 0.019), (0.0, 0.021)], 14, 0), silver(0.03, 0.12), hull=0.5).xf(m)
    W = []
    for i, (a, l) in enumerate(((0.10, 0.200), (0.46, 0.245), (0.84, 0.255), (1.22, 0.235), (1.60, 0.195))):
        W.append(dict(base=(sd * (0.292 + 0.014 * i), 0.156 - 0.018 * i, -0.052 - 0.006 * i), up=(sd * math.sin(a), math.cos(a), -0.42), side=(sd * math.cos(a), -math.sin(a), 0.25), length=l, width=0.040, curl=-0.14 * sd, turn=sd, rows=SHORT))
    add(f'padwing{t}', 'chest', fan(W), plume, sharp=24, hull=0.8, thin=0.006)


both(pauldron)

# His back: a green housing with lit louvres; the cape hangs from it
back = trs((0, 0.050, -0.160), (0.10, 0, 0))
add('pack', 'chest', rbox(0.206, 0.185, 0.074, 0.022), teal(-0.04, 0.14)).xf(back)
add('packplate', 'chest', rbox(0.150, 0.140, 0.030, 0.010, 1), silver(-0.03, 0.12), hull=0.5).xf(back @ trs((0, -0.002, -0.030)))
for i in range(3):
    add(f'louvre{i}', 'chest', rbox(0.110 - 0.014 * i, 0.018, 0.02, 0.006, 1), lambda v, n, tag, ao, curv: ramp([(0, '#f0fffa'), (1, '#4fe3b8')], abs(v.x) / 0.06), glow=True, outline=False).xf(back @ trs((0, 0.040 - 0.040 * i, -0.040)))


def wing(sd, t):
    # A silver arm from the housing out behind the shoulder, long feathers down
    # from it, spread like a cape, and a row of short ones over their roots
    arm = [(sd * 0.080, 0.092, -0.190), (sd * 0.170, 0.128, -0.226), (sd * 0.260, 0.126, -0.244), (sd * 0.340, 0.078, -0.250)]
    add(f'wingarm{t}', 'chest', tube([tuple(p) for p in arm], 0.022, 7), silver(0.05, 0.16), hull=0.6)

    def at(k):
        q = k * (len(arm) - 1)
        i = min(len(arm) - 2, int(q))
        return Vector(arm[i]).lerp(Vector(arm[i + 1]), q - i)
    W = []
    n = 8
    for i in range(n):
        k = i / (n - 1)
        a = 0.06 + 0.56 * k
        W.append(dict(base=at(0.10 + 0.90 * k) + Vector((0, 0.0, -0.004 - 0.009 * (i % 2))), up=(sd * math.sin(a), -math.cos(a), -0.26 + 0.10 * k), side=(math.cos(a), sd * math.sin(a), 0.10 * sd),
                      length=0.40 + 0.40 * math.sin(math.pi * (0.10 + 0.52 * k)), width=0.058, curl=0.10, sweep=0.07 * sd, turn=sd))
    add(f'cape{t}', 'chest', fan(W), plume, sharp=24, hull=0.8, thin=0.006)
    W = []
    for i in range(5):
        k = i / 4
        a = 0.10 + 0.66 * k
        W.append(dict(base=at(0.12 + 0.88 * k) + Vector((0, 0.012, -0.030)), up=(sd * math.sin(a), -math.cos(a), -0.30), side=(math.cos(a), sd * math.sin(a), 0.10 * sd), length=0.23 + 0.06 * k, width=0.058, curl=0.12, sweep=0.05 * sd, turn=-sd, rows=SHORT))
    add(f'coverts{t}', 'chest', fan(W), plume, sharp=24, hull=0.6, thin=0.006)


both(wing)

add('waist', 'spine', lathe([(0.0, -0.080), (0.100, -0.080), (0.108, -0.050), (0.096, -0.036), (0.110, -0.022), (0.112, 0.006), (0.098, 0.018), (0.112, 0.032), (0.112, 0.095)], 14, 0, sz=0.86, cap=False), moss(-0.1, 0.1), sharp=60)
H = [(0.066, 0.132, 0.110), (0.044, 0.152, 0.124), (0.008, 0.158, 0.128), (-0.030, 0.142, 0.122), (-0.064, 0.100, 0.108), (-0.090, 0.060, 0.086), (-0.100, 0.030, 0.050)]
add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 20) for y, rx, rz in H]), moss(-0.1, 0.08), sharp=60)
add('belt', 'hips', lathe([(0.118, 0.026), (0.156, 0.024), (0.167, 0.036), (0.164, 0.070), (0.148, 0.082), (0.118, 0.082)], 20, 0, sz=0.83, cap=False), teal(0.01, 0.08), hull=0.6)
o = [(0.046, 0.092), (0.066, 0.060), (0.036, 0.008)]
add('buckle', 'hips', plate(curve(o + [(-x, y) for x, y in o[::-1]], 0.03), lambda x, y: 0.138 - 1.2 * x * x, h=0.020, depth=0.04, bevel=0.010, grid=0.04, dome=0.004), silver(0.0, 0.10), hull=0.7)
o = [(0.026, 0.072), (0.036, 0.056), (0.020, 0.030)]
add('buckleslot', 'hips', plate(curve(o + [(-x, y) for x, y in o[::-1]], 0.03), lambda x, y: 0.138 - 1.2 * x * x, h=0.0275, depth=0.0, bevel=0.003, grid=0), teal(0.02, 0.08), outline=False)
both(lambda sd, t: add(f'hipplate{t}', 'hips', plate(curve([(sd * 0.060, 0.024), (sd * 0.128, 0.020), (sd * 0.112, -0.040), (sd * 0.050, -0.066)], 0.034), lambda x, y: 0.126 - 2.6 * x * x + 0.16 * min(0, y), h=0.014, depth=0.03, bevel=0.008, grid=0.04), teal(-0.08, 0.05), hull=0.5))

# ── Arms: a jet turbine for a hand ──────────────────────────────────────────


def blades(n, r0, r1, pitch):
    """A turbine's blades round y, each a thin twisted plate."""
    out = []
    for i in range(n):
        m = Matrix.Rotation(TAU * i / n, 4, 'Y')
        rows = []
        for r, w, p in ((r0, 0.009, pitch * 1.25), (r1, 0.017, pitch)):
            c, s = math.cos(p) * w, math.sin(p) * w
            rows.append([m @ Vector((r, y, z)) for y, z in ((s + 0.0022, c), (s - 0.0022, c), (-s - 0.0022, -c), (-s + 0.0022, -c))])
        V, F = loft(rows, False, True)
        out.append((V, F, [0.0] * 4 + [1.0] * 5))
    return merge(out)


def arm(sd, t):
    sh, el = f'shoulder{t}', f'elbow{t}'
    add(f'arm{t}', sh, lathe([(0.0, -0.02), (0.060, -0.03), (0.062, -0.088), (0.050, -0.096), (0.060, -0.104), (0.055, -0.215)], 14, 0, cap=False), moss(-0.24, 0.0), hull=0.6)
    add(f'elbowring{t}', el, lathe([(0.0, 0.050), (0.060, 0.050), (0.078, 0.040), (0.080, 0.022), (0.0, 0.018)], 16, 0), dark(0.01, 0.06), hull=0.5)
    # The gauntlet: a green cowling that widens to the intake
    add(f'cowl{t}', el, lathe([(0.0, 0.034), (0.070, 0.034), (0.098, 0.020), (0.112, -0.010), (0.119, -0.060), (0.121, -0.066), (0.116, -0.072), (0.124, -0.080), (0.129, -0.130), (0.126, -0.150), (0.0, -0.152)], 18, 0), teal(-0.17, 0.05), sharp=40, hull=0.7)
    # The silver intake ring, open in front
    add(f'intake{t}', el, lathe([(0.112, -0.136), (0.130, -0.140), (0.141, -0.156), (0.144, -0.188), (0.140, -0.222), (0.130, -0.238), (0.119, -0.236), (0.112, -0.220), (0.110, -0.170)], 22, 0, cap=False), silver(-0.24, -0.13), hull=0.8)
    # Light deep in the throat, behind the blades
    add(f'throat{t}', el, lathe([(0.0, -0.168), (0.060, -0.170), (0.116, -0.176), (0.116, -0.186), (0.060, -0.182), (0.0, -0.180)], 20, 0), lambda v, n, tag, ao, curv: ramp([(0, '#d8fff2'), (0.35, '#5fe8bf'), (0.62, '#137560'), (1, '#04201e')], math.hypot(v.x, v.z) / 0.114), glow=True, outline=False)
    add(f'blades{t}', f'fan{t}', blades(11, 0.024, 0.107, sd * 0.62), lambda v, n, tag, ao, curv: mix(rgb('#0f161b'), rgb('#7d939e'), tag), sharp=30, outline=False)
    add(f'hub{t}', f'fan{t}', lathe([(0.0, 0.018), (0.034, 0.016), (0.036, -0.006), (0.027, -0.022), (0.012, -0.034), (0.0, -0.037)], 12, 0), silver(-0.05, 0.02), outline=False)
    # Two green pods on the cowling with a light in each, a silver plate between
    for i, z in enumerate((-1, 1)):
        m = trs((sd * 0.100, -0.108, z * 0.084), (0, 0, 0))
        add(f'pod{t}{i}', el, ellipsoid(0.034, 0.052, 0.034, 8, 6), teal(-0.16, -0.05), hull=0.5).xf(m)
        add(f'podlight{t}{i}', el, ellipsoid(0.016, 0.018, 0.016, 8, 5), flat('#c9fff0'), glow=True, outline=False).xf(trs((sd * 0.124, -0.098, z * 0.104)))
    o = [(-0.030, -0.006), (0.030, -0.006), (0.038, -0.060), (0.0, -0.112), (-0.038, -0.060)]
    V, F = plate(curve(o, 0.03), lambda x, y: 0.108 - 3.4 * x * x - 0.10 * y, h=0.014, depth=0.02, bevel=0.007, grid=0)
    add(f'guard{t}', el, (V, F), silver(-0.12, 0.0), hull=0.6).xf(trs((0, 0, 0), (0, sd * math.pi / 2, 0)))


both(arm)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee, foot, A = f'hip{t}', f'knee{t}', f'foot{t}', 0.225
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 12, 6), dark(-0.07, 0.07), hull=0.5)
    add(f'thigh{t}', hip, lathe([(0.0, -0.01), (0.072, -0.02), (0.076, -0.085), (0.062, -0.094), (0.072, -0.103), (0.064, -0.235)], 14, 0, cap=False), moss(-0.26, 0.0), hull=0.6)
    add(f'shin{t}', knee, lathe([(0.0, -0.010), (0.080, -0.010), (0.092, -0.040), (0.100, -0.100), (0.101, -0.106), (0.096, -0.112), (0.104, -0.120), (0.108, -0.180), (0.108, -0.235)], 16, 0, sz=1.03, cap=False), teal(-0.25, 0.0), sharp=45)
    add(f'kneering{t}', knee, lathe([(0.060, 0.022), (0.084, 0.024), (0.098, 0.012), (0.102, -0.010), (0.092, -0.028), (0.070, -0.030)], 14, 0, cap=False), dark(-0.03, 0.03), hull=0.5)
    # Knee: a tall cut silver plate
    o = [(0.044, 0.082), (0.070, 0.034), (0.060, -0.040), (0.026, -0.086)]
    add(f'kneecap{t}', knee, plate(curve(o + [(-x, y) for x, y in o[::-1]], 0.032), lambda x, y: 0.102 - 4.0 * x * x + 0.04 * y, h=0.024, depth=0.038, bevel=0.012, grid=0.04, dome=0.006), silver(-0.09, 0.09), hull=0.6)
    # A silver bolt on the outside of the ankle
    m = trs((sd * 0.112, -0.190, 0.0), (0, 0, -sd * math.pi / 2))
    add(f'stud{t}', knee, lathe([(0.0, -0.01), (0.038, -0.01), (0.040, 0.014), (0.030, 0.022), (0.022, 0.017), (0.016, 0.023), (0.0, 0.024)], 14, 0), silver(-0.23, -0.15), hull=0.5).xf(m)
    # The silver band the boot turns under (drawn from the knee)
    add(f'ankle{t}', knee, lathe([(0.090, -0.020), (0.114, -0.024), (0.125, -0.012), (0.125, 0.012), (0.114, 0.024), (0.090, 0.020)], 16, 0, cap=False), silver(-0.24, -0.16), hull=0.5).xf(trs((0, -0.194, 0.004), (0.24, 0, 0), (1, 1, 1.02)))
    B = -0.309
    S = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.102, -0.180), (0.096, 0.104, -0.190), (0.134, 0.101, -0.203),
         (0.170, 0.090, -0.220), (0.196, 0.070, -0.240), (0.212, 0.044, -0.260), (0.217, 0.018, -0.278)]
    TOE, UPPER = teal(A - 0.32, A - 0.17), moss(A - 0.32, A - 0.17)
    # The toe cap is lighter than the shaft
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, A + B) for z, rx, top in S]), lambda v, n, tag, ao, curv: TOE(v, n, tag, ao, curv) if v.z > 0.09 or v.z < -0.02 else mix(TOE(v, n, tag, ao, curv), UPPER(v, n, tag, ao, curv), 0.7), sharp=60)
    # (0.955: the two soles stand 4 mm apart, never through each other)
    sole = [(x * 0.955, z) for x, z in ((0.052, -0.122), (0.110, -0.096), (0.112, 0.030), (0.114, 0.130), (0.086, 0.230))]
    o = curve([(x, z, 's') for x, z in sole] + [(-x, z, 's') for x, z in sole[::-1]], 0.052)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n, c0 = len(o), len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), coat('#2f5a52', '#173a36', '#0a1e1e', A - 0.34, A - 0.30))


both(leg)

GROUP = {'fanL': 'elbowL', 'fanR': 'elbowR', 'swirl': 'torso'}
SC = finish(P, BONES + SPUN, 'GaleMaster', lambda b: 'torso' if b in TORSO else GROUP.get(b, b))
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:14])
