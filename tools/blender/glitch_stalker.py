"""
The Glitch Stalker, sculpted (roadmap #3d-glitch-stalker) after the promotion
picture: a hooded blade fighter in violet-black plate, a broken scan-line visor
in the dark of its hood, two blades of light out of its gauntlets, a cape of
splinters edged in neon, all of it riding one treaded wheel with lit rims.

The drawn one's skeleton (src/game/models/figureBones.ts), and of its own: hips
that stay on the wheel's axle, two bands of a waist between them and the chest
(it crouches into its own hips, not into the wheel), shoulder plates that follow
part of what an arm does, and a few pixels that have come loose.

Run like the others; builds the scene "GlitchStalker". Metres at scale 1.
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
from master_parts import coat, merge, moved, tube, tube_on, Skin, path  # noqa: E402
from android_parts import flat  # noqa: E402

# src/game/models/figureBones.ts
BONES = [
    ('root', None, (0, 0, 0)), ('body', 'root', (0, 0.82, 0)), ('head', 'body', (0, 1.12, 0.2)), ('visor', 'head', (0, 0.02, 0.25)), ('wheel', 'root', (0, 0.4, 0)),
    ('cape0', 'body', (0, 0.92, -0.3)), ('cape1', 'cape0', (0, -0.42, -0.04)), ('cape2', 'cape1', (0, -0.4, -0.04)),
    ('armL', 'body', (-0.42, 0.82, 0.02)), ('foreL', 'armL', (0, -0.48, 0.04)), ('armR', 'body', (0.42, 0.82, 0.02)), ('foreR', 'armR', (0, -0.48, 0.04)),
    ('hips', 'root', (0, 0.4, 0)), ('waist0', 'root', (0, 1.085, 0)), ('waist1', 'root', (0, 1.185, 0.012)),
    ('padL', 'body', (-0.42, 0.82, 0.02)), ('padR', 'body', (0.42, 0.82, 0.02)), ('bits', 'body', (0, 0.6, -0.2))
]
LIGHT = bool(globals().get('LIGHT'))
ORDER = [b[0] for b in BONES]
THICK = 0.016
FINE = 'mask|visor|blade'
EXTRA = {'height': [2.3]}
P, CUT = [], []


def add(name, bone, geo, paint, cut=True, hub=None, **k):
    k.setdefault('thin', 0.003)
    k.setdefault('sharp', 28)
    k.setdefault('hull', 1.0)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    if hub is not None:
        p.hub = Vector(hub)
    P.append(p)
    if cut:
        CUT.append(name)
    return p


# ── Paint ───────────────────────────────────────────────────────────────────
MAG, CYA = '#ff4fd8', '#46f0ff'
SUN = Vector((-0.45, 0.62, 0.64)).normalized()


def armor(y0, y1, k=1.0):
    """Violet-black plate: each face a tone by how it stands to the light."""
    base = coat('#62549e', '#261f49', '#0d0a1b', y0, y1, edge='#dcd2ff', edge_k=1.0, crease='#050309')
    W, D, V = rgb('#c4b6ff'), rgb('#0d0918'), rgb('#7a3f9c')

    def f(v, n, tag, ao, curv):
        c = base(v, n, tag, ao, curv)
        s = n.dot(SUN)
        c = mix(mix(c, W, max(0, s - 0.50) * 1.15 * k), D, max(0, 0.15 - s) * 0.60)
        # The street's neon thrown back from its left
        return mix(c, V, max(0, n.dot(Vector((0.85, 0.1, -0.35)))) ** 2 * 0.35)
    return f


def dark(y0, y1):
    return coat('#625a80', '#302b44', '#14111e', y0, y1, edge='#8f86b4', edge_k=0.5, crease='#050409')


def cloth(y0, y1):
    return coat('#54468a', '#221b42', '#0d0a1a', y0, y1, edge='#8b79cc', edge_k=0.6, crease='#06040c')


def steel(y0, y1):
    return coat('#e4e2f4', '#8f8bab', '#4a4664', y0, y1, edge='#ffffff', edge_k=0.6, crease='#0d0b16')


# ── Shapes ──────────────────────────────────────────────────────────────────

def oc(y, w, d, c=0.3, cx=0.0, cz=0.0):
    """An eight-cornered slice: a box `w` × `d`, its corners struck off."""
    a, b, k = w / 2, d / 2, min(w, d) * c
    return [Vector((cx + x, y, cz + z)) for x, z in ((a, b - k), (a - k, b), (k - a, b), (-a, b - k), (-a, k - b), (k - a, -b), (a - k, -b), (a, k - b))]


def spin(prof, segs, sz=1.0, wob=None):
    """A closed profile [(radius, y)…] turned round y into a ring."""
    m = len(prof)
    V = [Vector((math.sin(TAU * i / segs) * r * (wob(i, j) if wob else 1), y, math.cos(TAU * i / segs) * r * sz * (wob(i, j) if wob else 1))) for i in range(segs) for j, (r, y) in enumerate(prof)]
    return V, [(i * m + j, i * m + (j + 1) % m, ((i + 1) % segs) * m + (j + 1) % m, ((i + 1) % segs) * m + j) for i in range(segs) for j in range(m)]


X = trs(r=(0, 0, -math.pi / 2))      # what was turned round y goes round x


def slab(poly, x0, x1, bev=0.006, m=None):
    """A flat piece in y/z from x0 to x1, its rims broken."""
    c = sum((Vector((0, y, z)) for y, z in poly), Vector()) / len(poly)

    def at(x, k):
        return [c + (Vector((0, y, z)) - c) * k + Vector((x, 0, 0)) for y, z in poly]
    b = 1 - bev / max((Vector((0, y, z)) - c).length for y, z in poly) * 1.6
    # (a ring inside each face: its rim lit, its middle one tone)
    q = [at(x0, b * 0.72)] if not LIGHT else []
    g = loft([*q, at(x0, b), at(x0 + bev, 1), at(x1 - bev, 1), at(x1, b), *([at(x1, b * 0.72)] if q else [])])
    return moved(g, m) if m else g


def flip(geo, sd):
    return ([Vector((v.x * sd, v.y, v.z)) for v in geo[0]], *geo[1:])


def ends(rail, r=0.008):
    return tube(rail, r, 4)


BACK = trs(r=(0, math.pi, 0))

# ── The wheel ───────────────────────────────────────────────────────────────
N = 16 if LIGHT else 30
add('tyre', 'wheel', moved(spin([(0.290, -0.080), (0.335, -0.100), (0.372, -0.082), (0.386, -0.040), (0.386, 0.040), (0.372, 0.082), (0.335, 0.100), (0.290, 0.080)], N), X), coat('#5b5666', '#35323f', '#1c1a24', -0.4, 0.4, edge='#837d94', edge_k=0.5, crease='#07060a'), hub=(0, 0, 0), sharp=40, hull=0.8 if LIGHT else 0.6)
P[-1].hub = None
lugs = []
L = 8 if LIGHT else 15
for i in range(L):
    for s in (-1, 1):
        a = TAU * (i + (0.25 if s > 0 else -0.25)) / L
        V, F = rbox(0.078, 0.030, 0.062, 0.006, 1) if not LIGHT else master_parts.box(0.078, 0.030, 0.062)
        lugs.append(moved((V, F), Matrix.Rotation(a, 4, 'X') @ trs((s * 0.047, 0.3845, 0), (0, s * 0.35, 0))))
add('lugs', 'wheel', merge(lugs), coat('#6d6780', '#45414f', '#2a2733', -0.4, 0.4, edge='#a39cba', edge_k=0.6, crease='#0a0910'), outline=False)
add('rim', 'wheel', moved(spin([(0.300, -0.052), (0.300, 0.052), (0.246, 0.040), (0.246, -0.040)], N), X), dark(-0.3, 0.3), outline=False)
for sd, t in ((-1, 'L'), (1, 'R')):
    add(f'ringglow{t}', 'wheel', moved(spin([(0.256, sd * 0.050), (0.262, sd * 0.092), (0.282, sd * 0.100), (0.301, sd * 0.092), (0.304, sd * 0.050)], N), X), lambda v, n, tag, ao, curv: mix(rgb('#ffffff'), rgb('#28dcf6'), min(1, abs(math.hypot(v.y, v.z) - 0.280) / 0.020)), glow=True, outline=False)
sp = []
for i in range(5):
    sp.append(moved(loft([oc(y, w, d, 0.25) for y, w, d in ((0.055, 0.075, 0.085), (0.150, 0.050, 0.046), (0.262, 0.064, 0.074))]), Matrix.Rotation(TAU * i / 5, 4, 'X')))
add('spokes', 'wheel', merge(sp), armor(-0.28, 0.28), outline=False)
add('hub', 'wheel', moved(lathe([(0.0, -0.112), (0.052, -0.112), (0.082, -0.075), (0.082, 0.075), (0.052, 0.112), (0.0, 0.112)], 10 if LIGHT else 14, 0), X), steel(-0.09, 0.09), hull=0.8)

# ── The hips: a fork over the wheel, a bowl of a belt on it ─────────────────
for sd, t in ((-1, 'L'), (1, 'R')):
    add(f'fork{t}', 'hips', loft([oc(y, w, d, 0.28, sd * x, z) for y, w, d, x, z in ((-0.085, 0.030, 0.050, 0.150, 0), (-0.050, 0.050, 0.120, 0.150, 0), (0.050, 0.050, 0.120, 0.150, 0), (0.150, 0.044, 0.090, 0.150, 0), (0.340, 0.056, 0.140, 0.152, 0), (0.455, 0.070, 0.220, 0.146, 0))]), armor(-0.1, 0.46))
    add(f'bolt{t}', 'hips', moved(lathe([(0.0, 0.0), (0.050, 0.0), (0.050, 0.020), (0.036, 0.032), (0.030, 0.022), (0.0, 0.022)], 10, 0), trs((sd * 0.172, 0, 0), (0, 0, -sd * math.pi / 2))), steel(-0.05, 0.05), outline=False)
    rail = [(sd * 0.1785, 0.150, 0.0), (sd * 0.1825, 0.330, 0.012)]
    add(f'forkline{t}', 'hips', ends(rail, 0.0075), flat(MAG), glow=True, outline=False)
add('crown', 'hips', loft([oc(y, w, d, 0.28) for y, w, d in ((0.412, 0.200, 0.200), (0.440, 0.330, 0.280), (0.500, 0.350, 0.290), (0.545, 0.260, 0.220))]), armor(0.40, 0.56))
TILT = trs((0, 0, 0), (0.04, 0, 0.07))
BS = 11 if LIGHT else 18
add('belt', 'hips', moved(spin([(0.185, 0.520), (0.262, 0.512), (0.312, 0.560), (0.326, 0.622), (0.300, 0.672), (0.268, 0.672), (0.240, 0.600)], BS, 0.88), TILT), armor(0.50, 0.68), hub=(0, 0.6, 0))
P[-1].hub = None
add('bowl', 'hips', moved(lathe([(0.0, 0.525), (0.235, 0.535), (0.255, 0.612), (0.0, 0.600)], BS, 0, sz=0.88), TILT), flat('#0c0a14'), outline=False)
add('beltglow', 'hips', moved(spin([(0.312, 0.594), (0.335, 0.598), (0.341, 0.609), (0.335, 0.620), (0.312, 0.626)], 16 if LIGHT else 28, 0.88), TILT), lambda v, n, tag, ao, curv: mix(rgb('#ff3fd2'), rgb('#ffe2fa'), max(0, (math.hypot(v.x, v.z / 0.88) - 0.325) / 0.016)), glow=True, outline=False)
for sd, t in ((-1, 'L'), (1, 'R')):
    # A pointed plate over each side of the wheel
    m = trs((0, 0.62, 0), (0, 0, -0.10)) @ trs((0.296, -0.62, 0))
    add(f'tasset{t}', 'hips', flip(slab([(0.668, -0.110), (0.668, 0.110), (0.560, 0.135), (0.430, 0.050), (0.370, -0.020), (0.450, -0.110), (0.560, -0.135)], 0.0, 0.046, 0.008, m), sd), armor(0.36, 0.68))

# ── The waist: two bands that slide into the chest and the hips ─────────────
WS = 10 if LIGHT else 14
for k, (rx, rz) in enumerate(((0.158, 0.128), (0.168, 0.134))):
    b = f'waist{k}'
    W = add(f'band{k}', b, loft([ring(y, rx + g, rz + g, 0, 2.6, WS) for y, g in ((-0.066, -0.030), (-0.050, -0.004), (0.026, 0.006), (0.056, -0.022))]), dark(-0.07, 0.06), hull=0.8)
    f = onto(W)
    add(f'ab{k}', b, plate(curve([(-0.095, 0.034), (0.0, 0.020), (0.095, 0.034), (0.080, -0.030), (0.0, -0.062), (-0.080, -0.030)], 0.2), f, h=0.022, depth=0.02, bevel=0.008, grid=0), armor(-0.07, 0.05), hub=(0, 0, -0.1), hull=0.9)

# ── The chest ───────────────────────────────────────────────────────────────
CH = [(0.405, 0.115, 0.095, 0.004), (0.470, 0.165, 0.130, 0.012), (0.600, 0.235, 0.168, 0.036), (0.720, 0.290, 0.188, 0.056), (0.825, 0.300, 0.184, 0.066), (0.900, 0.240, 0.150, 0.072), (0.950, 0.130, 0.110, 0.080)]
C0 = add('chest', 'body', loft([ring(y, rx, rz, cz, 2.6, 12 if LIGHT else 18) for y, rx, rz, cz in CH]), dark(0.4, 0.95), hull=0.7)
cf, cs = onto(C0), Skin(C0)
for sd, t in ((-1, 'L'), (1, 'R')):
    def side(o):
        return curve([(sd * x, y) for x, y in o], 0.2)
    add(f'rib{t}', 'body', plate(side([(0.012, 0.424), (0.012, 0.592), (0.110, 0.606), (0.232, 0.672), (0.222, 0.590), (0.130, 0.480)]), cf, h=0.026, depth=0.02, bevel=0.008, grid=0), armor(0.42, 0.67), hub=(sd * 0.1, 0.55, -0.2))
    PE = add(f'pec{t}', 'body', plate(side([(0.012, 0.610), (0.012, 0.850), (0.090, 0.895), (0.215, 0.880), (0.278, 0.800), (0.254, 0.700), (0.120, 0.622)]), cf, h=0.046, depth=0.03, bevel=0.012, grid=0 if LIGHT else 0.09, dome=0.012), armor(0.60, 0.90), hub=(sd * 0.1, 0.75, -0.2))
    ps = Skin(PE)
    # Its lights: a cyan line under the breast, dashes over it
    add(f'peclight{t}', 'body', tube_on([ps.front(sd * x, y) for x, y in ((0.050, 0.668), (0.130, 0.672), (0.205, 0.722))], 0.009, 0.007), flat(CYA), glow=True, outline=False)
    if sd > 0:
        ds = [tube_on([ps.front(x, 0.790), ps.front(x + 0.022, 0.836)], 0.008, 0.007) for x in (0.095, 0.130, 0.165)]
        add('dashes', 'body', merge(ds), flat(MAG), glow=True, outline=False)
    else:
        add('dashes2', 'body', tube_on([ps.front(-0.215, 0.800), ps.front(-0.130, 0.830)], 0.010, 0.007), flat(CYA), glow=True, outline=False)
bf = lambda x, y: -cs.back(-x, y)[0].z  # noqa: E731
add('spineplate', 'body', plate(curve([(-0.190, 0.870), (0.190, 0.870), (0.215, 0.720), (0.120, 0.540), (0.0, 0.460), (-0.120, 0.540), (-0.215, 0.720)], 0.2), bf, h=0.034, depth=0.03, bevel=0.010, grid=0), armor(0.45, 0.88), hub=(0, 0.68, 0.3)).xf(BACK)
bs = Skin(P[-1])
add('spineline', 'body', tube_on([bs.back(0, y) for y in (0.840, 0.660, 0.500)], 0.011, 0.007), flat(MAG), glow=True, outline=False)
for sd, t in ((-1, 'L'), (1, 'R')):
    pts = [cs.cast((sd * 2, y, z), (-sd, 0, 0)) for y, z in ((0.560, 0.010), (0.640, 0.020), (0.700, 0.030))]
    add(f'flank{t}', 'body', tube_on(pts, 0.010, 0.007), flat(CYA), glow=True, outline=False)

if not LIGHT:
    for sd, t in ((-1, 'L'), (1, 'R')):
        # A seam over each breast, a plate over the collar bone
        sk = Skin(next(q for q in P if q.name == f'pec{t}'))
        add(f'pecseam{t}', 'body', tube_on(path(lambda x, y: sk.front(sd * x, y), [(0.026, 0.735), (0.085, 0.745), (0.150, 0.722), (0.250, 0.758)], 0.022), 0.0050, 0.0045), flat('#07050d'), outline=False)
        add(f'collar{t}', 'body', plate(curve([(sd * x, y) for x, y in ((0.060, 0.862), (0.235, 0.842), (0.270, 0.872), (0.215, 0.925), (0.110, 0.940))], 0.2), cf, h=0.058, depth=0.02, bevel=0.010, grid=0), armor(0.84, 0.94, 1.2), hub=(sd * 0.1, 0.80, -0.2))
        add(f'flankplate{t}', 'body', slab([(0.480, -0.050), (0.560, 0.062), (0.690, 0.110), (0.700, -0.030), (0.590, -0.075)], -0.012, 0.012, 0.005, trs((sd * 0.236, 0.0, 0.020)) @ trs((0, 0.6, 0), (0, 0, -sd * 0.45)) @ trs((0, -0.6, 0))), armor(0.48, 0.70))

# The scarf its hood stands in
SC = trs((0, 0.945, 0.092), (0.24, 0, 0))


def folds(i, j):
    return 1 + 0.045 * math.sin(i * 2.1 + j * 0.9) + 0.03 * math.sin(i * 1.3)


S0 = 12 if LIGHT else 20
add('scarf', 'body', moved(spin([(0.110, -0.030), (0.215, -0.085), (0.268, -0.040), (0.240, 0.030), (0.160, 0.060)], S0, 0.92, folds), SC), cloth(0.84, 1.02), sharp=45, hull=0.8)
add('scarf2', 'body', moved(spin([(0.100, 0.020), (0.200, 0.022), (0.222, 0.062), (0.180, 0.110), (0.110, 0.100)], S0, 0.92, lambda i, j: folds(i + 3, j)), SC), cloth(0.92, 1.08), sharp=45, hull=0.8)

# ── The hood ────────────────────────────────────────────────────────────────
half = [(0.0, 0.196), (0.078, 0.162), (0.150, 0.084), (0.166, -0.020), (0.136, -0.140), (0.070, -0.214), (0.0, -0.236)]
O = [Vector(q) for q in half + [(-x, y) for x, y in half[-2:0:-1]]]
if not LIGHT:
    O = curve([tuple(q) for q in O], 0.065)


def hoodrow(z, k, dy=0.0, kx=1.0, lean=0.0):
    """The opening's outline `k` times as large, `z` forward, its top further by `lean`."""
    return [Vector((q.x * k * kx, q.y * (k if q.y > 0 else 1 + (k - 1) * 0.55) + dy, z + lean * (q.y / 0.2))) for q in O]


rows = [hoodrow(0.120, 0.90, lean=0.03), hoodrow(0.205, 0.99, lean=0.045), hoodrow(0.225, 1.07, lean=0.050), hoodrow(0.205, 1.20, lean=0.045), hoodrow(0.105, 1.40, 0.004, 1.02, 0.03), hoodrow(-0.030, 1.47, 0.010, 1.02, 0.01), hoodrow(-0.165, 1.32, 0.026, 1.0, -0.01), hoodrow(-0.270, 0.95, 0.060, 0.95, -0.03), hoodrow(-0.345, 0.42, 0.120, 0.9, -0.05)]
HO = add('hood', 'head', loft(rows, False, True), cloth(-0.26, 0.30), sharp=24, hull=0.8)
P[-1].paint = armor(-0.30, 0.36, 0.8)
hs = Skin(HO)
add('void', 'head', ellipsoid(0.165, 0.215, 0.120, 10, 7), flat('#08070e'), outline=False).xf(trs((0, -0.015, 0.075)))
# The lip of the hood glows, faintly broken
lip = [Vector((p.x, p.y, p.z + 0.004)) for p in rows[2]]
M = len(lip)
low = [i for i in range(M) if lip[i].y < 0.02]
for sd, t, c in ((-1, 'L', MAG), (1, 'R', MAG)):
    q = sorted((lip[i] for i in low if lip[i].x * sd > 0.02), key=lambda p: -p.y)
    add(f'liplight{t}', 'head', ends(q, 0.0085), flat(c), glow=True, outline=False)
if not LIGHT:
    for sd, t in ((-1, 'L'), (1, 'R')):
        for k, pts in enumerate((((0.175, 0.150), (0.090, 0.085), (0.020, 0.090), (-0.110, 0.060), (-0.190, 0.080)), ((0.090, 0.085), (0.070, -0.060), (0.130, -0.190)), ((-0.110, 0.060), (-0.130, -0.070), (-0.080, -0.170)))):
            add(f'hoodseam{k}{t}', 'head', tube_on(path(lambda y, z: hs.cast((sd * 2, y, z), (-sd, 0, 0)), pts, 0.035), 0.0055, 0.0045), flat('#07050d'), outline=False)
# Plates laid over the hood: a ridge, brows
rg = [hs.cast((0, 2, z), (0, -1, 0)) for z in ((0.215, 0.06, -0.12) if LIGHT else (0.225, 0.13, 0.03, -0.08, -0.19))]
R = []
for i, (p, n) in enumerate(rg):
    w = (0.050, 0.060, 0.055, 0.045, 0.024)[i if not LIGHT else i * 2]
    R.append([p + Vector((x * w, 0, 0)) + Vector(n) * h for x, h in ((-1, -0.02), (-0.8, 0.010), (0, 0.030), (0.8, 0.010), (1, -0.02))])
add('ridge', 'head', loft(R), armor(0.10, 0.36))
for sd, t in ((-1, 'L'), (1, 'R')):
    # Fins swept back over its ears
    for k, (poly, x, ry, rz, c) in enumerate((
            ([(-0.030, 0.090), (0.055, 0.075), (0.190, -0.130), (0.330, -0.330), (0.130, -0.215), (0.000, -0.095)], 0.232, 0.24, -0.16, CYA),
            ([(-0.150, 0.060), (-0.080, 0.060), (0.020, -0.140), (0.105, -0.330), (-0.055, -0.225), (-0.150, -0.095)], 0.226, 0.30, -0.24, MAG))):
        if LIGHT and k and False:
            continue
        m = trs((sd * x, 0.03, 0.0), (0, sd * ry, sd * rz))
        add(f'fin{k}{t}', 'head', slab(poly, -0.013, 0.013, 0.006, m), armor(-0.15, 0.36))
        q = [m @ Vector((sd * 0.002, y, z)) for y, z in (poly[1], poly[2], poly[3])]
        q = [p + (m.to_3x3() @ Vector((0, 0.006, 0.003))) for p in q]
        add(f'finlight{k}{t}', 'head', ends(q, 0.0075), flat(c), glow=True, outline=False)
# The mask: an angular jaw under the visor
MK = add('mask', 'head', loft([[Vector((x * w, y, z0 + dz * zk)) for x, dz in ((-1, 0.0), (-0.72, 0.55), (-0.20, 1.0), (0.20, 1.0), (0.72, 0.55), (1, 0.0), (0.7, -0.6), (-0.7, -0.6))] for y, w, z0, zk in (
    (-0.036, 0.128, 0.130, 0.092), (-0.066, 0.134, 0.132, 0.112), (-0.120, 0.112, 0.130, 0.118), (-0.180, 0.070, 0.126, 0.100), (-0.206, 0.044, 0.122, 0.070))]), armor(-0.21, -0.03, 1.2), hull=0.9)
ms = Skin(MK)
if not LIGHT:
    vs = [tube_on([ms.front(s * x, y), ms.front(s * (x + 0.036), y + 0.012)], 0.0055, 0.003) for s in (-1, 1) for x, y in ((0.046, -0.108), (0.040, -0.128), (0.034, -0.148))]
    add('vents', 'head', merge(vs), flat('#07060c'), outline=False)
add('nose', 'head', loft([[ms.front(0, y)[0] + Vector((x * w, 0, z)) for x, z in ((-1, -0.02), (0, 0.022), (1, -0.02))] for y, w in ((-0.052, 0.030), (-0.110, 0.022), (-0.170, 0.012))]), armor(-0.18, -0.04, 1.3), outline=False)

# ── The visor: broken scan lines, its own bone ──────────────────────────────


def bar(x0, x1, y, h, slant=0.10, z=0.0):
    """A bright line across the face, bent round it."""
    n = max(2, round(abs(x1 - x0) / 0.06) + 1)
    R = []
    for i in range(n):
        x = x0 + (x1 - x0) * i / (n - 1)
        zz = z - 1.5 * x * x
        yy = y + slant * abs(x)
        R.append([Vector((x, yy + a, zz + b)) for a, b in ((-h / 2, 0.002), (-h / 2, -0.014), (h / 2, -0.014), (h / 2, 0.002))])
    return loft(R)


VC = lambda v, n, tag, ao, curv: mix(rgb('#ffffff'), rgb('#37e6ff'), min(1, abs(v.x) / 0.12 + (0 if n.z > 0.5 else 0.4)))  # noqa: E731
bars = [bar(-0.118, 0.118, 0.030, 0.026), bar(-0.126, -0.018, -0.008, 0.018), bar(0.006, 0.112, -0.008, 0.018), bar(-0.090, -0.030, 0.062, 0.012), bar(0.044, 0.122, 0.060, 0.014), bar(-0.060, 0.050, -0.032, 0.009)]
add('visor', 'visor', merge(bars), VC, glow=True, outline=False).xf(trs((0, 0, -0.030)))


# ── The arms ────────────────────────────────────────────────────────────────

def pad_surf(k, m):
    return lambda x, y: -k * x * x - m * y * y


def arm(sd, t):
    a, f, pd = f'arm{t}', f'fore{t}', f'pad{t}'
    # Shoulder plates: x along the shoulder front to back, y outward, z up
    for k, (o, p, tilt, h, c) in enumerate((
            ([(-0.170, -0.120), (0.170, -0.120), (0.205, 0.030), (0.110, 0.150), (0.0, 0.265), (-0.110, 0.150), (-0.205, 0.030)], (0.015, 0.135, 0.0), 0.34, 0.034, MAG),
            ([(-0.150, -0.020), (0.150, -0.020), (0.180, 0.085), (0.090, 0.175), (0.0, 0.255), (-0.090, 0.175), (-0.180, 0.085)], (0.030, 0.060, 0.0), -0.40, 0.028, None))):
        m = trs(p, (0, 0, tilt)) @ Matrix(((0, 1, 0, 0), (0, 0, 1, 0), (1, 0, 0, 0), (0, 0, 0, 1)))
        sf = pad_surf(3.0, 0.9)
        g = plate(curve(o, 0.4), sf, h=h, depth=0.012, bevel=0.012, grid=0 if LIGHT else 0.11, back=True)
        add(f'pad{k}{t}', pd, flip(moved(g, m), sd), armor(-0.05, 0.28))
        if c:
            mA, sfA = m, sf
            q = [m @ Vector((x, y, sf(x, y) + 0.012)) for x, y in ((0.206, 0.032), (0.112, 0.156), (0.0, 0.274), (-0.112, 0.156), (-0.206, 0.032))]
            add(f'padlight{t}', pd, flip(ends(q, 0.008), sd), flat(c), glow=True, outline=False)
            q = [m @ Vector((x, 0.040, sf(x, 0.04) + h + (0.004 if LIGHT else 0.022))) for x in (-0.060, 0.060)]
            add(f'padbar{t}', pd, flip(ends(q, 0.011), sd), flat(CYA), glow=True, outline=False)
    # A spike standing up between the plates and the hood
    add(f'spike{t}', pd, slab([(0.090, 0.095), (0.180, 0.060), (0.345, -0.110), (0.200, -0.070), (0.090, -0.100)], -0.014, 0.014, 0.006, trs((-sd * 0.060, 0.020, 0), (0, 0, -sd * 0.38))), armor(0.05, 0.34))
    if not LIGHT:
        add(f'padtrim{t}', pd, flip(moved(plate(curve([(-0.120, -0.090), (0.120, -0.090), (0.130, 0.000), (0.060, 0.080), (0.0, 0.135), (-0.060, 0.080), (-0.130, 0.000)], 0.4), lambda x, y: sfA(x, y) + 0.034, h=0.018, depth=0.02, bevel=0.009, grid=0), mA), sd), armor(0.02, 0.24, 1.3), hub=(sd * 0.05, 0, 0))
    # The upper arm: a ball, a sleeve, a plate on it
    add(f'ball{t}', a, ellipsoid(0.095, 0.095, 0.095, 8 if LIGHT else 12, 5 if LIGHT else 8), dark(-0.1, 0.1), hull=0.7, sharp=60)
    U = add(f'upper{t}', a, loft([oc(y, w, w, 0.3, 0, z) for y, w, z in ((-0.050, 0.100, 0.0), (-0.090, 0.128, 0.004), (-0.210, 0.132, 0.016), (-0.300, 0.100, 0.026), (-0.420, 0.090, 0.036))]), armor(-0.42, -0.05))
    us = Skin(U)
    add(f'armline{t}', a, tube_on([us.cast((sd * 2, y, z), (-sd, 0, 0)) for y, z in ((-0.110, 0.006), (-0.205, 0.016))], 0.010, 0.007), flat(CYA), glow=True, outline=False)
    if not LIGHT:
        add(f'cuffring{t}', a, lathe([(0.0, -0.335), (0.066, -0.335), (0.066, -0.365), (0.0, -0.365)], 8, 0), steel(-0.37, -0.33), outline=False).xf(trs((0, 0, 0.031)))
    # The elbow, the gauntlet
    add(f'elbow{t}', f, moved(lathe([(0.0, -0.082), (0.050, -0.082), (0.068, -0.060), (0.068, 0.060), (0.050, 0.082), (0.0, 0.082)], 8 if LIGHT else 12, 0), X), steel(-0.07, 0.07), hull=0.8)
    G = add(f'fore{t}', f, loft([oc(y, w, d, 0.28, 0, z) for y, w, d, z in ((-0.020, 0.080, 0.090, 0.0), (-0.065, 0.130, 0.150, 0.006), (-0.200, 0.146, 0.176, 0.014), (-0.320, 0.120, 0.150, 0.020), (-0.372, 0.086, 0.116, 0.022))]), armor(-0.37, -0.02))
    m = trs((sd * 0.086, 0, 0), (0, 0, sd * 0.06))
    poly = [(-0.372, 0.070), (-0.150, 0.112), (0.020, 0.086), (0.120, 0.000), (0.275, -0.150), (0.080, -0.110), (-0.140, -0.092), (-0.330, -0.050)]
    add(f'guard{t}', f, slab(poly, -0.018, 0.018, 0.007, m), armor(-0.37, 0.27))
    q = [m @ Vector((sd * 0.012, y + a, z + b)) for (y, z), a, b in ((poly[0], 0, 0.004), (poly[1], 0, 0.006), (poly[2], 0.004, 0.005), (poly[3], 0.005, 0.004), (poly[4], 0.006, 0.0))]
    add(f'guardlight{t}', f, ends(q, 0.0085), flat(MAG), glow=True, outline=False)
    if not LIGHT:
        # What is on the guard: two dashes of light, a slot
        gl = [moved(master_parts.box(0.010, 0.062, 0.013), m @ trs((sd * 0.018, y, z), (-0.5, 0, 0))) for y, z in ((-0.120, 0.040), (-0.170, 0.036), (-0.220, 0.032))]
        add(f'guarddash{t}', f, merge(gl), flat(CYA), glow=True, outline=False)
        add(f'foreplate{t}', f, plate(curve([(-0.046, -0.080), (0.046, -0.080), (0.056, -0.190), (0.034, -0.310), (-0.034, -0.310), (-0.056, -0.190)], 0.3), onto(G), h=0.020, depth=0.02, bevel=0.008, grid=0), armor(-0.32, -0.06, 1.2), hub=(0, -0.2, -0.1))
    add(f'emitter{t}', f, loft([oc(y, w, d, 0.3, 0, 0.022) for y, w, d in ((-0.355, 0.070, 0.130), (-0.385, 0.082, 0.150), (-0.410, 0.074, 0.142), (-0.414, 0.044, 0.110))]), steel(-0.42, -0.35), hull=0.9)
    # The blade: light, whiter to its middle, cut off slanting
    R, T = [], []
    for y0, y1, hz, hx in ((-0.395, -0.395, 0.046, 0.012), (-0.440, -0.440, 0.068, 0.021), (-0.860, -0.830, 0.072, 0.020), (-1.030, -0.880, 0.066, 0.009)):
        for_z = ((0, 1), (1, 0.42), (1, -0.42), (0, -1), (-1, -0.42), (-1, 0.42))
        R.append([Vector((x * hx, (y0 + y1) / 2 + (y0 - y1) / 2 * z, 0.022 + z * hz)) for x, z in for_z])
        T += [abs(z) for _, z in for_z]
    V, F = loft(R)
    add(f'blade{t}', f, (V, F, T + [0.4, 0.4]), lambda v, n, tag, ao, curv: mix(rgb('#ffd9f8'), rgb('#ff3fd2'), max(0, (tag - 0.30) * 1.4)), glow=True, outline=False, sharp=20)


for sd, t in ((-1, 'L'), (1, 'R')):
    arm(sd, t)

# ── The cape: splinters in three rows, each hung outside the one above ──────


def drape(off, top):
    """How far back the cloth lies: round the shoulders, in folds, in to the scarf at its `top`."""
    return lambda x, y: off - 0.62 * x * x + 0.012 * math.sin(x * 17) - (0.105 * max(0, min(1, (y + 0.16) / 0.23)) ** 1.4 if top else 0)


# (bone, how far out, off the scarf, panels: x from … to, top, left end, tip, right end)
ROWS = [
    ('cape0', 0.150, True, [(-0.410, -0.215, 0.060, -0.360, -0.520, -0.420), (-0.245, -0.070, 0.075, -0.440, -0.560, -0.470), (-0.095, 0.085, 0.078, -0.430, -0.500, -0.400), (0.060, 0.240, 0.075, -0.455, -0.580, -0.440), (0.210, 0.410, 0.060, -0.420, -0.500, -0.330)]),
    ('cape1', 0.075, False, [(-0.430, -0.235, 0.050, -0.260, -0.440, -0.340), (-0.265, -0.080, 0.060, -0.360, -0.520, -0.400), (-0.110, 0.070, 0.050, -0.400, -0.460, -0.350), (0.040, 0.240, 0.060, -0.370, -0.540, -0.410), (0.210, 0.425, 0.050, -0.350, -0.450, -0.250)]),
    ('cape2', 0.0, False, [(-0.440, -0.270, 0.050, -0.090, -0.380, -0.230), (-0.300, -0.110, 0.060, -0.240, -0.520, -0.330), (-0.140, 0.050, 0.050, -0.300, -0.440, -0.220), (0.020, 0.210, 0.060, -0.260, -0.560, -0.310), (0.180, 0.350, 0.050, -0.200, -0.420, -0.170), (0.310, 0.440, 0.040, -0.120, -0.300, -0.060)])
]
runes = {MAG: {}, CYA: {}}
for bone, off, top, row in ROWS:
    for k, (x0, x1, yt, yl, tip, yr) in enumerate(row):
        sf = drape(off + (0.016 if k % 2 else 0.0), top)
        xm = x0 + (x1 - x0) * (0.32 if k % 2 else 0.64)
        o = [(x0, yt), (x1, yt), (x1 + 0.012, yr), (xm, tip), (x0 - 0.012, yl)]
        add(f'{bone}s{k}', bone, plate(curve(o, 0.14 if not LIGHT else 0.30), sf, h=0.007, depth=0.007, bevel=0.003, grid=0, back=True), cloth(tip, yt)).xf(BACK)
        q = [Vector((x, y, sf(x, y))) for x, y in ((x1 + 0.012, yr), (xm, tip), (x0 - 0.012, yl))]
        # (up one side too, as the picture has it)
        q = (q + [Vector((x0 - 0.008, yl + 0.13, sf(x0 - 0.008, yl + 0.13)))]) if k % 2 else ([Vector((x1 + 0.008, yr + 0.13, sf(x1 + 0.008, yr + 0.13)))] + q)
        c = MAG if (k + len(bone) + int(bone[-1])) % 2 else CYA
        add(f'{bone}e{k}', bone, ends(q, 0.0085), flat(c), glow=True, outline=False).xf(BACK)
        # A splinter's outline drawn on it in light, here and there
        if not LIGHT and (k + int(bone[-1])) % 2 == 0:
            cx, cy, w, h = (x0 + x1) / 2, (yl + yr) / 2 + 0.12, 0.030, 0.052
            d = [(cx, cy + h), (cx + w, cy + 0.010), (cx - 0.006, cy - h), (cx - w, cy - 0.004)]
            runes[CYA if c == MAG else MAG].setdefault(bone, []).append(tube_on([(Vector((x, y, sf(x, y) + 0.007)), (0, 0, 1)) for x, y in d], 0.0055, 0.005, True))
for c, nm in ((MAG, 'M'), (CYA, 'C')):
    for bone, gs in runes[c].items():
        add(f'{bone}rune{nm}', bone, merge(gs), flat(c), glow=True, outline=False).xf(BACK)

# ── Pixels come loose ───────────────────────────────────────────────────────
for c, nm, spots in ((MAG, 'bitsM', ((0.62, 0.55, -0.10, 0.040), (-0.56, 0.16, -0.22, 0.030), (0.44, -0.18, -0.26, 0.034), (-0.36, 0.72, -0.26, 0.026), (0.30, 0.86, -0.20, 0.022))),
                     (CYA, 'bitsC', ((-0.64, 0.46, -0.12, 0.036), (0.56, 0.20, -0.20, 0.028), (-0.46, -0.14, -0.24, 0.038), (0.50, 0.76, -0.16, 0.024), (-0.26, 0.90, -0.16, 0.022)))):
    add(nm, 'bits', merge([moved(master_parts.box(s, s, s * 0.6), Matrix.Translation((x, y, z))) for x, y, z, s in spots]), flat(c), glow=True, outline=False)

finish(P, BONES, 'GlitchStalker', lambda b: b if b in ('head', 'visor', 'wheel') else 'cape' if b[:4] == 'cape' else 'arm' + b[-1] if b[:3] in ('arm', 'for') else 'torso')
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'

# ── What is ever seen of it ─────────────────────────────────────────────────
AT = {}
for name, parent, p in BONES:
    AT[name] = (AT[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(p)


def posed(drop=0.0, **r):
    M = {}
    for name, parent, p in BONES:
        q = Vector(p) + (Vector((0, -drop, 0)) if name == 'body' else Vector())
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ trs(q, r.get(name, (0, 0, 0)))
    # The waist between hips and chest
    a, b = M['hips'] @ Vector((0, 0.60, 0)), M['body'] @ Vector((0, 0.44, 0.01))
    for k, u in ((0, 0.33), (1, 0.72)):
        M[f'waist{k}'] = Matrix.Translation(a.lerp(b, u)) @ trs(r=tuple(x * u for x in r.get('body', (0, 0, 0))))
    return {n: M[n] @ AT[n].inverted() for n in M}


SEEN = [
    posed(body=(0.12, 0, 0), armL=(0.2, 0, -0.25), armR=(0.2, 0, 0.25), foreL=(-0.5, 0, 0), foreR=(-0.5, 0, 0), cape0=(0.15, 0, 0), cape1=(0.1, 0, 0), cape2=(0.1, 0, 0)),
    posed(body=(-0.12, 0.2, 0), hips=(0.05, 0, 0), wheel=(0.7, 0, 0), head=(-0.35, 0, 0), armL=(-2.6, 0, -0.5), armR=(-2.6, 0, 0.5), padL=(-0.9, 0, 0), padR=(-0.9, 0, 0), cape0=(0.5, 0, 0), cape1=(0.2, 0, 0), cape2=(0.2, 0, 0)),
    posed(0.02, body=(0.12, -0.2, 0), wheel=(1.5, 0, 0), armL=(-0.6, 0, -1.15), armR=(-0.6, 0, 1.15), padL=(0, 0, -0.5), padR=(0, 0, 0.5), cape0=(0.95, 0, 0), cape1=(0.5, 0, 0), cape2=(0.4, 0, 0)),
    posed(0.25, body=(0.36, 0, 0), hips=(0.1, 0, 0), head=(0.2, 0, 0), armL=(-0.9, 0.85, 0.15), armR=(-0.9, -0.85, -0.15), foreL=(-1.1, 0, 0), foreR=(-1.1, 0, 0), cape0=(0.2, 0, 0))
]
UNDER, LOW = -40.0, 0.02
