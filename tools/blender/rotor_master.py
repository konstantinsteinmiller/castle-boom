"""
The Rotor Master, sculpted after promotion/hero/rotor-master.jpeg (roadmap
#3d-rotor): a helicopter's pilot and the helicopter at once. Lime armour with
bolts in it over gunmetal, a rotor on a mast over his helmet, a riveted brim
over green goggles, a respirator, two ducted fans at his back, a little
propeller in his chest, and for each hand a gauntlet in hazard stripes with a
four-bladed propeller on its end.
Same skeleton as every Master, so every pose moves him; six bones of his own
turn all the time (the rotors).

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/rotor_master.py').read(), 'rotor', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "RotorMaster" (and touches no other); `export_sculpt.py`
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
HEAD = 1.13
ROTOR = (0, 0.560 * HEAD, -0.018 * HEAD)     # the hub, in head space
PROP_Y = -0.286                              # a fist's propeller, under the elbow
CHEST = (0, 0.034, 0.250)
DUCT = (0.322, 0.236, -0.246)
DUCT_R = (0.10, 0.20)                        # nose up a little, and out
_d = [trs(r=(-DUCT_R[0], s * DUCT_R[1], 0)).to_3x3() @ Vector((0, 0, 1)) for s in (-1, 1)]
SPUN = [('rotor', 'head', ROTOR), ('propL', 'elbowL', (0, PROP_Y, 0)), ('propR', 'elbowR', (0, PROP_Y, 0)), ('prop', 'chest', CHEST),
        ('fanL', 'chest', (-DUCT[0], *DUCT[1:])), ('fanR', 'chest', DUCT)]
ORDER = [b[0] for b in BONES] + [b[0] for b in SPUN]
EXTRA = {'light': [1.30, 1.30, 1.28], 'spin': [3, *ROTOR, 0, 1, 0, 11, 5, 0, PROP_Y, 0, 0, 1, 0, -14, 7, 0, PROP_Y, 0, 0, 1, 0, 14, 2, *CHEST, 0, 0, 1, -5,
                                             2, *SPUN[4][2], *_d[0], 9, 2, *SPUN[5][2], *_d[1], -9]}


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

def sheen(base, light, k):
    """Painted light from the upper left in front, a hard edge to it."""
    W = rgb(light)

    def f(v, n, tag, ao, curv):
        c = base(v, n, tag, ao, curv)
        s = 0.60 * n.y - 0.42 * n.x + 0.48 * n.z
        return mix(c, W, k * max(0, min(1, (s - 0.70) * 4.5)) * ao)
    return f


def lime(y0, y1, **k):
    return sheen(coat('#b4e83c', '#7cc022', '#3c7414', y0, y1, edge='#eaffa8', edge_k=0.6, crease='#16280a', **k), '#e4ff86', 0.55)


def gun(y0, y1, **k):
    return sheen(coat('#5c606a', '#363a42', '#16181d', y0, y1, edge='#b8bec8', edge_k=0.7, crease='#08090b', **k), '#b4b8c2', 0.5)


def dark(y0, y1, **k):
    return coat('#3c3f47', '#25272d', '#101114', y0, y1, edge='#80858f', edge_k=0.5, crease='#060607', **k)


def steel(y0, y1, **k):
    return sheen(coat('#c4c9d2', '#7f858f', '#3c4049', y0, y1, edge='#f4f7fa', edge_k=0.65, crease='#121317', **k), '#ffffff', 0.6)


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


# ── Shapes ──────────────────────────────────────────────────────────────────

def groove(name, bone, spots, w=0.0034, c='#2a4410'):
    """A panel's seam."""
    # (three points across: a seam is seen as a line only)
    V, F, T = tube_on(spots, w=w, proud=0.0036)
    n = len(spots)
    return add(name, bone, ([V[i * 5 + j] for i in range(n) for j in (0, 2, 4)],
                            [(i * 3 + j, i * 3 + j + 1, i * 3 + 4 + j, i * 3 + 3 + j) for i in range(n - 1) for j in range(2)]), flat(c), outline=False)


def glint(name, bone, spots, w=0.0080, c='#eaffb0'):
    """A hard, pale stroke of light, drawn out to a point at both ends."""
    V, F, T = tube_on(spots, w=w, proud=0.0042)
    n = len(spots)
    for i in range(n):
        k = math.sin(math.pi * (i + 0.35) / (n - 0.3)) ** 0.6
        for j in range(5):
            o = Vector(spots[i][0])
            V[i * 5 + j] = o.lerp(V[i * 5 + j], k) if j not in (0, 4) else o + (V[i * 5 + j] - o) * k
    return add(name, bone, ([V[i * 5 + j] for i in range(n) for j in (0, 2, 4)],
                            [(i * 3 + j, i * 3 + j + 1, i * 3 + 4 + j, i * 3 + 3 + j) for i in range(n - 1) for j in range(2)]), flat(c), outline=False)


def mirrored(o):
    return list(o) + [(-q[0], *q[1:]) for q in o[-2:0:-1]]


def turned(p, n):
    """Stand something modelled along +y at p, its top along n."""
    q = Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
    return Matrix.Translation(Vector(p)) @ q


def bolt(r):
    return lathe([(r * 1.05, -r * 0.4), (r * 0.72, r * 0.62)], 5, 0, cap=False)


def bolts(name, bone, spots, r=0.0105, paint=None):
    """Bolt heads on the skin: spots [(point, outward)…]."""
    G = []
    for p, n in spots:
        V, F = moved(bolt(r), turned(p, n))
        V.append(Vector(p) + Vector(n).normalized() * r * 0.80)
        G.append((V, F + [(10, 5 + j, 5 + (j + 1) % 5) for j in range(5)]))
    return add(name, bone, merge(G), paint or flat('#aab0ba'), outline=False)


def port_paint(r, m):
    """Steel on the rim, dark in the well (`m`: where it stands)."""
    A, B, I = steel(-9, 9), rgb('#15171b'), m.inverted()
    return lambda v, n, tag, ao, curv: B if math.hypot((I @ v).x, (I @ v).z) < r * 0.66 else A(v, n, tag, ao, curv)


def port(name, bone, m, r, rim=None):
    """A round fitting: a steel cup, a dark well, a boss in it."""
    add(f'{name}cup', bone, lathe([(r, -0.014), (r * 1.05, 0.006), (r * 0.86, 0.015), (r * 0.62, 0.003), (0.0, 0.002)], 11, 0, cap=False), rim or port_paint(r, m), sharp=40, hull=0.7).xf(m)
    add(f'{name}boss', bone, lathe([(r * 0.42, 0.002), (r * 0.36, 0.012), (0.0, 0.015)], 7, 0, cap=False), flat('#5a5f69'), outline=False).xf(m)


U = 0.225


def patch(name, o, h, paint, seg=0.17, depth=0.012, bevel=0.007, grid=0.20, **k):
    """A plate on the helmet, its outline drawn in (azimuth, elevation)."""
    V, F = plate(curve(o, seg), lambda x, y: 0.0, h=h / U, depth=depth / U, bevel=bevel / U, grid=grid)
    W = []
    for v in V:
        d = Vector((math.sin(v.x) * math.cos(v.y), math.sin(v.y), math.cos(v.x) * math.cos(v.y)))
        W.append(HC + helm_at(d, v.z * U))
    return add(name, 'head', (W, F), paint, sharp=k.pop('sharp', 40), **k)


def beam(stations):
    """A bar along stations (x, z, y low, y high, depth), its long edges bevelled."""
    R = []
    n = len(stations)
    for i, (x, z, y0, y1, d) in enumerate(stations):
        a, b = stations[max(0, i - 1)], stations[min(n - 1, i + 1)]
        t = Vector((b[0] - a[0], 0, b[1] - a[1])).normalized()
        out = Vector((-t.z, 0, t.x))
        if out.dot(Vector((x, 0, z + 0.05))) < 0:
            out = -out
        c = 0.007
        p = Vector((x, 0, z))
        R.append([p + out * q + Vector((0, y, 0)) for q, y in ((-d, y0), (-c, y0), (0, y0 + c), (0, y1 - c), (-c, y1), (-d, y1))])
    return loft(R)


def blade(r0, r1, w0, w1, pitch=0.30, thick=0.007, tip=0.0, rows=3):
    """A propeller's blade along +x, lying flat, its leading edge up."""
    R = []
    for i in range(rows):
        t = i / (rows - 1)
        x, w = r0 + (r1 - r0) * t, w0 + (w1 - w0) * t
        a = pitch * (1 - 0.35 * t)
        h = thick * (1 - 0.35 * t)
        c, s = math.cos(a), math.sin(a)
        R.append([(x + tip * q * (1 if i == rows - 1 else 0), q * w * s + y * h, q * w * c) for q, y in ((-1, 0), (-0.55, 1), (0.6, 1), (1, 0), (0.6, -1), (-0.55, -1))])
    return loft(R)


def blades(n, geo, turn=0.0):
    return merge([moved(geo, trs(r=(0, TAU * i / n + turn, 0))) for i in range(n)])


def vane(r1, warm='#8c7160'):
    """A blade's paint: bare metal, one worn band near the tip."""
    A, B, C, D = rgb('#eef1f4'), rgb('#a9afb8'), rgb('#6c717b'), rgb(warm)

    def f(v, n, tag, ao, curv):
        r = math.hypot(v.x, v.z)
        c = mix(B, A, 0.25 + 0.75 * max(0, min(1, r / r1)))
        c = mix(c, C, 0.65 * max(0, -n.y))
        c = mix(c, rgb('#ffffff'), 0.5 * max(0, curv))
        return mix(c, D, 0.75 if tag > 0.5 else 0.0)
    return f


# ── Head ────────────────────────────────────────────────────────────────────

half = [(0.0, 0.050), (0.080, 0.056), (0.158, 0.050), (0.170, -0.010), (0.150, -0.080), (0.090, -0.150), (0.0, -0.172)]
HG = helmet_geo(half, seg=0.044, steps=7)
SHELL, LOW = lime(-0.02, 0.42), gun(-0.06, 0.26)
HELM = add('helmet', 'head', HG, lambda v, n, tag, ao, curv: rgb('#0c0e0c') if tag > 0.5 else (LOW if v.y < 0.05 or (v.z > 0.06 and v.y < 0.25) else SHELL)(v, n, tag, ao, curv), sharp=50)
V, F = ellipsoid(0.188, 0.190, 0.190, 14, 7)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.0)) for v in V], F), coat('#20261c', '#12160f', '#080a07', 0.0, 0.36, edge_k=0.0), outline=False)
face = onto(FACE)


def spot(a, e, lift=0.0):
    p, n = on_helm(a, e)
    return p + n * lift, n


# A gunmetal band over the skull, riveted, and its two edges
R = []
for i in range(11):
    a = 0.40 + (3.05 - 0.40) * i / 10
    w = 0.050 + 0.008 * math.sin(math.pi * i / 10)
    row = []
    for x, g in ((-w, -0.014), (-w, 0.007), (-w * 0.86, 0.013), (w * 0.86, 0.013), (w, 0.007), (w, -0.014)):
        q = helm_at(Vector((0, math.sin(a), math.cos(a))), g)
        row.append(HC + Vector((x, q.y - 0.10 * x * x / 0.23, q.z)))
    R.append(row)
add('band', 'head', loft(R), gun(0.16, 0.46), sharp=40, hull=0.6)
S = []
for a in (0.74, 1.16, 1.98, 2.42):
    for x in (-0.036, 0.036):
        q = helm_at(Vector((0, math.sin(a), math.cos(a))), 0.0125)
        S.append((HC + Vector((x, q.y, q.z)), q))
bolts('bandbolts', 'head', S, 0.0080)

# The back of the skull, low: a gunmetal neck guard
patch('nape', [(2.02, 0.02), (2.50, 0.10), (3.7832, 0.10), (4.2632, 0.02), (4.20, -0.62), (3.60, -0.74), (2.6832, -0.74), (2.08, -0.62)], 0.012, gun(-0.02, 0.24), seg=0.30, grid=0.34, hull=0.7)
bolts('napebolts', 'head', [spot(a, -0.05, 0.012) for a in (2.36, 2.90, 3.38, 3.92)], 0.0075)

# The brim: a riveted lime bar, its ends run back to the ears in steel
BY = (0.232, 0.300)
bz = lambda x: 0.268 - 0.55 * x * x  # noqa: E731
FRONT = add('brim', 'head', beam([(x, bz(x), *BY, 0.060) for x in (-0.176, -0.118, -0.060, 0.0, 0.060, 0.118, 0.176)]), lime(0.215, 0.305), sharp=34, hull=0.8)
bolts('brimbolts', 'head', [((sd * x, y, bz(x) - 0.0005), (sd * 0.2, 0, 1)) for sd in (-1, 1) for x in (0.156,) for y in (0.250, 0.283)], 0.0085)
glint('brimshine', 'head', [((x, 0.287, bz(x)), (0, 0.1, 1)) for x in (-0.128, -0.090, -0.050, -0.012)], w=0.0060, c='#f0ffc0')

# Goggles: one frame, a notch over the nose, two slanted green lights
o = [(0.0, 0.206), (0.034, 0.214), (0.150, 0.236), (0.166, 0.214), (0.158, 0.146), (0.112, 0.098), (0.056, 0.104), (0.022, 0.132), (0.0, 0.136)]
gog = lambda x, y: face(x * 0.95, y) + 0.010  # noqa: E731
GOG = add('goggles', 'head', plate(curve(mirrored(o), 0.034), gog, h=0.022, depth=0.03, bevel=0.007, grid=0.036), coat('#3f7a2c', '#23501c', '#0e2410', 0.09, 0.24, edge='#a6f07a', edge_k=0.6, crease='#050a05'), sharp=30, hull=0.7)

# The respirator: a keel, planes falling away from it, a chin of its own
mask = lambda x, y: helm_front(0, max(y, 0.03)) + 0.022 - 0.46 * abs(x) - 0.22 * max(0, y - 0.085) - 0.35 * max(0, 0.05 - y)  # noqa: E731
o = [(0.0, 0.130), (0.026, 0.122), (0.050, 0.096), (0.112, 0.086), (0.118, 0.052), (0.082, 0.004), (0.042, -0.012), (0.0, -0.014)]
MASK = add('mask', 'head', plate(curve(mirrored(o), 0.034), mask, h=0.012, depth=0.07, bevel=0.007, grid=0.034), gun(-0.03, 0.14), sharp=22, hull=0.7)
o = [(0.0, 0.042), (0.030, 0.034), (0.044, -0.004), (0.026, -0.030), (0.0, -0.032)]
add('chin', 'head', plate(curve(mirrored(o), 0.03), lambda x, y: mask(x, y) + 0.004, h=0.018, depth=0.05, bevel=0.008, grid=0), gun(-0.05, 0.05), sharp=22, hull=0.6)


def head_parts(sd, t):
    # A lens: white where it burns, green to its rim
    e = [(0.020, 0.152), (0.036, 0.182), (0.136, 0.216), (0.148, 0.200), (0.142, 0.154), (0.106, 0.116), (0.062, 0.120)]
    add(f'eye{t}', 'head', plate(curve([(sd * x, y) for x, y in e], 0.026), lambda x, y: gog(x, y) + 0.018, h=0.012, depth=0.010, bevel=0.005, grid=0.022),
        lambda v, n, tag, ao, curv: ramp([(0, '#ffffff'), (0.50, '#f0ffe6'), (0.80, '#8dff66'), (1, '#1fd032')], math.hypot((v.x - sd * 0.086) * 0.85, (v.y - 0.164 - 0.22 * (abs(v.x) - 0.086)) * 1.35) / 0.052), glow=True, outline=False)
    # The brim's end, back to the ear
    add(f'brimend{t}', 'head', beam([(sd * x, z, 0.235, 0.297, 0.034) for x, z in ((0.170, 0.246), (0.206, 0.200), (0.232, 0.130), (0.243, 0.052))]), gun(0.21, 0.31), sharp=34, hull=0.7)
    bolts(f'endbolt{t}', 'head', [((sd * 0.2385, 0.266, 0.090), (1.0 * sd, 0, 0.16))], 0.0085)
    # A guard round the ear, down the jaw to the respirator
    patch(f'guard{t}', [(sd * a, e_) for a, e_ in ((1.02, 0.12), (1.20, 0.52), (1.60, 0.66), (1.98, 0.46), (2.06, 0.0), (1.98, -0.52), (1.40, -0.80), (0.92, -0.86), (0.66, -0.80), (0.80, -0.36))], 0.013, gun(-0.04, 0.32), seg=0.26, grid=0.32, hull=0.7)
    patch(f'jaw{t}', [(sd * a, e_) for a, e_ in ((0.80, -0.30), (1.16, -0.22), (1.22, -0.62), (1.00, -0.78), (0.70, -0.76))], 0.028, gun(-0.02, 0.16), seg=0.3, grid=0, hull=0.6)
    p, n = spot(sd * 0.99, -0.50, 0.030)
    port(f'jawport{t}', 'head', turned(p, n), 0.020)
    bolts(f'guardbolt{t}', 'head', [spot(sd * a, e_, 0.013) for a, e_ in ((1.30, 0.46), (1.88, 0.36), (1.86, -0.42))], 0.0080)
    # Headphones: a cup, a bright ring, a dark well with a grille's hub
    m = trs((sd * 0.226, 0.170, -0.012), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.076, -0.03), (0.092, -0.010), (0.092, 0.018), (0.080, 0.034), (0.060, 0.038), (0.054, 0.020), (0.0, 0.016)], 16, 0, cap=False), steel(0.06, 0.28), sharp=36, hull=0.7).xf(m)
    add(f'well{t}', 'head', lathe([(0.053, 0.0215), (0.0, 0.0185)], 14, 0, cap=False), flat('#15171b'), outline=False).xf(m)
    add(f'earhub{t}', 'head', lathe([(0.030, 0.018), (0.028, 0.030), (0.016, 0.036), (0.0, 0.037)], 10, 0, cap=False), gun(0.12, 0.22), outline=False).xf(m)


both(head_parts)


def skull_lines(sd, t):
    q = lambda c, seg=0.18: path(lambda a, e: on_helm(sd * a, e), c, seg)  # noqa: E731
    groove(f'seam1{t}', 'head', q([(0.62, 0.40), (0.86, 0.72), (1.10, 0.98), (1.95, 1.06)]))
    groove(f'seam2{t}', 'head', q([(0.94, 0.82), (1.55, 0.70), (2.10, 0.62), (2.60, 0.62)]))
    bolts(f'skullbolts{t}', 'head', [spot(sd * a, e, 0.001) for a, e in ((0.72, 0.72), (1.02, 0.66), (1.55, 0.82), (2.10, 0.44), (2.50, 0.42))], 0.0080)


both(skull_lines)
glint('shine1', 'head', path(on_helm, [(-0.62, 0.62), (-0.70, 0.86), (-0.78, 1.02)], 0.10), w=0.0130)
glint('shine2', 'head', path(on_helm, [(-0.98, 0.50), (-1.10, 0.76)], 0.12), w=0.0075)

# The mast: a flange, a shaft, a collar
c = (0, 0, -0.018)
add('mastfoot', 'head', lathe([(0.070, 0.392), (0.068, 0.412), (0.050, 0.436), (0.034, 0.442), (0.018, 0.442)], 14, 0, cap=False), steel(0.38, 0.45), sharp=34, hull=0.7).xf(trs(c))
add('mast', 'head', lathe([(0.021, 0.430), (0.021, 0.506), (0.033, 0.510), (0.033, 0.532), (0.0, 0.534)], 12, 0, cap=False), steel(0.40, 0.56), sharp=34, hull=0.8).xf(trs(c))

for q in P:
    q.xf(trs(s=(HEAD, HEAD, HEAD)))

# The rotor, on a bone of its own
add('hub', 'rotor', lathe([(0.0, -0.030), (0.040, -0.030), (0.050, -0.018), (0.050, 0.014), (0.034, 0.022), (0.030, 0.046), (0.0, 0.056)], 12, 0), steel(-0.04, 0.06), sharp=34, hull=0.8)
clamp = moved(box(0.080, 0.022, 0.030), trs((0.078, 0, 0)))
add('clamps', 'rotor', blades(4, clamp, 0.35), gun(-0.02, 0.02), hull=0.7)
add('rotorblades', 'rotor', blades(4, blade(0.098, 0.500, 0.024, 0.047, pitch=0.24, thick=0.0085, tip=0.016), 0.35), vane(0.5), sharp=30, hull=0.9, thin=0.004)
S = blades(4, moved(merge([blade(0.412, 0.430, 0.0452, 0.0458, pitch=0.24 * 0.72, thick=0.0098, rows=2)]), trs()), 0.35)
add('rotorbands', 'rotor', S, flat('#8d7664'), outline=False)

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.170), (0.080, 0.204), (0.068, 0.214), (0.076, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.100, 0.088, 0.0), (-0.098, 0.126, 0.110, 0.0), (-0.070, 0.152, 0.130, 0.004), (-0.030, 0.182, 0.148, 0.008), (0.020, 0.206, 0.160, 0.012),
     (0.070, 0.218, 0.164, 0.012), (0.115, 0.214, 0.156, 0.008), (0.152, 0.188, 0.140, 0.002), (0.178, 0.150, 0.116, 0.0), (0.192, 0.106, 0.090, 0.0)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.5, 14) for y, rx, rz, cz in (T[0], T[1], T[3], T[5], T[7], T[9])]), dark(-0.14, 0.19), sharp=60)
FINE = Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(T)]), None)
front = onto(FINE, fallback=0.05)
SK = Skin(FINE)

# The breastplate: one shell, a raised belly with a ledge on top, bolts
o = [(0.0, 0.112), (0.060, 0.128), (0.084, 0.164), (0.146, 0.152), (0.186, 0.108), (0.196, 0.040), (0.176, -0.024), (0.124, -0.074), (0.060, -0.094), (0.0, -0.098)]
BREAST = Skin(add('breast', 'chest', plate(curve(mirrored(o), 0.052), front, h=0.024, depth=0.02, bevel=0.009, grid=0.050), lime(-0.10, 0.17), sharp=30, hull=0.8))
o = [(0.0, 0.004), (0.086, 0.004), (0.122, 0.030), (0.168, 0.030), (0.160, -0.020), (0.112, -0.062), (0.054, -0.080), (0.0, -0.084)]
BELLY = Skin(add('belly', 'chest', plate(curve(mirrored(o), 0.042), lambda x, y: front(x, y) + 0.022, h=0.026, depth=0.012, bevel=0.009, grid=0.055), lime(-0.12, 0.10), sharp=30, hull=0.7))
bolts('breastbolts', 'chest', [BREAST.front(sd * x, y) for sd in (-1, 1) for x, y in ((0.110, 0.128), (0.166, 0.066))] + [BELLY.front(sd * x, y) for sd in (-1, 1) for x, y in ((0.138, 0.008), (0.094, -0.048))], 0.0105)
glint('breastshine', 'chest', path(BREAST.front, [(-0.092, 0.142), (-0.128, 0.134), (-0.158, 0.106)], 0.026), w=0.0080)
glint('breastshine2', 'chest', path(BREAST.front, [(-0.166, 0.094), (-0.174, 0.052)], 0.02), w=0.0055)
groove('keel', 'chest', path(BELLY.front, [(0.0, -0.040), (0.0, -0.076)], 0.03))
for sd, t in ((-1, 'L'), (1, 'R')):
    groove(f'breastseam{t}', 'chest', path(lambda x, y: BREAST.front(sd * x, y), [(0.072, 0.110), (0.106, 0.086), (0.150, 0.084), (0.180, 0.096)], 0.04))

# A little propeller in his chest: a ring, a dark well, three blades
cm = trs((0, CHEST[1], 0.218), (math.pi / 2, 0, 0))
add('ring', 'chest', lathe([(0.052, -0.040), (0.072, -0.040), (0.074, 0.016), (0.065, 0.026), (0.055, 0.025), (0.051, 0.006), (0.052, -0.040)], 16, 0, cap=False), steel(-0.06, 0.12), sharp=36, hull=0.6).xf(cm)
add('chestwell', 'chest', lathe([(0.054, 0.007), (0.0, 0.004)], 12, 0, cap=False), dark(-0.02, 0.09), outline=False).xf(cm)
fz = trs((0, 0, 0), (math.pi / 2, 0, 0))
add('chesthub', 'prop', lathe([(0.0, -0.022), (0.013, -0.022), (0.016, -0.004), (0.015, 0.008), (0.008, 0.017), (0.0, 0.018)], 10, 0), steel(-0.02, 0.02), outline=False).xf(fz)
G = []
for i in range(3):
    R = []
    for r, w in ((0.012, 0.0050), (0.030, 0.0120), (0.050, 0.0125), (0.066, 0.0030)):
        R.append([(r, q * w * 0.35 + y * 0.0032, q * w) for q, y in ((-1, 0), (0, 1), (1, 0), (0, -1))])
    G.append(moved(loft(R), trs(r=(0, TAU * i / 3 + 0.5, 0))))
add('chestblades', 'prop', merge(G), vane(0.07), sharp=40, hull=1.0, thin=0.002).xf(fz)

# The collar: a gunmetal yoke, its point down on the breastplate
add('collar', 'chest', lathe([(0.084, 0.150), (0.142, 0.156), (0.150, 0.174), (0.126, 0.200), (0.112, 0.226), (0.098, 0.228), (0.084, 0.212)], 16, 0, sz=0.92, cap=False), gun(0.14, 0.24), sharp=40, hull=0.7)
o = [(0.0, 0.172), (0.060, 0.172), (0.078, 0.158), (0.052, 0.126), (0.020, 0.100), (0.0, 0.096)]
add('yoke', 'chest', plate(curve(mirrored(o), 0.04), lambda x, y: front(0, min(y, 0.13)) + 0.024 - 0.16 * abs(x), h=0.012, depth=0.05, bevel=0.007, grid=0.036), gun(0.08, 0.20), sharp=24, hull=0.6)


def pauldron(sd, t):
    at = trs((sd * 0.286, 0.084, -0.002), (0, 0, -sd * 0.16))
    # A lime dome in a heavy gunmetal rim
    D = add(f'pad{t}', 'chest', lathe([(0.0, 0.120), (0.030, 0.118), (0.066, 0.104), (0.096, 0.074), (0.114, 0.030), (0.118, -0.018), (0.100, -0.020), (0.0, 0.020)][::-1], 16, 0, sz=1.08, n=2.3), lime(-0.03, 0.21), sharp=60, hull=0.8).xf(at)
    add(f'padrim{t}', 'chest', lathe([(0.100, -0.006), (0.120, -0.004), (0.132, -0.014), (0.134, -0.040), (0.124, -0.052), (0.104, -0.050)], 16, 0, sz=1.08, n=2.3, cap=False), gun(0.0, 0.10), sharp=40, hull=0.7).xf(at)
    K = Skin(D)
    # A stud on top, a port in front and behind
    top = at @ Vector((0, 0.116, 0))
    up = at.to_3x3() @ Vector((0, 1, 0))
    add(f'stud{t}', 'chest', lathe([(0.040, -0.012), (0.040, 0.006), (0.028, 0.036), (0.018, 0.038), (0.015, 0.030), (0.0, 0.030)], 11, 0, cap=False), steel(0.18, 0.25), sharp=34, hull=0.7).xf(turned(top, up))
    x0 = (at @ Vector((sd * 0.006, 0, 0))).x
    for k, fn in (('f', K.front), ('b', K.back)):
        p, n = fn(x0, 0.128)
        port(f'padport{t}{k}', 'chest', turned(p, n), 0.024)
    if sd < 0:
        glint(f'padshine{t}', 'chest', path(K.front, [(x0 - 0.052, 0.150), (x0 - 0.024, 0.176), (x0 + 0.010, 0.184)], 0.02), w=0.0085)
    else:
        glint(f'padshine{t}', 'chest', path(K.front, [(x0 - 0.064, 0.130), (x0 - 0.046, 0.160)], 0.018), w=0.0065)


both(pauldron)

# His back: a lime plate, a gunmetal pack, an arm out to each fan
o = [(0.0, 0.156), (0.110, 0.150), (0.176, 0.104), (0.186, 0.030), (0.150, -0.040), (0.080, -0.086), (0.0, -0.092)]
bk = lambda x, y: -SK.back(x, y)[0].z  # noqa: E731
turn_ = trs(r=(0, math.pi, 0))
add('backplate', 'chest', plate(curve(mirrored(o), 0.065), bk, h=0.020, depth=0.02, bevel=0.009, grid=0.065), lime(-0.10, 0.17), sharp=30, hull=0.7).xf(turn_)
PACK = Skin(add('pack', 'chest', loft([ring(y, rx, rz, cz, 4.2, 14) for y, rx, rz, cz in ((-0.052, 0.060, 0.030, -0.168), (-0.040, 0.078, 0.046, -0.176), (0.060, 0.092, 0.056, -0.188), (0.140, 0.090, 0.054, -0.190), (0.166, 0.070, 0.036, -0.184))]), gun(-0.06, 0.18), sharp=36, hull=0.8))
for i, y in enumerate((0.004, 0.034, 0.064)):
    p, n = PACK.back(0, y)
    add(f'louvre{i}', 'chest', rbox(0.096 + 0.008 * i, 0.014, 0.018, 0.004, 1), dark(-0.02, 0.09), outline=False).xf(Matrix.Translation(p) @ trs(r=(0.45, 0, 0)))
bolts('packbolts', 'chest', [PACK.back(sd * x, y) for sd in (-1, 1) for x, y in ((0.062, 0.130), (0.052, -0.026))], 0.0090)


def duct(sd, t):
    c = Vector((sd * DUCT[0], *DUCT[1:]))
    a = Vector((sd * 0.070, 0.110, -0.196))
    add(f'boom{t}', 'chest', tube([a, a.lerp(c, 0.5), c.lerp(a, 0.25)], 0.030, 10, 0.05), dark(0.05, 0.22), sharp=60, hull=0.7)
    # (modelled along +y, its mouth on top; stood along his way ahead)
    m = trs(c, (-DUCT_R[0], sd * DUCT_R[1], 0)) @ trs(r=(math.pi / 2, 0, 0))
    N = 18
    add(f'duct{t}', 'chest', lathe([(0.112, 0.070), (0.132, 0.062), (0.138, 0.020), (0.136, -0.040), (0.124, -0.078), (0.100, -0.080)], N, 0, cap=False), lime(0.06, 0.34), sharp=50, hull=0.8).xf(m)
    add(f'lip{t}', 'chest', lathe([(0.099, 0.010), (0.101, 0.078), (0.114, 0.098), (0.128, 0.094), (0.138, 0.076), (0.134, 0.058), (0.120, 0.050), (0.099, 0.010)], N, 0, cap=False), steel(0.06, 0.34), sharp=60, hull=0.8).xf(m)
    add(f'throat{t}', 'chest', lathe([(0.0, 0.000), (0.099, 0.000), (0.100, 0.060)], N, 0, cap=False), lambda v, n, tag, ao, curv: rgb('#14161a'), outline=False).xf(m)
    add(f'nozzle{t}', 'chest', lathe([(0.0, -0.088), (0.080, -0.092), (0.090, -0.124), (0.104, -0.126), (0.117, -0.072)], N, 0, cap=False), gun(0.06, 0.32), sharp=40, hull=0.7).xf(m)
    # A slot in its flank, bolts round it
    D = Skin(P[-4])
    n = (m.to_3x3() @ Vector((sd * 0.80, 0, -0.60 if False else 0.20))).normalized()
    q = D.cast(c + n, -n)
    add(f'slot{t}', 'chest', rbox(0.018, 0.010, 0.062, 0.004, 1), dark(0.0, 0.4), outline=False).xf(Matrix.Translation(q[0]) @ Vector((0, 1, 0)).rotation_difference(q[1]).to_matrix().to_4x4())
    S = []
    for k in range(5):
        b = TAU * (k + 0.5) / 5
        n = (m.to_3x3() @ Vector((math.cos(b), 0, math.sin(b)))).normalized()
        S.append(D.cast(c + m.to_3x3() @ Vector((0, -0.052, 0)) + n, -n))
    bolts(f'ductbolts{t}', 'chest', S, 0.0085)
    if sd < 0:
        glint(f'ductshine{t}', 'chest', path(lambda b, y: D.cast(c + m.to_3x3() @ Vector((math.cos(b) * 0.5, y, math.sin(b) * 0.5)), -(m.to_3x3() @ Vector((math.cos(b), 0, math.sin(b))))), [(-2.10, 0.040), (-2.10, -0.030)], 0.02), w=0.0090)
    # The fan: a spike and nine blades
    f = f'fan{t}'
    mf = trs(r=(-DUCT_R[0], sd * DUCT_R[1], 0)) @ trs(r=(math.pi / 2, 0, 0))
    add(f'spike{t}', f, lathe([(0.036, 0.012), (0.034, 0.032), (0.020, 0.062), (0.0, 0.082)], 9, 0, cap=False), steel(-0.04, 0.05), sharp=50, hull=0.7).xf(mf)
    G = []
    for i in range(8):
        R = []
        for r, w, a_ in ((0.028, 0.013, 0.75), (0.094, 0.022, 0.45)):
            c_, s_ = math.cos(a_), math.sin(a_)
            R.append([(r, 0.030 + q_ * w * s_ + y_ * 0.003, q_ * w * c_) for q_, y_ in ((-1, 0), (0, 1), (1, 0), (0, -1))])
        G.append(moved(loft(R, False, True), trs(r=(0, TAU * i / 8, 0))))
    add(f'fanblades{t}', f, merge(G), lambda v, n, tag, ao, curv: mix(rgb('#4a4e57'), rgb('#aeb4bd'), max(0, n.z) ** 2), sharp=40, outline=False).xf(mf)


both(duct)

# The waist: gunmetal lames, each folded to a point in front
add('waist', 'spine', lathe([(0.0, -0.080), (0.098, -0.080), (0.106, -0.040), (0.104, 0.030), (0.112, 0.095)], 14, 0, sz=0.88, cap=False), dark(-0.1, 0.1), sharp=60)
for i, (y, r) in enumerate(((-0.054, 0.116), (-0.010, 0.114), (0.034, 0.118))):
    V, F = lathe([(0.094, y - 0.022), (r, y - 0.022), (r + 0.006, y - 0.008), (r + 0.001, y + 0.017), (0.094, y + 0.020)], 18, 0, sz=0.90, n=2.3, cap=False)
    V = [Vector((v.x, v.y - 0.018 * max(0, 1 - abs(v.x) / 0.075) * max(0, v.z / 0.1), v.z)) for v in V]
    add(f'lame{i}', 'spine', (V, F), gun(y - 0.04, y + 0.025), sharp=40, hull=0.5)

HP = [(0.066, 0.134, 0.114), (0.044, 0.156, 0.130), (0.008, 0.164, 0.134), (-0.030, 0.148, 0.128), (-0.064, 0.104, 0.114), (-0.090, 0.062, 0.090), (-0.100, 0.030, 0.054)]
HIP = add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 16) for y, rx, rz in HP]), lime(-0.13, 0.09), sharp=60)
HS = Skin(HIP)
hipf = onto(Piece('finehip', 'hips', *loft([ring(y, rx, rz, 0, 2.4, 72) for y, rx, rz in spline(HP)]), None), fallback=0.03)
add('belt', 'hips', lathe([(0.118, 0.034), (0.160, 0.032), (0.170, 0.044), (0.167, 0.070), (0.152, 0.080), (0.118, 0.080)], 18, 0, sz=0.85, cap=False), lime(-0.02, 0.09), sharp=40, hull=0.7)
o = [(0.0, 0.084), (0.066, 0.084), (0.074, 0.070), (0.060, 0.022), (0.0, 0.018)]
add('buckle', 'hips', plate(curve(mirrored(o), 0.045), lambda x, y: hipf(x, 0.03) + 0.020 - 0.03 * abs(x), h=0.014, depth=0.03, bevel=0.008, grid=0.040), gun(0.0, 0.09), sharp=26, hull=0.6)
o = [(0.0, 0.006), (0.052, 0.012), (0.074, 0.000), (0.040, -0.062), (0.0, -0.088)]
add('cod', 'hips', plate(curve(mirrored(o), 0.045), lambda x, y: hipf(x * 0.8, max(y, -0.075)) + 0.004, h=0.012, depth=0.03, bevel=0.007, grid=0.04), lime(-0.10, 0.03), sharp=30, hull=0.6)
bolts('hipbolts', 'hips', [HS.front(sd * 0.104, 0.012) for sd in (-1, 1)] + [HS.back(sd * 0.080, 0.006) for sd in (-1, 1)], 0.0095)

# ── Arms: a gauntlet in hazard stripes, a propeller for a hand ──────────────


def stripes(y0, y1, r0, r1, n=8, lean=0.42, fill=0.5):
    """Slanted bars round a cylinder: closed slabs."""
    G = []
    for i in range(n):
        R = []
        for k in range(2):
            a = TAU * (i + fill * k) / n
            R.append([(math.sin(a + s) * r, y, math.cos(a + s) * r) for r, y, s in ((r0, y0, 0), (r1, y0, 0), (r1, (y0 + y1) / 2, lean / 2), (r1, y1, lean), (r0, y1, lean))])
        G.append(loft(R))
    return merge(G)


def arm(sd, t):
    sh, el, pr = f'shoulder{t}', f'elbow{t}', f'prop{t}'
    add(f'arm{t}', sh, lathe([(0.0, -0.02), (0.060, -0.03), (0.062, -0.060), (0.054, -0.072), (0.056, -0.215)], 12, 0, cap=False), dark(-0.24, 0.0), sharp=40, hull=0.5)
    SL = Skin(add(f'sleeve{t}', sh, lathe([(0.054, -0.086), (0.072, -0.090), (0.076, -0.102), (0.074, -0.148), (0.066, -0.160), (0.050, -0.160)], 14, 0, cap=False), gun(-0.17, -0.07), sharp=40, hull=0.7))
    glint(f'sleeveshine{t}', sh, path(SL.round, [(-0.5, -0.100), (-0.5, -0.146)], 0.015), w=0.0070, c='#c6cad2')
    add(f'elbowball{t}', el, ellipsoid(0.064, 0.056, 0.064, 11, 5), dark(-0.05, 0.06), hull=0.5)
    # The gauntlet
    B = Skin(add(f'gauntlet{t}', el, lathe([(0.040, -0.026), (0.064, -0.028), (0.088, -0.044), (0.097, -0.060), (0.100, -0.150)], 18, 0, cap=False), gun(-0.17, -0.02), sharp=40, hull=0.8))
    glint(f'gauntshine{t}', el, path(B.round, [(-0.55, -0.066), (-0.55, -0.128)], 0.02), w=0.0085, c='#c6cad2')
    # A housing along its outside
    add(f'housing{t}', el, rbox(0.052, 0.100, 0.040, 0.011, 1), gun(-0.15, -0.02), sharp=36, hull=0.7).xf(trs((sd * 0.090, -0.092, -0.022), (0, sd * 1.32, 0)))
    bolts(f'gauntbolts{t}', el, [B.round(a, -0.062) for a in (0.0, 1.1 * -sd, 2.6)], 0.0085)
    # The hazard band: black, yellow bars on it
    add(f'hazard{t}', el, lathe([(0.090, -0.146), (0.108, -0.147), (0.108, -0.198), (0.098, -0.206), (0.070, -0.207)], 18, 0, cap=False), dark(-0.22, -0.13), sharp=40, hull=0.8)
    add(f'bars{t}', el, stripes(-0.196, -0.154, 0.099, 0.1130, lean=sd * 0.42), coat('#ffd84a', '#f4b41c', '#a86a08', -0.21, -0.14, edge='#fff0a0', edge_k=0.4, crease='#4a2c04'), sharp=30, outline=False)
    # The nose: rings stepping down to the shaft
    add(f'nose{t}', el, lathe([(0.088, -0.200), (0.090, -0.216), (0.076, -0.224), (0.070, -0.238), (0.050, -0.242), (0.048, -0.262)], 14, 0, cap=False), steel(-0.27, -0.19), sharp=34, hull=0.7)
    # The propeller, on its own bone: a hub, a spinner, four blades
    add(f'spinner{t}', pr, lathe([(0.044, 0.022), (0.050, 0.012), (0.050, -0.012), (0.038, -0.022), (0.030, -0.043), (0.0, -0.056)], 11, 0, cap=False), steel(-0.06, 0.03), sharp=36, hull=0.8)
    cl = moved(box(0.036, 0.018, 0.022), trs((0.058, 0, 0)))
    add(f'grips{t}', pr, blades(4, cl), gun(-0.02, 0.02), hull=0.6)
    add(f'propblades{t}', pr, blades(4, blade(0.066, 0.226, 0.017, 0.034, pitch=-sd * 0.40, thick=0.0075, tip=0.006)), vane(0.226), sharp=30, hull=1.0, thin=0.004)
    add(f'propbands{t}', pr, blades(4, blade(0.180, 0.192, 0.0292, 0.0300, pitch=-sd * 0.40 * 0.74, thick=0.0082, rows=2)), flat('#8d7664'), outline=False)


both(arm)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee, foot, A = f'hip{t}', f'knee{t}', f'foot{t}', 0.225
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 10, 5), dark(-0.07, 0.07), outline=False)
    add(f'thighcore{t}', hip, lathe([(0.066, -0.02), (0.060, -0.235)], 12, 0, cap=False), dark(-0.26, 0.0), outline=False)
    B = Skin(add(f'thigh{t}', hip, lathe([(0.060, -0.036), (0.080, -0.040), (0.089, -0.056), (0.087, -0.130), (0.078, -0.164), (0.060, -0.168)], 16, 0, sz=1.04, n=2.2, cap=False), gun(-0.18, -0.02), sharp=40, hull=0.8))
    glint(f'thighshine{t}', hip, path(lambda a, y: B.round(a, y), [(-0.46, -0.060), (-0.46, -0.138)], 0.03), w=0.0095, c='#c6cad2')
    groove(f'thighseam{t}', hip, path(lambda a, y: B.round(sd * a, y), [(0.90, -0.048), (0.90, -0.100), (1.30, -0.116), (1.30, -0.150)], 0.3), c='#0e0f12')
    # Shin: a gunmetal greave flaring into the boot, a lime cuff on top
    S = Skin(add(f'shin{t}', knee, lathe([(0.0, -0.014), (0.078, -0.016), (0.092, -0.040), (0.096, -0.090), (0.103, -0.232)], 16, 0, sz=1.05, n=2.2, cap=False), gun(-0.24, 0.0), sharp=45, hull=0.8))
    add(f'cuff{t}', knee, lathe([(0.076, -0.004), (0.094, -0.006), (0.104, -0.020), (0.105, -0.042), (0.096, -0.054)], 16, 0, sz=1.04, n=2.2, cap=False), lime(-0.07, 0.01), sharp=40, hull=0.7)
    add(f'kneering{t}', knee, lathe([(0.056, 0.036), (0.074, 0.034), (0.080, 0.018), (0.074, 0.004), (0.060, 0.000)], 12, 0, cap=False), dark(-0.02, 0.04), outline=False)
    # The knee: a lime block with a face, folded at the sides
    cap_ = lambda x, y: 0.122 - 0.75 * max(0, abs(x) - 0.030) - 0.55 * max(0, y - 0.022) - 0.22 * max(0, -0.030 - y)  # noqa: E731
    o = [(0.0, 0.066), (0.044, 0.062), (0.070, 0.026), (0.066, -0.044), (0.040, -0.088), (0.0, -0.092)]
    K = Skin(add(f'kneecap{t}', knee, plate(curve(mirrored(o), 0.036), cap_, h=0.018, depth=0.048, bevel=0.010, grid=0.030), lime(-0.10, 0.08), sharp=24, hull=0.6))
    glint(f'kneeshine{t}', knee, path(K.front, [(-0.022, 0.012), (-0.022, -0.036)], 0.02), w=0.0070)
    port(f'kneeport{t}', knee, trs((sd * 0.092, 0.008, -0.006), (0, 0, -sd * math.pi / 2)), 0.038)
    port(f'ankleport{t}', knee, trs((sd * 0.1135, -0.158, -0.018), (0, 0, -sd * math.pi / 2)), 0.036)
    # A lime band round the ankle, falling to the front
    add(f'ankle{t}', knee, lathe([(0.090, -0.015), (0.114, -0.016), (0.121, -0.007), (0.120, 0.011), (0.110, 0.018), (0.090, 0.016)], 16, 0, n=2.2, cap=False), lime(-0.22, -0.15), sharp=40, hull=0.7).xf(trs((0, -0.182, 0.004), (0.24, 0, 0), (0.96, 1, 1.04)))
    groove(f'shinseam{t}', knee, path(lambda a, y: S.round(sd * a, y), [(0.75, -0.056), (0.75, -0.100), (0.45, -0.124), (0.45, -0.150)], 0.3), c='#0e0f12')
    glint(f'shinshine{t}', knee, path(lambda a, y: S.round(a, y), [(-0.62, -0.076), (-0.60, -0.130)], 0.02), w=0.0085, c='#c6cad2')
    F0 = -0.309
    S_ = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.102, -0.180), (0.096, 0.104, -0.190), (0.134, 0.101, -0.203),
          (0.170, 0.090, -0.220), (0.196, 0.070, -0.240), (0.212, 0.044, -0.260), (0.217, 0.018, -0.278)]
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, A + F0, segs=14) for z, rx, top in S_]), gun(A - 0.33, A - 0.17), sharp=60)
    # A plate over the instep, a cap on the toes
    S_ = [(0.040, 0.0995, -0.184), (0.046, 0.1085, -0.171), (0.094, 0.1105, -0.180), (0.102, 0.1035, -0.194)]
    add(f'strap{t}', foot, loft([foot_cut(z, rx, A + top, A + F0 + 0.010, segs=14) for z, rx, top in S_]), gun(A - 0.31, A - 0.16), sharp=40, hull=0.6)
    S_ = [(0.122, 0.098, -0.206), (0.128, 0.1065, -0.191), (0.150, 0.1025, -0.200), (0.176, 0.0925, -0.213), (0.200, 0.0745, -0.232), (0.215, 0.048, -0.252), (0.221, 0.020, -0.272)]
    add(f'toe{t}', foot, loft([foot_cut(z, rx, A + top, A + F0 + 0.010, segs=14) for z, rx, top in S_]), gun(A - 0.31, A - 0.18), sharp=50, hull=0.6)
    glint(f'toeshine{t}', foot, [((-0.046, A - 0.2040, 0.150), (-0.2, 0.9, 0.35)), ((-0.018, A - 0.1990, 0.152), (-0.1, 0.9, 0.35)), ((0.014, A - 0.1990, 0.152), (0, 0.9, 0.35))], w=0.0085, c='#c6cad2')
    # (0.955: the two soles stand 4 mm apart, never through each other)
    sole = [(x * 0.955, z) for x, z in ((0.052, -0.122), (0.110, -0.096), (0.112, 0.030), (0.114, 0.130), (0.086, 0.230))]
    o = curve([(x, z, 's') for x, z in sole] + [(-x, z, 's') for x, z in sole[::-1]], 0.075)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n, c0 = len(o), len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), dark(A - 0.34, A - 0.30))


both(leg)

GROUP = {'rotor': 'head', 'propL': 'elbowL', 'propR': 'elbowR', 'prop': 'torso', 'fanL': 'torso', 'fanR': 'torso'}
SC = finish(P, BONES + SPUN, 'RotorMaster', lambda b: 'torso' if b in TORSO else GROUP.get(b, b))
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:14])
