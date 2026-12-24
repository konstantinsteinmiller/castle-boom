"""
The Arc Spider, sculpted (roadmap #3d-arc-spider) after the promotion picture: a
gunmetal drone with worn hazard bands, brass joints and scythes for feet, a
skull with a cluster of cyan eyes and four fangs, and behind it a great ball
of copper winding with the lightning showing between its bands (the tail end of it, a
lens in a steel ring, is its weak spot).

The drawn one's skeleton (src/game/models/figureBones.ts), and of its own a joint
in each shin and a fourth pair of legs in front: it never walks on those, it
fights with them. Metres at scale 1; the game draws it 1.25 times that.

Run like the Masters' scripts; builds the scene "ArcSpider". The legs' bones are
turned out to their sides: their pieces are authored in the leg's own plane
(x out, y up) and turned with them at the end.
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
from mathutils import noise  # noqa: E402
from sculpt_kit import *  # noqa: E402,F403
from master_parts import coat, merge, moved, foot_cut, tube, Skin  # noqa: E402
from android_parts import flat, sstep  # noqa: E402

FEMUR, SHIN, FOOT = (0.62, 0.52), (0.46, -0.17), (0.32, -1.20)
# Each pair: where its hips sit, how far it fans forward
LEGS = [((0.36, -0.02, 0.30), 0.75), ((0.36, -0.02, 0.02), 0.08), ((0.36, -0.02, -0.26), -0.65), ((0.23, -0.13, 0.43), 1.0)]
TURNED = [('root', None, (0, 0, 0), 0), ('body', 'root', (0, 0.85, 0), 0), ('head', 'body', (0, 0.02, 0.42), 0), ('abdomen', 'body', (0, 0.1, -0.42), 0)]
for sd, t in ((-1, 'L'), (1, 'R')):
    TURNED.append((f'fang{t}', 'head', (sd * 0.1, -0.1, 0.22), 0))
    for i, ((x, y, z), fan) in enumerate(LEGS):
        TURNED += [(f'hip{i}{t}', 'body', (sd * x, y, z), -sd * fan), (f'knee{i}{t}', f'hip{i}{t}', (sd * FEMUR[0], FEMUR[1], 0), 0),
                   (f'shin{i}{t}', f'knee{i}{t}', (sd * SHIN[0], SHIN[1], 0), 0), (f'foot{i}{t}', f'shin{i}{t}', (sd * FOOT[0], FOOT[1], 0), 0)]
# (the skeleton's order in the game)
ORDER = ['root', 'body', 'head', 'abdomen'] + [b[0] for b in TURNED[4:]]


def stand(turn=None, move=None):
    """Every bone's place, `turn`ed on from rest."""
    M = {}
    for name, parent, p, ry in TURNED:
        q = Vector(p) + Vector((move or {}).get(name, (0, 0, 0)))
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ Matrix.Translation(q) @ Matrix.Rotation(ry, 4, 'Y') @ trs(r=(turn or {}).get(name, (0, 0, 0)))
    return M


AT = stand()
BONES = [(n, p, tuple(AT[n].translation - (AT[p].translation if p else Vector()))) for n, p, _, _ in TURNED]
THICK = 0.017
FINE = 'eye|lens|skull'
# (`light`: the Volt rooms' purple would dull its yellow; what lights it is stronger by this much, linear red, green, blue)
EXTRA = {'height': [1.6875], 'scale': [1.25], 'light': [2.0, 1.75, 1.0]}
P = []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.003)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


# ── Paint ───────────────────────────────────────────────────────────────────

def worn(base, k=1.0, seed=0.0, size=7.0, dirt='#1c1f2b'):
    """Soot and scuffs over a paint."""
    D = rgb(dirt)

    def f(v, n, tag, ao, curv):
        q = noise.noise(Vector((v.x * size + seed, v.y * size, v.z * size - seed))) + 0.5 * noise.noise(Vector((v.x, v.y + seed, v.z)) * size * 2.7)
        return mix(base(v, n, tag, ao, curv), D, max(0, min(1, (q - 0.12) * 2.6)) * 0.34 * k)
    return f


def gun(y0, y1, k=1.0, seed=0.0):
    return worn(coat('#8d97ad', '#4b5469', '#252a3a', y0, y1, edge='#d3dcec', edge_k=0.75, crease='#0b0e1a'), k, seed)


def dark(y0, y1):
    return coat('#596175', '#343a4b', '#191d2a', y0, y1, edge='#8f99b0', edge_k=0.5, crease='#06080f')


def hazard(y0, y1, seed=0.0):
    return worn(coat('#ffd83a', '#f7ac00', '#b06a00', y0, y1, edge='#ffe98a', edge_k=0.6, crease='#2a1604'), 1.1, seed, 9.0, '#4a4350')


def blade(v, n, tag, ao, curv):
    return mix(ramp([(0, '#4d566b'), (0.45, '#9aa6bb'), (0.75, '#dfe7f3'), (1, '#ffffff')], tag or 0), rgb('#0b0e1a'), (1 - ao) * 0.6)


COLD = [(0, '#ffffff'), (0.40, '#c4f7ff'), (0.72, '#55dcff'), (1, '#1a96e0')]


def cold(c, r):
    c = Vector(c)
    return lambda v, n, tag, ao, curv: ramp(COLD, (v - c).length / r)


# ── Shapes ──────────────────────────────────────────────────────────────────

def beam(a, b, rows, ch=0.42, cap0=True, cap1=True):
    """An armoured strut from a to b (in the leg's plane): rows of (how far along,
    half its height, half its width, how far off its line)."""
    a, b = Vector((*a, 0)), Vector((*b, 0))
    d = (b - a).normalized()
    u = Vector((-d.y, d.x, 0)) if d.x >= 0 else Vector((d.y, -d.x, 0))
    R = []
    for s, h, w, off in rows:
        c = a.lerp(b, s) + u * off
        R.append([c + u * (h * y) + Vector((0, 0, w * z)) for y, z in ((1, 1 - ch), (1 - ch, 1), (ch - 1, 1), (-1, 1 - ch), (-1, ch - 1), (ch - 1, -1), (1 - ch, -1), (1, ch - 1))])
    return loft(R, cap0, cap1)


def pin(x, y, r, d, segs=12):
    """A joint's axle across the leg: a brass drum with a bolt in either face."""
    b = 0.46 * r
    V, F = lathe([(b, -d - 0.014), (b, -d), (r, -d), (r, d), (b, d), (b, d + 0.014)], segs, 0)
    T = [1.0] * segs + [0.0] * segs + [0.62] * segs * 2 + [0.0] * segs + [1.0] * segs + [1.0, 1.0]
    return moved((V, F, T), trs((x, y, 0), (math.pi / 2, 0, 0)))


BRASS = [(0, '#3b2208'), (0.55, '#c98a24'), (0.75, '#eab548'), (1, '#ffe39a')]


def brass(v, n, tag, ao, curv):
    c = ramp(BRASS, tag or 0)
    c = mix(c, rgb('#fff0b8'), max(0, n.y) * 0.30)
    c = mix(c, rgb('#6b3f0c'), max(0, -n.y) * 0.40)
    return mix(c, rgb('#1c0f04'), (1 - ao) * 0.75)


def scythe(a, b, w, thick, out, rows=6, back=0.0):
    """A blade from a to b that bows outward; its inner edge honed. Tag: how bright."""
    a, b = Vector((*a, 0)), Vector((*b, 0))
    d = (b - a).normalized()
    u = Vector((-d.y, d.x, 0))
    R, T = [], []
    for i in range(rows):
        s = i / rows
        c = a.lerp(b, s) + u * out * math.sin(math.pi * min(1, s * 1.02)) * (1 - 0.3 * s)
        k = (1 - s) ** 0.75
        R.append([c + u * w * k, c + u * w * k * 0.10 + Vector((0, 0, thick * k)), c - u * w * k, c + u * w * k * 0.10 - Vector((0, 0, thick * k))])
        T += [0.10, 0.52 + 0.1 * s, 0.95, 0.40 + 0.1 * s]
    V, F = loft(R, True, False)
    n = len(V)
    V.append(b)
    at = (rows - 1) * 4
    F += [(at + j, at + (j + 1) % 4, n) for j in range(4)]
    return V, F, T + [0.3, 0.9]


def spike(b, u, l, w, segs=4):
    q = Vector((0, 1, 0)).rotation_difference(Vector(u).normalized()).to_matrix().to_4x4()
    V, F = loft([ring(-l * 0.12, w, w, segs=segs), ring(l * 0.35, w * 0.72, w * 0.72, segs=segs), ring(l, 0.0008, 0.0008, segs=segs)], False)
    return moved((V, F, [0.0] * segs + [0.45] * segs + [1.0] * (len(V) - 2 * segs)), Matrix.Translation(Vector(b)) @ q)


def hook(pts, r, segs=6):
    """A fang: a cone along a bent line."""
    n = len(pts) - 1
    fine = [Vector(p) for p in pts]
    R = []
    for i, p in enumerate(fine):
        d = (fine[min(i + 1, n)] - fine[max(i - 1, 0)]).normalized()
        a = Vector((1, 0, 0))
        a = (a - d * a.dot(d)).normalized()
        b = d.cross(a)
        w = max(0.0008, r * (1 - i / n) ** 0.7)
        R.append([p + (a * math.cos(TAU * j / segs) + b * math.sin(TAU * j / segs)) * w for j in range(segs)])
    V, F = loft(R)
    return V, F, [i / n for i in range(n + 1) for _ in range(segs)] + [0.0, 1.0]


def fang_paint(v, n, tag, ao, curv):
    c = ramp([(0, '#4a5266'), (0.25, '#8a95ab'), (0.6, '#d7deea'), (1, '#ffffff')], tag or 0)
    c = mix(c, rgb('#ffffff'), max(0, 0.5 * n.z - 0.5 * n.x + 0.3 * n.y) * 0.4)
    return mix(c, rgb('#10131f'), (1 - ao) * 0.6)


def lens(r, h, segs=10):
    return lathe([(r, -0.01), (r * 0.97, h * 0.35), (r * 0.62, h * 0.85)], segs, 0)


def facing(p, n):
    return Matrix.Translation(Vector(p)) @ Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()


# ── The thorax ──────────────────────────────────────────────────────────────
TX = [(-0.455, 0.120, 0.085, -0.100), (-0.420, 0.190, 0.130, -0.140), (-0.300, 0.290, 0.200, -0.190), (-0.080, 0.335, 0.235, -0.215), (0.150, 0.325, 0.215, -0.215), (0.330, 0.250, 0.150, -0.200), (0.440, 0.165, 0.095, -0.165), (0.470, 0.120, 0.060, -0.130)]
TH = add('thorax', 'body', loft([foot_cut(z, rx, a, b, segs=20, n=2.7) for z, rx, a, b in TX]), gun(-0.22, 0.24, 1.0, 1), sharp=44, hull=0.7)
ts = Skin(TH)
top = lambda x, y: ts.cast((x, 2, -y), (0, -1, 0))[0].y  # noqa: E731
low = lambda x, y: -ts.cast((x, -2, y), (0, 1, 0))[0].y  # noqa: E731
UPW, DNW = trs(r=(-math.pi / 2, 0, 0)), trs(r=(math.pi / 2, 0, 0))
for sd, t in ((-1, 'L'), (1, 'R')):
    # A worn yellow plate over either shoulder, open to the spine
    o = [(0.060, -0.300), (0.175, -0.290), (0.262, -0.120), (0.262, 0.090), (0.185, 0.270), (0.085, 0.290), (0.120, 0.060), (0.120, -0.120)]
    V, F = plate(curve([(sd * x, y) for x, y in o], 0.08), top, h=0.026, depth=0.03, bevel=0.012, grid=0.09)
    add(f'cowl{t}', 'body', moved((V, F), UPW), hazard(0.10, 0.27, 3 + sd), sharp=36, hull=0.8)
    # A brass socket for each hip
    for i, ((x, y, z), fan) in enumerate(LEGS):
        c, d = Vector((sd * x, y, z)), Vector((sd * math.cos(fan), 0.35, math.sin(fan)))
        r = 0.112 if i < 3 else 0.094
        add(f'cup{i}{t}', 'body', lathe([(r * 0.80, -0.16), (r * 1.06, -0.030), (r * 1.10, 0.022), (r * 0.92, 0.034), (r * 0.80, 0.0)], 12, 0, cap=False), dark(y - 0.12, y + 0.12), sharp=40, hull=0.7).xf(facing(c, d))
    # Vents behind them
    for k in range(3):
        p, n = ts.cast((sd * 2, 0.095 - 0.040 * k, -0.375 + 0.012 * k), (-sd, 0, 0))
        q = Vector((0, 0, 1)).rotation_difference(n).to_matrix().to_4x4()
        add(f'vent{k}{t}', 'body', rbox(0.085, 0.016, 0.020, 0.004, 1), flat('#0b0e1a'), outline=False).xf(Matrix.Translation(p) @ q)
# Its spine: three lames down the middle, a bolt in each
for k, (z0, z1, w) in enumerate(((0.260, 0.110, 0.050), (0.085, -0.075, 0.066), (-0.100, -0.270, 0.056))):
    V, F = plate(curve([(-w, -z0), (w, -z0), (w * 1.12, -(z0 + z1) / 2), (w, -z1), (-w, -z1), (-w * 1.12, -(z0 + z1) / 2)], 0.09), top, h=0.034, depth=0.03, bevel=0.012, grid=0)
    add(f'lame{k}', 'body', moved((V, F), UPW), gun(0.12, 0.28, 0.6, 7 + k), sharp=36, hull=0.8)
    zc = (z0 + z1) / 2
    add(f'lamebolt{k}', 'body', lathe([(0.026, -0.01), (0.024, 0.010), (0.012, 0.016)], 8, 0), flat('#e3ad42'), outline=False).xf(Matrix.Translation((0, top(0, -zc) + 0.034, zc)))
# Under it (seen as it rears): a keel in two hazard chevrons
for k, (z, w) in enumerate(((0.300, 0.150), (0.120, 0.190), (-0.060, 0.170))):
    o = [(0, z + 0.075), (w, z - 0.010), (w, z - 0.075), (0, z + 0.010), (-w, z - 0.075), (-w, z - 0.010)]
    V, F = plate(curve(o, 0.09), low, h=0.020, depth=0.03, bevel=0.009, grid=0)
    add(f'keel{k}', 'body', moved((V, F), DNW), hazard(-0.25, -0.15, 11 + k), sharp=36, hull=0.8)
# The neck: ribbed rubber
prof = []
for k in range(4):
    y = k * 0.050
    prof += [(0.128 - 0.004 * k, y), (0.128 - 0.004 * k, y + 0.026), (0.104 - 0.004 * k, y + 0.036)]
add('neck', 'body', lathe(prof, 14, 0), dark(-0.14, 0.14), sharp=36, hull=0.6).xf(trs((0, -0.010, 0.430), (math.pi / 2 - 0.32, 0, 0)))
# …and the waist the coil hangs on
add('waist', 'body', lathe([(0.110, 0.0), (0.120, 0.040), (0.096, 0.055), (0.096, 0.080)], 14, 0), dark(-0.12, 0.12), sharp=36, hull=0.6).xf(trs((0, 0.030, -0.430), (-math.pi / 2, 0, 0)))

# ── The skull ───────────────────────────────────────────────────────────────
SK = [(-0.060, 0.120, 0.150, -0.020), (0.000, 0.215, 0.255, -0.080), (0.110, 0.285, 0.315, -0.110), (0.230, 0.292, 0.300, -0.115), (0.335, 0.240, 0.225, -0.095), (0.400, 0.160, 0.140, -0.060), (0.425, 0.085, 0.080, -0.020)]
SU = add('skull', 'head', loft([foot_cut(z, rx, a, b, segs=20, n=2.25) for z, rx, a, b in SK]), gun(-0.12, 0.32, 0.8, 20), sharp=50, hull=0.7)
ss = Skin(SU)


def face(x, y):
    """The skull seen from in front; past its rim a plate bends on round it."""
    p, mid = Vector((x, y)), Vector((0, 0.10))
    for k in range(40):
        q = p.lerp(mid, k * 0.02)
        h = ss.tree.ray_cast(Vector((q.x, q.y, 2)), Vector((0, 0, -1)))[0]
        if h and h.z > 0.10:
            return h.z - (p - q).length * 1.6
    raise ValueError((x, y))


EYES = [(0.052, 0.100, 0.046, 1), (0.150, 0.108, 0.043, 1), (0.036, 0.184, 0.024, 0), (0.105, 0.196, 0.027, 0), (0.224, 0.128, 0.025, 0)]
for sd, t in ((-1, 'L'), (1, 'R')):
    for k, (x, y, r, big) in enumerate(EYES):
        p, n = ss.front(sd * x, y)
        n = (n + Vector((0, 0, 0.6))).normalized()
        m = facing(p, n)
        add(f'socket{k}{t}', 'head', lathe([(r * 1.42, -0.03), (r * 1.36, 0.008), (r * 1.08, 0.014), (r * 0.98, -0.004)], 10 if big else 8, 0, cap=False), flat('#0d1120'), outline=False).xf(m)
        add(f'eye{k}{t}', 'head', lens(r, r * 0.62, 10 if big else 8), cold(m @ Vector((-r * 0.25, r * 0.7, -r * 0.35)), r * 1.35), glow=True, outline=False).xf(m)
    # A brow plate over them, drawn down to the middle: it scowls
    o = [(0.010, 0.232), (0.120, 0.250), (0.232, 0.196), (0.262, 0.150), (0.268, 0.196), (0.215, 0.262), (0.110, 0.292), (0.010, 0.262)]
    V, F = plate(curve([(sd * x, y) for x, y in o], 0.07), face, h=0.036, depth=0.05, bevel=0.010, grid=0.045)
    add(f'brow{t}', 'head', (V, F), gun(0.14, 0.30, 0.4, 24 + sd), sharp=36, hull=0.8)
    # A cheek guard, hazard yellow
    o = [(0.205, 0.075), (0.268, 0.080), (0.262, -0.010), (0.190, -0.060), (0.170, -0.010)]
    V, F = plate(curve([(sd * x, y) for x, y in o], 0.07), face, h=0.030, depth=0.04, bevel=0.009, grid=0.045)
    add(f'cheek{t}', 'head', (V, F), hazard(-0.07, 0.09, 31 + sd), sharp=36, hull=0.8)
# Its crest: spikes over the crown and down either side
sp = []
for a, z, l in ((0.0, 0.150, 0.150), (0.42, 0.130, 0.135), (-0.42, 0.130, 0.135), (0.85, 0.110, 0.120), (-0.85, 0.110, 0.120), (1.25, 0.095, 0.100), (-1.25, 0.095, 0.100), (0.22, 0.030, 0.130), (-0.22, 0.030, 0.130), (0.70, 0.020, 0.115), (-0.70, 0.020, 0.115)):
    d = Vector((math.sin(a), math.cos(a), 0))
    p, n = ss.cast(Vector((0, 0.09, z)) + d, -d)
    sp.append(spike(p, (d.x, d.y, -0.75), l, 0.036))
add('crest', 'head', merge(sp), gun(0.10, 0.42, 0.3, 27), sharp=20, hull=0.8)
for sd, t in ((-1, 'L'), (1, 'R')):
    fg = f'fang{t}'
    # Two fangs a side: a great one inside, a lesser one out
    add(f'gum{t}', fg, merge([moved(lathe([(0.052, -0.03), (0.060, 0.016), (0.046, 0.034)], 9, 0), facing((-sd * 0.030, -0.005, 0.090), (0, -1, 0.35))), moved(lathe([(0.044, -0.03), (0.050, 0.014), (0.038, 0.030)], 8, 0), facing((sd * 0.082, 0.010, 0.050), (sd * 0.2, -1, 0.35)))]), dark(-0.04, 0.05), sharp=36, hull=0.7)
    x = -sd * 0.030
    add(f'fangA{t}', fg, hook([(x, 0.000, 0.095), (x + sd * 0.012, -0.090, 0.142), (x + sd * 0.012, -0.185, 0.148), (x + sd * 0.002, -0.265, 0.115), (x - sd * 0.010, -0.325, 0.060)], 0.050), fang_paint, sharp=60, hull=0.8)
    x = sd * 0.082
    add(f'fangB{t}', fg, hook([(x, 0.010, 0.055), (x + sd * 0.028, -0.070, 0.092), (x + sd * 0.034, -0.145, 0.095), (x + sd * 0.020, -0.210, 0.066), (x - sd * 0.002, -0.255, 0.022)], 0.040), fang_paint, sharp=60, hull=0.8)

# ── The coil ────────────────────────────────────────────────────────────────
CO, CR = Vector((0, 0.045, -0.470)), (0.445, 0.425, 0.440)
BACK = trs(tuple(CO), (-math.pi / 2, 0, 0), (1, 1, CR[1] / CR[0]))      # its axis: +y of a lathe runs to the tail


def at(s, off=0.0):
    """The ball's outline: how thick it is `s` (-1..1) of the way to its tail."""
    return (CR[0] * math.sqrt(max(0.0, 1 - s * s)) + off, s * CR[2])


add('core', 'abdomen', lathe([at(s, 0.012) for s in (-0.90, -0.70, -0.42, -0.14, 0.14, 0.42, 0.62)], 24, 0), lambda v, n, tag, ao, curv: mix(rgb('#35c8ff'), rgb('#d8fbff'), 0.45 + 0.7 * noise.noise(v * 9)), glow=True, outline=False).xf(BACK)
# Four bands of winding, the light between them
for k, (s0, s1, turns) in enumerate(((-0.86, -0.58, 4), (-0.44, -0.12, 4), (0.02, 0.34, 4), (0.48, 0.80, 4))):
    prof, T = [(at(s0, -0.05)[0], s0 * CR[2])], [0.0]
    for j in range(turns):
        a, b = s0 + (s1 - s0) * j / turns, s0 + (s1 - s0) * (j + 1) / turns
        prof += [at(a + (b - a) * 0.22, 0.034), at(a + (b - a) * 0.78, 0.034)]
        T += [1.0, 0.8]
        if j < turns - 1:
            prof.append(at(b, 0.010))
            T.append(0.0)
    prof.append((at(s1, -0.05)[0], s1 * CR[2]))
    T.append(0.0)
    V, F = lathe(prof, 24, 0, cap=False)
    T = [t for t in T for _ in range(24)]

    def copper(v, n, tag, ao, curv, k=k):
        c = ramp([(0, '#4a1d0e'), (0.8, '#b8602c'), (1, '#e08e4c')], tag)
        c = mix(c, rgb('#ffd2a0'), max(0, n.y * 0.8 - n.x * 0.3) * 0.40 * tag)
        c = mix(c, rgb('#4a2030'), max(0, -n.y) * 0.45)
        q = noise.noise(Vector((v.x * 5 + k, v.y * 5, v.z * 5)))
        return mix(c, rgb('#2a1420'), max(0, min(1, (q - 0.15) * 3)) * 0.35)
    p = add(f'wind{k}', 'abdomen', (V, F, T), copper, sharp=50, hull=0.30).xf(BACK)
    p.hub = CO.copy()
# Its hub in front, and the lens at the tail: the weak spot
add('hub', 'abdomen', lathe([(0.110, -0.500), (0.165, -0.470), (0.262, -0.395), (0.262, -0.365), (0.200, -0.340)], 16, 0), gun(-0.2, 0.3, 0.8, 40), sharp=36, hull=0.7).xf(BACK)
add('tailring', 'abdomen', lathe([(0.262, 0.330), (0.276, 0.365), (0.246, 0.418), (0.196, 0.440), (0.176, 0.410)], 16, 0, cap=False), gun(-0.25, 0.35, 0.6, 41), sharp=36, hull=0.8).xf(BACK).hub = CO + Vector((0, 0, 0.2))
add('lens', 'abdomen', lathe([(0.196, 0.380), (0.180, 0.440), (0.130, 0.496), (0.062, 0.524)], 16, 0), cold(CO + Vector((0, 0, -0.54)), 0.215), glow=True, outline=False).xf(BACK)
for k in range(3):
    a = math.pi / 2 + k * TAU / 3
    add(f'claw{k}', 'abdomen', tube([BACK @ Vector((math.cos(a) * r, y, math.sin(a) * r)) for r, y in ((0.235, 0.410), (0.205, 0.480), (0.140, 0.530), (0.070, 0.552))], 0.020, 5), dark(-0.2, 0.3), hull=0.8)


# ── The legs ────────────────────────────────────────────────────────────────

def leg(i, sd, t):
    hp, kn, sh = f'hip{i}{t}', f'knee{i}{t}', f'shin{i}{t}'
    arm = i == 3
    seed = i * 5 + sd
    k = 0.92 if arm else 1.0
    out = Matrix.Diagonal((sd, 1, 1, 1))

    def put(name, bone, geo, paint, **o):
        return add(f'{name}{i}{t}', bone, moved(geo, out), paint, **o)
    put('ball', hp, ellipsoid(0.094 * k, 0.094 * k, 0.094 * k, 10, 7), lambda v, n, tag, ao, curv: brass(v, n, 0.68, ao, curv), hull=0.6)
    # Femur: a strut that swells in the middle, a hazard band round it
    put('femur', hp, beam((0, 0), FEMUR, [(0.05, 0.042, 0.040, 0), (0.17, 0.074, 0.056, 0.004), (0.50, 0.094, 0.064, 0.012), (0.80, 0.072, 0.058, 0.004), (0.96, 0.046, 0.046, 0)]), gun(0.0, 0.56, 1.0, seed), sharp=30, hull=0.7)
    put('band', hp, beam((0, 0), FEMUR, [(0.40, 0.084, 0.056, 0.010), (0.405, 0.108, 0.077, 0.011), (0.640, 0.101, 0.075, 0.010), (0.645, 0.076, 0.054, 0.009)], cap0=False, cap1=False), hazard(0.15, 0.42, seed), sharp=30, hull=0.8)
    # The knee: a brass axle, a spur of armour riding over it
    put('knee', kn, pin(0, 0, 0.102 * k, 0.074), brass, sharp=35, hull=0.7)
    put('spur', kn, spike((0.080, 0.045, 0), (0.42, 1, 0), 0.165, 0.046), gun(0.0, 0.22, 0.4, seed + 2), sharp=20, hull=0.8)
    # Down to the second joint
    put('shank', kn, beam((0, 0), SHIN, [(0.08, 0.050, 0.046, 0), (0.24, 0.080, 0.058, 0.012), (0.62, 0.075, 0.057, 0.010), (0.92, 0.048, 0.046, 0)]), gun(-0.22, 0.08, 1.0, seed + 4), sharp=30, hull=0.7)
    put('hose', kn, tube([(0.060, -0.070, 0), (0.130, -0.150, 0), (0.230, -0.200, 0), (0.330, -0.225, 0), (0.410, -0.210, 0)], 0.021, 5, 0.12), lambda v, n, tag, ao, curv: mix(rgb('#b45a28'), rgb('#4a1d0e'), max(0, -n.y) * 0.7), hull=0.8)
    put('ankle', sh, pin(0, 0, 0.085 * k, 0.066), brass, sharp=35, hull=0.7)
    # The scythe: its housing, a band, the blade
    d = Vector(FOOT)
    put('shin', sh, beam((0, 0), FOOT, [(0.03, 0.046, 0.042, 0), (0.09, 0.078, 0.054, 0.004), (0.26, 0.080, 0.054, 0.010), (0.38, 0.058, 0.044, 0.008)]), gun(-0.45, 0.0, 1.0, seed + 6), sharp=30, hull=0.7)
    put('cuff', sh, beam((0, 0), FOOT, [(0.165, 0.068, 0.048, 0.007), (0.168, 0.092, 0.066, 0.008), (0.268, 0.092, 0.065, 0.010), (0.271, 0.068, 0.048, 0.010)], cap0=False, cap1=False), hazard(-0.36, -0.16, seed + 8), sharp=30, hull=0.8)
    put('blade', sh, scythe(tuple(d * 0.30), (FOOT[0], FOOT[1] + 0.022), 0.082, 0.036, 0.070), blade, sharp=20, hull=1.0)


for sd, t in ((-1, 'L'), (1, 'R')):
    for i in range(4):
        leg(i, sd, t)
# Into the leg's own bearing
for q in P:
    if q.bone[:-2] in ('hip', 'knee', 'shin'):
        q.xf(AT[q.bone].to_3x3().to_4x4())

finish(P, BONES, 'ArcSpider', lambda b: b if b == 'abdomen' else 'head' if b == 'head' or b[:4] == 'fang' else 'body' if b == 'body' else b[-2:])

# Lightning on it, whatever it does: ten numbers a ball (bone, middle, radius, which way, how far, how many)
EXTRA['arcs'] = [3, 0, 0.045, -0.47, 0.45, 0, 0.5, -0.3, 0.16, 7]

# ── What is ever seen of it ─────────────────────────────────────────────────


def seen(body, y, legs, **more):
    r = {'body': (body, 0, 0), **more}
    for sd, t in ((-1, 'L'), (1, 'R')):
        for i, (yaw, a, b, c) in enumerate(legs):
            r.update({f'hip{i}{t}': (0, -sd * yaw, sd * a), f'knee{i}{t}': (0, 0, sd * b), f'shin{i}{t}': (0, 0, sd * c)})
    M = stand(r, {'body': (0, y, 0)})
    return {n: M[n] @ AT[n].inverted() for n in M}


SEEN = [
    seen(0, 0, [(0, 0, 0, 0)] * 3 + [(0.1, 0.45, 0.5, 0.35)]),
    seen(-0.7, 0.34, [(0, 0.6, 0.4, 0.5), (0, -0.1, 0.1, 0), (0, 0.1, -0.2, 0), (0.2, 1.1, 0.7, 0.6)], abdomen=(0.9, 0, 0), fangL=(0, 0, -0.5), fangR=(0, 0, 0.5)),
    seen(0, -0.3, [(0.2, 0.3, -0.2, 0)] * 3 + [(-0.3, 0.7, 0.3, 0.2)], abdomen=(-0.35, 0, 0), head=(-0.25, 0.1, 0), fangL=(0, 0, -0.9), fangR=(0, 0, 0.9))
]
UNDER, LOW = -60.0, 0.01
