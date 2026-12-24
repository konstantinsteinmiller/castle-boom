"""
The scrap pup, sculpted: the little robot dog on a tank chassis that leads Flux
through the tutorial and lives in the lab. Same design as the one drawn in code
(src/game/models/scrapPup.ts: big round head, cream mask, glossy cyan eyes,
floppy ears, gold antenna, teal collar, spring tail, tracks; no feet), in two versions:

    DETAIL = 'full'   strong devices, at most 8,000 triangles as drawn
    DETAIL = 'lite'   medium and weak ones, at most 3,500 (outline included)

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/scrap_pup.py').read(), 'pup', 'exec'), {'KIT': r'<repo>/tools/blender', 'DETAIL': 'full'})

It builds the scene "ScrapPup" / "ScrapPupLite" (and touches no other), then
returns what `export_sculpt.py` needs in ORDER, THICK, EXTRA and SEEN (the poses
its hidden triangles are looked for in).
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
from master_parts import coat  # noqa: E402

FULL = DETAIL == 'full'  # noqa: F821
SCENE = 'ScrapPup' if FULL else 'ScrapPupLite'
THICK = 0.0105


def q(full, lite):
    return full if FULL else lite


# ── The skeleton (src/game/models/pupSculpt.ts reads it from the file) ──────────────────────────────

TX, TZ, TY = 0.142, 0.17, 0.075          # a track: off the middle, its sprockets, its height
R_BELT, R_LUG = 0.060, 0.0735            # the belt's skin, the lugs' crown
ROAD_Z, ROAD_Y = 0.056, 0.064
# It has no feet: the body sits in the hull like a driver, DROP lower than it is
# built below, and tips about SEAT, inside the hull, so it never lifts out of it
DROP, SEAT = 0.045, Vector((0, 0.20, -0.04))
SIT = -SEAT - Vector((0, DROP, 0))
HEAD, TAIL = Vector((0, 0.462, 0.15)) + SIT, Vector((0, 0.37, -0.2)) + SIT
BONES = [('turn', None, (0, 0, 0)), ('seat', 'turn', SEAT), ('body', 'seat', (0, 0, 0)), ('head', 'body', HEAD), ('tail', 'body', TAIL)]
for sd, t in ((-1, 'L'), (1, 'R')):
    BONES += [(f'sprocketF{t}', 'turn', (sd * TX, TY, TZ)), (f'sprocketB{t}', 'turn', (sd * TX, TY, -TZ)),
              (f'roadF{t}', 'turn', (sd * TX, ROAD_Y, ROAD_Z)), (f'roadB{t}', 'turn', (sd * TX, ROAD_Y, -ROAD_Z)),
              (f'lugsLow{t}', 'turn', (sd * TX, TY, 0)), (f'lugsBack{t}', 'turn', (sd * TX, TY, -TZ)),
              (f'lugsTop{t}', 'turn', (sd * TX, TY, 0)), (f'lugsNose{t}', 'turn', (sd * TX, TY, TZ))]
ORDER = [b[0] for b in BONES]

P = []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.001)
    k.setdefault('hull', 1)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

INK = '#2a1530'


def rust(y0, y1, edge_k=0.0, **k):
    # (No bright edge on a round part: a coarse ball is all edge, and pales)
    return coat('#ff9f48', '#ee7f31', '#c4571b', y0, y1, edge='#ffd09a', edge_k=edge_k, crease=INK, ao_k=0.55, **k)


def deep(y0, y1, **k):
    return coat('#c8602a', '#ab4d1e', '#803515', y0, y1, edge='#f0935a', edge_k=0.12, crease=INK, ao_k=0.6, **k)


def cream(y0, y1, **k):
    return coat('#fff6e4', '#f8e7cb', '#d9b992', y0, y1, edge='#ffffff', edge_k=0.4, crease='#7a4a3a', ao_k=0.5, **k)


def steel(y0, y1, **k):
    return coat('#b7c3d9', '#8a97b0', '#59647f', y0, y1, edge='#e4ecfa', edge_k=0.55, crease='#1b2036', ao_k=0.65, **k)


def hull_blue(y0, y1, **k):
    return coat('#7688ab', '#5b6a8a', '#3a4561', y0, y1, edge='#a9b9d8', edge_k=0.5, crease='#171c30', ao_k=0.7, **k)


def dark(y0, y1, **k):
    return coat('#454d6c', '#2b3150', '#1b2038', y0, y1, edge='#6d78a2', edge_k=0.4, crease='#10132a', ao_k=0.5, **k)


def gold(y0, y1, **k):
    return coat('#ffe482', '#ffc83e', '#cf8a1c', y0, y1, edge='#fff6cc', edge_k=0.5, crease='#5a3010', ao_k=0.4, **k)


def teal(y0, y1, **k):
    return coat('#5fe6da', '#2dc2b8', '#168a8c', y0, y1, edge='#baf9f2', edge_k=0.5, crease='#0f3350', ao_k=0.55, **k)


def flat(h):
    c = rgb(h)
    return lambda v, n, tag, ao, curv: c


# ── Shapes ──────────────────────────────────────────────────────────────────

def ball(c, r, segs, rings):
    V, F = ellipsoid(*(r if isinstance(r, tuple) else (r, r, r)), segs, rings)
    return [v + Vector(c) for v in V], F


def tube(pts, r, sides, up=(1, 0, 0), flat=1.0):
    """A round bar along points; `r` one radius or one for each."""
    pts = [Vector(p) for p in pts]
    rs = r if isinstance(r, (list, tuple)) else [r] * len(pts)
    R, side = [], Vector(up)
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = (side - t * side.dot(t)).normalized()
        out = t.cross(side)
        R.append([p + (side * math.cos(TAU * j / sides) + out * math.sin(TAU * j / sides) * flat) * rs[i] for j in range(sides)])
    return loft(R)


def brick(w, h, d):
    """A plain box."""
    V = [(x * w / 2, y * h / 2, z * d / 2) for z in (-1, 1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return V, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def dome(c, rx, ry, surf, rise, segs, rings=(0, 1), sink=0.004, tags=True):
    """A lens on a surface that looks along +z: concentric ovals round `c`, the
    rim sunk into it. Closed behind. Tag: how far out (0 middle … 1 rim)."""
    V, T, F = [Vector((c[0], c[1], surf(*c) + rise))], [0.0], []
    for k in rings[1:]:
        for j in range(segs):
            a = TAU * (j + 0.5) / segs
            x, y = c[0] + rx * k * math.cos(a), c[1] + ry * k * math.sin(a)
            z = surf(x, y) - sink if k == 1 else surf(x, y) * 0.5 + surf(*c) * 0.5 + rise * (1 - k * k)
            V.append(Vector((x, y, z)))
            T.append(k)
    for j in range(segs):
        F.append((0, 1 + j, 1 + (j + 1) % segs))
    for i in range(len(rings) - 2):
        a, b = 1 + i * segs, 1 + (i + 1) * segs
        for j in range(segs):
            k = (j + 1) % segs
            F.append((a + j, b + j, b + k, a + k))
    last = 1 + (len(rings) - 2) * segs
    F.append(tuple(last + j for j in reversed(range(segs))))
    return V, F, T


def panel(ctrl, surf, h, depth, bevel, seg, grid):
    """A plate; the light version's rim is one slope instead of a bevelled wall."""
    if FULL:
        return plate(curve(ctrl, seg), surf, h=h, depth=depth, bevel=bevel, grid=grid)
    o = curve(ctrl, seg)
    n = len(o)
    inner = inset(o, bevel)
    pts = [Vector(p) for p in inner]
    V = [Vector((p.x, p.y, surf(p.x, p.y) - depth)) for p in o] + [Vector((p.x, p.y, surf(p.x, p.y) + h)) for p in pts]
    F = [(j, (j + 1) % n, n + (j + 1) % n, n + j) for j in range(n)]
    ys = [p.y for p in pts]
    xs = [p.x for p in pts]
    x = min(xs) + grid / 2
    extra = []
    while x < max(xs):
        y = min(ys) + grid / 2
        while y < max(ys):
            c = Vector((x, y))
            if inside(c, pts) and min((c - p).length for p in pts) > grid * 0.5:
                extra.append(c)
            y += grid
        x += grid
    co, _, tri, *_ = delaunay_2d_cdt(pts + extra, [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-6)
    V += [Vector((c.x, c.y, surf(c.x, c.y) + h)) for c in co[n:]]
    F += [tuple(n + i for i in t) for t in tri]
    F.append(tuple(reversed(range(n))))
    return V, F


# ── Head ────────────────────────────────────────────────────────────────────

HC = Vector((0, 0.142, 0.022))
HR = (0.204, 0.186, 0.192)


def skull(d, grow=0.0):
    """The head's skin along d: a round, slightly boxy ball, full in the cheeks."""
    d = d.normalized()
    n = 2.25
    rx, ry, rz = (r + grow for r in HR)
    rx *= 1 + 0.05 * max(0, -d.y) - 0.06 * max(0, d.y)
    r = (abs(d.x / rx) ** n + abs(d.y / ry) ** n + abs(d.z / rz) ** n) ** (-1 / n)
    return d * r


def front(x, y):
    """The skull's front skin at (x, y), head space."""
    X, Y = x - HC.x, y - HC.y
    lo, hi = 0.0, 0.3
    for _ in range(24):
        z = (lo + hi) / 2
        d = Vector((X, Y, z))
        if d.length < skull(d).length:
            lo = z
        else:
            hi = z
    return lo + HC.z


def skull_geo(segs, rings):
    R = []
    for i in range(1, rings):
        a = math.pi * i / rings
        R.append([skull(Vector((math.sin(a) * math.cos(TAU * j / segs), -math.cos(a), math.sin(a) * math.sin(TAU * j / segs)))) + HC for j in range(segs)])
    V, F = loft(R)
    V[-2], V[-1] = skull(Vector((0, -1, 0))) + HC, skull(Vector((0, 1, 0))) + HC
    return V, F


add('skull', 'head', skull_geo(q(22, 14), q(14, 9)), rust(-0.05, 0.33), hull=q(0.8, 1), sharp=60)

# The mask: two brows over the eyes, round cheeks, one piece
MASK = [(0, 0.196), (0.030, 0.236, 's'), (0.082, 0.258, 's'), (0.140, 0.236, 's'), (0.166, 0.160, 's'), (0.158, 0.076, 's'), (0.110, 0.020, 's'), (0.0, 0.004, 's')]
MASK_H = 0.010
add('mask', 'head', panel(MASK + [(-x, y, *s) for x, y, *s in MASK[-2:0:-1]], front, MASK_H, 0.008, q(0.010, 0.014), q(0.036, 0.075), q(0.062, 0.11)),
    cream(0.0, 0.25), outline=False, sharp=q(38, 30))


def on_mask(x, y):
    return front(x, y) + MASK_H


EYE = Vector((0.074, 0.142))
RINGS = q((0, 0.36, 0.42, 0.78, 0.85, 1), (0, 0.38, 0.46, 0.80, 1))
_night, _pupil, _sea, _cyan, _ice = (rgb(c) for c in ('#141a36', '#0a1030', '#12a6e6', '#7ff4ff', '#d8ffff'))


def iris(cy):
    def f(v, n, tag, ao, curv):
        if tag < 0.40:
            return _pupil
        if tag > 0.82:
            return _night
        # Lit from below, as a lens is: bright under, deep above
        k = 0.5 - (v.y - cy) / 0.085
        return mix(mix(_sea, _cyan, min(1, k * 1.6)), _ice, max(0, k - 0.72) * 1.6)
    return f


def face(sd, t):
    c = (sd * EYE.x, EYE.y)
    add(f'eye{t}', 'head', dome(c, 0.056, 0.067, on_mask, 0.019, q(15, 10), RINGS), iris(c[1]), glow=True, outline=False)
    # Two catch-lights, on the same side of both eyes

    def lens(x, y):
        k = min(1, math.hypot((x - c[0]) / 0.056, (y - c[1]) / 0.067))
        return on_mask(*c) * 0.5 + on_mask(x, y) * 0.5 + 0.019 * (1 - k * k)
    add(f'shine{t}', 'head', dome((c[0] - 0.017, c[1] + 0.027), 0.0165, 0.0175, lens, 0.008, q(9, 6), sink=0.003), flat('#ffffff'), glow=True, outline=False)
    if FULL:
        add(f'spark{t}', 'head', dome((c[0] + 0.020, c[1] - 0.026), 0.008, 0.008, lens, 0.006, 7, sink=0.003), flat('#eaffff'), glow=True, outline=False)
    # A dot of a brow, and a blush light on the cheek
    add(f'brow{t}', 'head', dome((sd * 0.080, 0.2265), 0.024, 0.0105, on_mask, 0.009, q(9, 6)), deep(0.2, 0.25), outline=False)
    add(f'blush{t}', 'head', dome((sd * 0.126, 0.070), 0.023, 0.0145, on_mask, 0.008, q(9, 6)), lambda v, n, tag, ao, curv: mix(rgb('#ff9ab4'), rgb('#ff7d9f'), tag), glow=True, outline=False)
    # Ears: hung from the crown, bent over and swinging out, thin to the tip
    pts = [(0.106, 0.268, 0.004), (0.138, 0.285, 0.006), (0.177, 0.268, 0.010), (0.206, 0.216, 0.014), (0.222, 0.150, 0.020), (0.226, 0.086, 0.028), (0.217, 0.034, 0.034)]
    wide = [0.026, 0.044, 0.062, 0.075, 0.077, 0.062, 0.026]
    if not FULL:
        pts, wide = [pts[i] for i in (0, 1, 2, 3, 5, 6)], [wide[i] for i in (0, 1, 2, 3, 5, 6)]
    # (tube: its first axis is the ear's width, turned to show its face from the front; its thickness is a third)
    V, F = tube([(sd * x, y, z) for x, y, z in pts], wide, q(10, 6), up=(-sd * 0.68, 0, 0.73), flat=0.32)
    add(f'ear{t}', 'head', (V, F), deep(0.03, 0.30), sharp=70, hull=q(0.95, 1))
    if FULL:
        # The hinge it hangs from
        add(f'hinge{t}', 'head', lathe([(0.0, -0.014), (0.026, -0.014), (0.026, 0.008), (0.014, 0.015), (0.0, 0.016)], 9, 0), steel(-0.02, 0.02), outline=False).xf(trs((sd * 0.128, 0.262, 0.062), (0.9, 0, -sd * 0.55)))


both(face)

# The muzzle, its nose and a small smile
MZ = Vector((0, 0.066, 0.218))
add('muzzle', 'head', ball(MZ, (0.060, 0.041, 0.040), q(13, 8), q(8, 5)), cream(0.02, 0.10), outline=False, sharp=70)
add('nose', 'head', ball((0, 0.090, 0.252), (0.027, 0.019, 0.018), q(10, 7), q(6, 4)), dark(0.07, 0.11), outline=False, sharp=70)


def on_muzzle(x, y):
    k = 1 - (x / 0.060) ** 2 - ((y - MZ.y) / 0.041) ** 2
    return MZ.z + 0.040 * math.sqrt(max(0.02, k))


if FULL:
    add('noseshine', 'head', dome((-0.008, 0.0985), 0.007, 0.0045, lambda x, y: 0.2665, 0.003, 7), flat('#dfe8ff'), glow=True, outline=False)
for sd, t in ((-1, 'L'), (1, 'R')):
    n = q(5, 3)
    arc = [(sd * 0.030 * k / n, 0.066 - 0.0155 * math.sin(math.pi * (0.18 + 0.72 * k / n))) for k in range(n + 1)]
    add(f'smile{t}', 'head', tube([(x, y, on_muzzle(x, y)) for x, y in arc], 0.0042, q(4, 3), up=(0, 1, 0)), flat('#4a2a34'), outline=False)

# A crest from the brow over the crown to the nape: what he sees following it
n = q(11, 6)
ring_, W = [], 0.031
for i in range(n + 1):
    a = math.radians(54 + (196 - 54) * i / n)
    d = Vector((0, math.sin(a), math.cos(a)))
    w = W * (0.62 + 0.38 * math.sin(math.pi * (0.12 + 0.80 * i / n)))
    p, x = skull(d) + HC, Vector((1, 0, 0))
    H = 0.013 * (1 if i else 0.15)      # it rises out of the brow
    w *= 1 if i else 0.55
    ring_.append([p - d * 0.010 - x * w, p + d * H * 0.55 - x * w, p + d * H - x * w * 0.7, p + d * H + x * w * 0.7, p + d * H * 0.55 + x * w, p - d * 0.010 + x * w] if FULL
                 else [p - d * 0.010 - x * w, p + d * H - x * w * 0.8, p + d * H + x * w * 0.8, p - d * 0.010 + x * w])
add('crest', 'head', loft(ring_), deep(0.0, 0.34), hull=q(0.7, 1), outline=False)
# …with a teal light at its foot
add('napering', 'head', lathe([(0.0, -0.02), (0.034, -0.02), (0.034, 0.008), (0.026, 0.014), (0.0, 0.014)] if FULL else [(0.0, -0.02), (0.036, -0.02), (0.031, 0.013), (0.0, 0.013)], q(11, 7), 0), steel(-0.03, 0.03), outline=False).xf(
    Matrix.Translation((0, 0.112, -0.170)) @ Matrix.Rotation(-math.pi / 2 - 0.10, 4, 'X'))
add('napelight', 'head', ball((0, 0, 0), (0.021, 0.011, 0.021), q(10, 6), q(6, 4)), lambda v, n, tag, ao, curv: rgb('#8ffbe8'), glow=True, outline=False).xf(
    Matrix.Translation((0, 0.1105, -0.1845)) @ Matrix.Rotation(-math.pi / 2 - 0.10, 4, 'X'))

# The antenna
add('stalk', 'head', tube([(0, 0.315, -0.012), (0, 0.372, -0.016), (0, 0.424, -0.026)], [0.0125, 0.0095, 0.008], q(6, 4)), steel(0.3, 0.43))
if FULL:
    add('socket', 'head', lathe([(0.0, -0.012), (0.030, -0.012), (0.027, 0.008), (0.016, 0.018), (0.0, 0.018)], 9, 0), steel(-0.01, 0.02), outline=False).xf(trs((0, 0.334, -0.013), (-0.05, 0, 0)))
add('bulb', 'head', ball((0, 0.446, -0.030), 0.034, q(11, 8), q(8, 5)), lambda v, n, tag, ao, curv: mix(rgb('#ffbf2e'), rgb('#fff0a0'), 0.5 + (v.y - 0.446) / 0.06), glow=True, thin=0.002, hull=q(0.95, 1))

# ── Body ────────────────────────────────────────────────────────────────────

BC, BR = Vector((0, 0.300, -0.012)), (0.158, 0.146, 0.194)
add('torso', 'body', ball(BC, BR, q(18, 12), q(12, 7)), rust(0.17, 0.46), hull=q(0.8, 0.95), sharp=70)
add('bib', 'body', ball((0, 0.262, 0.070), (0.106, 0.104, 0.136), q(16, 10), q(10, 7)), cream(0.16, 0.40), outline=False, sharp=70)


def spine(x, y):
    """The torso's top at (x, −z): what the saddle lies on."""
    k = 1 - (x / BR[0]) ** 2 - ((-y - BC.z) / BR[2]) ** 2
    return BC.y + BR[1] * math.sqrt(max(0.03, k))


lay = Matrix.Rotation(-math.pi / 2, 4, 'X')
SAD = [(0.0, -0.030, 's'), (0.076, -0.024, 's'), (0.106, 0.040, 's'), (0.096, 0.122, 's'), (0.050, 0.166, 's'), (0.0, 0.172, 's')]
add('saddle', 'body', panel(SAD + [(-x, y, s) for x, y, s in SAD[-2:0:-1]], spine, q(0.012, 0.016), 0.010, q(0.008, 0.005), q(0.042, 0.08), q(0.055, 0.08)), deep(-0.02, 0.02), outline=False).xf(lay)
P[-1].paint = deep(0.36, 0.46)
if FULL:
    for x, y in ((0.066, 0.004), (-0.066, 0.004), (0.058, 0.118), (-0.058, 0.118)):
        add(f'bolt{x}{y}', 'body', dome((x, y), 0.0125, 0.0125, lambda a, b: spine(a, b) + 0.012, 0.009, 6), gold(0.38, 0.46), outline=False).xf(lay)

# The collar and its tag
n, k = q(16, 10), q(6, 4)
R = [[Vector(((0.112 + 0.024 * math.cos(TAU * j / k)) * math.cos(TAU * i / n), 0.024 * math.sin(TAU * j / k), (0.112 + 0.024 * math.cos(TAU * j / k)) * math.sin(TAU * i / n))) for j in range(k)] for i in range(n)]
V, F = loft(R + [R[0]], False, False)
add('collar', 'body', (V, F), teal(0.38, 0.50), hull=0.7, outline=FULL).xf(trs((0, 0.438, 0.108), (0.36, 0, 0)))
add('tag', 'body', lathe([(0.0, -0.008), (0.036, -0.008), (0.036, 0.008), (0.026, 0.008), (0.0, 0.004)] if FULL else [(0.0, -0.008), (0.036, -0.008), (0.034, 0.008), (0.0, 0.008)], q(12, 7), 0),
    gold(0.34, 0.41), hull=0.8, outline=FULL).xf(trs((0, 0.366, 0.226), (1.30, 0, 0)))


# ── Tail: a spring, a bulb on it ────────────────────────────────────────────

turns, per = q(3.0, 2.5), q(7, 6)
n = round(turns * per)
pts = []
for i in range(n + 1):
    s = i / n
    a = TAU * turns * s
    r = 0.026 * (1 - 0.35 * s) * min(1, s * 6 + 0.25)
    pts.append((r * math.cos(a), 0.010 + 0.170 * s, -0.045 * math.sin(s * 2.2) + r * math.sin(a)))
add('spring', 'tail', tube(pts, q(0.0092, 0.0102), q(4, 3), up=(0, 1, 0)), steel(0.0, 0.18), hull=1, outline=FULL)
add('tailroot', 'tail', ball((0, 0.004, 0.004), (0.034, 0.022, 0.034), q(10, 6), q(5, 3)), steel(-0.02, 0.03), outline=False, sharp=70)
add('tailbulb', 'tail', ball((0, 0.212, -0.040), 0.043, q(12, 8), q(8, 5)), lambda v, n, tag, ao, curv: mix(rgb('#ffb92a'), rgb('#fff0a0'), 0.5 + (v.y - 0.212) / 0.075), glow=True, thin=0.002, hull=q(0.95, 1))

# ── Chassis ─────────────────────────────────────────────────────────────────

add('tub', 'turn', rbox(0.190, 0.105, 0.385, 0.022, 1), hull_blue(-0.05, 0.05), outline=FULL).xf(trs((0, 0.120, -0.006)))
P[-1].paint = hull_blue(0.06, 0.175)
add('nose plate', 'turn', rbox(0.176, 0.076, 0.050, 0.014, 1), deep(0.07, 0.15)).xf(trs((0, 0.104, 0.196), (-0.38, 0, 0)))
lamp = Matrix.Translation((0, 0.108, 0.222)) @ Matrix.Rotation(math.pi / 2 - 0.38, 4, 'X')
add('lamp ring', 'turn', lathe([(0.0, -0.01), (0.038, -0.01), (0.038, 0.010), (0.028, 0.016), (0.0, 0.010)] if FULL else [(0.0, -0.01), (0.040, -0.01), (0.032, 0.013), (0.0, 0.010)], q(12, 8), 0), steel(0.07, 0.15), outline=False).xf(lamp)
add('lamp', 'turn', ball((0, 0.010, 0), (0.027, 0.014, 0.027), q(10, 6), q(6, 4)), lambda v, n, tag, ao, curv: rgb('#fff3b0'), glow=True, outline=False).xf(lamp)
add('tailplate', 'turn', rbox(0.150, 0.060, 0.030, 0.010, 1) if FULL else brick(0.150, 0.060, 0.026), steel(0.09, 0.16), outline=False).xf(trs((0, 0.122, -0.204), (0.18, 0, 0)))


def gear(sd, t):
    # A tail light, an exhaust stack with an ember in its mouth
    add(f'taillight{t}', 'turn', brick(0.036, 0.018, 0.012), flat('#ff6a4a'), glow=True, outline=False).xf(trs((sd * 0.045, 0.122, -0.2205), (0.18, 0, 0)))
    st = trs((sd * 0.128, 0.170, -0.176), (-0.42, 0, 0))
    add(f'stack{t}', 'turn', lathe([(0.0, -0.01), (0.015, -0.01), (0.015, 0.050), (0.021, 0.054), (0.021, 0.082), (0.013, 0.082), (0.012, 0.070), (0.0, 0.070)] if FULL else [(0.0, -0.01), (0.015, -0.01), (0.021, 0.080), (0.013, 0.078), (0.0, 0.060)], q(9, 6), 0), steel(0.15, 0.25), sharp=30, hull=0.9, outline=FULL).xf(st)
    add(f'ember{t}', 'turn', ball((0, 0.073, 0), (0.0125, 0.006, 0.0125), q(7, 5), q(4, 3)), flat('#ff9a4a'), glow=True, outline=False).xf(st)

    # The mudguard: over the top of the track and down round both ends
    k = q(4, 2)
    R0, T0, out = R_LUG + 0.0125, 0.013, []
    loop = [(TZ + R0 * math.sin(a), TY + R0 * math.cos(a), math.sin(a), math.cos(a)) for a in (math.radians(74) * (1 - i / k) for i in range(k + 1))]
    loop = loop + [(-z, y, -nz, ny) for z, y, nz, ny in loop[::-1]]
    x0, x1 = TX - 0.050, TX + 0.054
    for z, y, nz, ny in loop:
        v = lambda x, g: Vector((sd * x, y + ny * g, z + nz * g))  # noqa: E731
        out.append([v(x0, 0), v(x0, T0), v(x1 - 0.010, T0), v(x1, T0 * 0.35), v(x1, -0.004), v(x1 - 0.007, 0)] if FULL else [v(x0, 0), v(x0, T0), v(x1 - 0.006, T0), v(x1, -0.002)])
    add(f'guard{t}', 'turn', loft(out), rust(0.06, 0.18, 0.35), sharp=45)

    # The belt: a stadium with a pan in its open side, where the wheels sit
    k = q(6, 4)

    def stadium(r, x):
        a = [math.pi * i / k for i in range(k + 1)]
        return [Vector((sd * x, TY - r * math.cos(b), -TZ - r * math.sin(b))) for b in a] + [Vector((sd * x, TY + r * math.cos(b), TZ + r * math.sin(b))) for b in a]
    x1 = TX + 0.036
    rows = [stadium(R_BELT, TX - 0.036), stadium(R_BELT, x1), stadium(R_BELT - 0.0095, x1), stadium(R_BELT - 0.0115, x1 - 0.024)]
    add(f'belt{t}', 'turn', loft(rows), dark(0.0, 0.16), outline=False, sharp=40)

    # The lugs: eight a run and five an end (six and four), each bone's share
    nr, na = q(8, 6), q(5, 4)
    L, wd = q(0.0125, 0.015), 0.041

    def lug():
        lo, hi = R_BELT - 0.004, R_LUG
        V = [Vector((x, y, z)) for y, g, w in ((-lo, L, wd), (-hi, L * 0.62, wd - 0.004)) for x, z in ((-w, -g), (w, -g), (w, g), (-w, g))]
        if not FULL:
            # A plain tooth, open where it stands on the belt
            return [Vector((x, y, z)) for x in (-wd, wd) for y, z in ((0.004 - lo, -L), (-hi, 0), (0.004 - lo, L))], [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2)]
        return V, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    for bone, cnt, at in ((f'lugsLow{t}', nr, lambda s: trs((0, 0, TZ - 2 * TZ * s))), (f'lugsBack{t}', na, lambda s: Matrix.Rotation(math.pi * s, 4, 'X')),
                          (f'lugsTop{t}', nr, lambda s: trs((0, 0, 2 * TZ * s - TZ), (math.pi, 0, 0))), (f'lugsNose{t}', na, lambda s: Matrix.Rotation(math.pi + math.pi * s, 4, 'X'))):
        V, F = [], []
        for i in range(cnt):
            v, f = lug()
            m = at((i + 0.5) / cnt)
            F += [tuple(len(V) + j for j in g) for g in f]
            V += [m @ p for p in v]
        add(bone, bone, (V, F), coat('#59627f', '#454d68', '#33394f', -0.08, 0.08, edge='#7b86a8', edge_k=0.35, crease='#141830'), outline=False, sharp=20)

    # A wheel: a dished disc and a gold star on its hub, nothing behind it
    def wheel(name, r, tyre, lift):
        n = q(10, 8)
        spin = lambda x, rr, m: [Vector((sd * x, rr * math.cos(TAU * j / m), rr * math.sin(TAU * j / m))) for j in range(m)]  # noqa: E731
        # (The light one is a shallow cone standing in the pan)
        V, F = loft([spin(0.004, r, n), spin(lift - 0.003, r, n), spin(lift, r * 0.86, n)] if FULL else [spin(0.0125, r, n)])
        V[-1] = Vector((sd * (lift - 0.013 if FULL else lift - 0.004), 0, 0))
        add(name, name, (V, F), tyre, outline=False, sharp=35)
        hub, tip, foot = (0.007, -0.001, -0.012) if FULL else (0.006, -0.003, -0.014)
        star = [v for j in range(5) for v in (Vector((0, math.cos(TAU * j / 5), math.sin(TAU * j / 5))) * r * 0.80, Vector((0, math.cos(TAU * (j + 0.5) / 5), math.sin(TAU * (j + 0.5) / 5))) * r * 0.36)]
        V = [Vector((sd * (lift + hub), 0, 0))] + [v + Vector((sd * (lift + tip), 0, 0)) for v in star]
        F = [(0, 1 + j, 1 + (j + 1) % 10) for j in range(10)]
        if FULL:
            V += [v + Vector((sd * (lift + foot), 0, 0)) for v in star]
            F += [(1 + j, 11 + j, 11 + (j + 1) % 10, 1 + (j + 1) % 10) for j in range(10)] + [tuple(range(20, 10, -1))]
        else:
            F.append(tuple(range(10, 0, -1)))
        add(f'star {name}', name, (V, F), gold(-r, r), outline=False, sharp=25)
    st = coat('#a9b5cd', '#8490aa', '#59637e', -0.05, 0.05, edge='#dbe4f4', edge_k=0.5, crease='#1b2036', ao_k=0.5)
    dk = coat('#6a7594', '#525c79', '#3a425c', -0.05, 0.05, edge='#97a3c4', edge_k=0.5, crease='#1b2036', ao_k=0.5)
    for e in 'FB':
        wheel(f'sprocket{e}{t}', 0.0475, st, 0.030)
        wheel(f'road{e}{t}', 0.0365, dk, 0.026)


both(gear)

for p_ in P:
    if p_.bone == 'body':
        p_.xf(Matrix.Translation(SIT))
        p_.paint = (lambda f: lambda v, n, tag, ao, curv: f(v - SIT, n, tag, ao, curv))(p_.paint)
SC = finish(P, BONES, SCENE, lambda b: 'all')
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))

# ── The poses nothing may be missing in (posePup): for the exporter ─────────


def posed(lean=0.0, tilt=0.0, nod=0.0, wag=0.0, tail_x=-0.5, run=0.0):
    """Bind-pose space → this pose's, for every bone."""
    M, out = {}, {}
    rest = {}
    for name, parent, p in BONES:
        turn = Matrix.Identity(4)
        if name == 'body':
            turn = Matrix.Rotation(lean, 4, 'X')
        elif name == 'head':
            turn = trs((0, 0, 0), (nod, 0, tilt))
        elif name == 'tail':
            turn = trs((0, 0, 0), (tail_x, 0, wag))
        elif name.startswith(('sprocket', 'road')):
            turn = Matrix.Rotation(run * TAU, 4, 'X')
        elif name.startswith(('lugsBack', 'lugsNose')):
            turn = Matrix.Rotation(math.pi / q(5, 4) * run, 4, 'X')
        elif name.startswith('lugs'):
            turn = Matrix.Translation((0, 0, (2 * TZ / q(8, 6)) * run * (-1 if 'Low' in name else 1)))
        up = M[parent] if parent else Matrix.Identity(4)
        rest[name] = (rest[parent] if parent else Vector()) + Vector(p)
        M[name] = up @ Matrix.Translation(p) @ turn
        out[name] = M[name] @ Matrix.Translation(-rest[name])
    return out


EXTRA = {'lugs': [q(8, 6), q(5, 4)]}     # to a run, to an end: what one lug's step is
SEEN = [posed(), posed(-0.22, 0.35, 0.36, 0.6, -0.2, 0.25), posed(-0.22, -0.35, 0.24, -0.6, -0.2, 0.5), posed(0.08, 0.0, -0.16, 0.6, -0.5, -0.45), posed(0.08, 0.35, -0.04, -0.6, -0.5, -0.25)]
