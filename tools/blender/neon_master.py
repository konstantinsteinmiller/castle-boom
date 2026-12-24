"""
The Neon Master, sculpted after promotion/hero/neon-master.jpeg (roadmap
#3d-neon): a nightclub's fighter in glossy black armour, every seam of it a
neon tube, pink and violet. A double halo with spikes of light over his
helmet, two violet bars for brows over slanted pink eyes, an equaliser on his
chest, a pair of loudspeakers on his back, shoulder plates like blades, and a
long blade of light out of each gauntlet: pink on his left bone, violet on his
right, as the drawn one wears them.
Same skeleton as every Master, so every pose moves him.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/neon_master.py').read(), 'neon', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "NeonMaster" (and touches no other); `export_sculpt.py`
reads the scene, hand edits included (hand it this script's EXTRA).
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
EXTRA = {'light': [1.36, 1.34, 1.30]}
HEAD = 1.13


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

def lacquer(base):
    """Polished: the sky in what looks up and left; the street's neon in its
    flanks, pink from the one side, violet from the other."""
    W, A, B = rgb('#dcd8f6'), rgb('#ff3fd2'), rgb('#8a4cff')

    def f(v, n, tag, ao, curv):
        c = base(v, n, tag, ao, curv)
        s_ = 0.62 * n.y - 0.40 * n.x + 0.45 * n.z
        c = mix(c, W, 0.55 * max(0, min(1, (s_ - 0.74) * 5.0)))
        c = mix(c, A, 0.24 * max(0, -n.x - 0.55) * 2.2 * ao)
        return mix(c, B, 0.22 * max(0, n.x - 0.50) * 2.0 * ao)
    return f


def black(y0, y1, **k):
    return lacquer(coat('#62626e', '#29292f', '#0d0d12', y0, y1, edge='#dcd8ea', edge_k=0.66, crease='#040406', **k))


def steel(y0, y1, **k):
    return lacquer(coat('#9a9aa8', '#50505c', '#1e1e26', y0, y1, edge='#f0eef8', edge_k=0.6, crease='#060609', **k))


def dark(y0, y1, **k):
    return coat('#3a3a44', '#1e1e25', '#0a0a0e', y0, y1, edge='#7c7a8c', edge_k=0.5, crease='#040408', **k)


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


PINK = [(0, '#ff17b4'), (0.45, '#ff5fdc'), (0.8, '#ffb4f0'), (1, '#fff2fd')]
VIOLET = [(0, '#7326ff'), (0.45, '#a566ff'), (0.8, '#d6b8ff'), (1, '#f8f1ff')]


def lit(stops):
    """By tag: 0 a tube's edge, 1 its white-hot middle."""
    return lambda v, n, tag, ao, curv: ramp(stops, tag)


# ── Shapes ──────────────────────────────────────────────────────────────────

def ball(r, c=(0, 0, 0), a=8, b=5):
    V, F = ellipsoid(r, r, r, a, b)
    return [v + Vector(c) for v in V], F


def neon(name, bone, spots, stops, **k):
    return add(name, bone, tube_on(spots, **k), lit(stops), glow=True, outline=False)


def groove(name, bone, spots, w=0.0042):
    """A panel's seam: a dark line."""
    return add(name, bone, tube_on(spots, w=w, proud=0.0042), flat('#040407'), outline=False)


def glint(name, bone, spots, w=0.0070, c='#c8c5dc'):
    """The street in the lacquer: a hard, pale stroke, as it is painted."""
    V, F, T = tube_on(spots, w=w, proud=0.0042)
    n = len(spots)
    # (drawn out to a point at both ends)
    for i in range(n):
        k = math.sin(math.pi * (i + 0.35) / (n - 0.3)) ** 0.6
        for j in range(5):
            V[i * 5 + j] = Vector(spots[i][0]).lerp(V[i * 5 + j], k) if j not in (0, 4) else Vector(spots[i][0]) + (V[i * 5 + j] - Vector(spots[i][0])) * k
    return add(name, bone, (V, F), flat(c), outline=False)


def slab(rows, segs=12, n=4.6):
    """Armour lofted along x: rows of (x, y low, y high, half depth, z middle)."""
    R = []
    for x, y0, y1, hz, cz in rows:
        out = []
        for j in range(segs):
            z, y = sup(TAU * (j + 0.5) / segs, hz, (y1 - y0) / 2, n)
            out.append((x, (y0 + y1) / 2 + y, cz + z))
        R.append(out)
    return loft(R)


def mirrored(o):
    return list(o) + [(-q[0], *q[1:]) for q in o[-2:0:-1]]


def disc_light(name, bone, m, r, stops):
    """A round lamp: a steel cup, a ring of light, a dark cap."""
    add(f'{name}cup', bone, lathe([(0.0, -0.014), (r, -0.014), (r * 1.06, 0.006), (r * 0.92, 0.016), (r * 0.80, 0.016), (0.0, 0.010)], 14, 0), steel(-9, 9), hull=0.6).xf(m)
    V, F, T = hoop(r * 0.60, r * 0.155, 14, 5)
    add(f'{name}ring', bone, ([v + Vector((0, 0.015, 0)) for v in V], F, [0.25 + 0.75 * t for t in T]), lit(stops), glow=True, outline=False).xf(m)
    add(f'{name}cap', bone, lathe([(r * 0.40, 0.008), (r * 0.38, 0.020), (0.0, 0.024)], 10, 0, cap=False), dark(-9, 9), outline=False).xf(m)


# ── Head ────────────────────────────────────────────────────────────────────

half = [(0.0, 0.040), (0.070, 0.050), (0.132, 0.042), (0.152, -0.020), (0.136, -0.090), (0.082, -0.158), (0.0, -0.176)]
HG = helmet_geo(half, seg=0.040, steps=8)
SHELL = black(-0.04, 0.42)
HELM = add('helmet', 'head', HG, lambda v, n, tag, ao, curv: rgb('#08080f') if tag > 0.5 else SHELL(v, n, tag, ao, curv), sharp=50)
V, F = ellipsoid(0.188, 0.190, 0.190, 16, 9)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.0)) for v in V], F), coat('#1c1a2c', '#0c0b16', '#050509', 0.0, 0.36, edge='#2e2a48', edge_k=0.5), outline=False)
face = onto(FACE)

# The mask over mouth and chin: a keel down its middle, planes falling away
mask = lambda x, y: helm_front(x, y) + 0.012 - 0.20 * abs(x) - 0.25 * max(0, y - 0.085)  # noqa: E731
o = [(0.0, 0.132), (0.024, 0.110), (0.076, 0.098), (0.138, 0.128), (0.137, 0.090), (0.084, 0.026), (0.040, 0.013), (0.0, 0.009)]
MASK = add('mask', 'head', plate(curve(mirrored(o), 0.034), mask, h=0.012, depth=0.05, bevel=0.007, grid=0.032), black(-0.02, 0.13), sharp=24, hull=0.6)
# Two breathing slits, and the seam down the chin
S = []
for y, w in ((0.056, 0.030), (0.036, 0.024)):
    for s in (-1, 1):
        S.append(plate(curve([(s * 0.008, y - 0.002), (s * (0.008 + w), y + 0.008), (s * (0.008 + w), y + 0.016), (s * 0.008, y + 0.006)], 0.05), mask, h=0.0140, depth=0.0, bevel=0.0012, grid=0))
add('slits', 'head', merge(S), flat('#05050a'), outline=False)

# A raised band from the brow over the skull
R = []
for i in range(9):
    a = 0.52 + (2.85 - 0.52) * i / 8
    w = 0.030 + 0.014 * math.sin(math.pi * i / 8)
    row = []
    for x, g in ((-w, -0.012), (-w, 0.004), (-w * 0.72, 0.012), (w * 0.72, 0.012), (w, 0.004), (w, -0.012)):
        q = helm_at(Vector((0, math.sin(a), math.cos(a))), g)
        row.append(HC + Vector((x, q.y, q.z)))
    R.append(row)
add('band', 'head', loft(R), steel(0.22, 0.46), sharp=40, hull=0.6)


def head_parts(sd, t):
    # Eyes: slanted, hot pink, white where they burn
    e = [(0.018, 0.146), (0.048, 0.116, 's'), (0.096, 0.122, 's'), (0.134, 0.196), (0.088, 0.194, 's'), (0.044, 0.172, 's')]
    add(f'eye{t}', 'head', plate(curve([(sd * q[0], *q[1:]) for q in e], 0.018), face, h=0.012, depth=0.012, bevel=0.005, grid=0.022),
        lambda v, n, tag, ao, curv: ramp([(0, '#ffffff'), (0.35, '#ffd9f8'), (0.7, '#ff62dc'), (1, '#ff17b4')], math.hypot(v.x - sd * 0.082, (v.y - 0.158) * 1.25) / 0.062), glow=True, outline=False)
    # Brows: a bar of violet light each, in a black frame, rising outwards
    b = [(0.014, 0.238), (0.122, 0.254), (0.134, 0.292), (0.014, 0.272)]
    add(f'browframe{t}', 'head', plate(curve([(sd * x, y) for x, y in ((0.004, 0.228), (0.132, 0.244), (0.148, 0.302), (0.004, 0.282))], 0.034), helm_front, h=0.014, depth=0.02, bevel=0.004, grid=0), steel(0.20, 0.32), hull=0.6)
    add(f'brow{t}', 'head', plate(curve([(sd * x, y) for x, y in b], 0.034), helm_front, h=0.022, depth=0.0, bevel=0.006, grid=0.0),
        lambda v, n, tag, ao, curv: rgb('#d5c4ff') if n.z > 0.80 else rgb('#7a35ff'), glow=True, outline=False)
    # A line of light down the cheek
    M = Skin(MASK)
    neon(f'cheek{t}', 'head', path(lambda x, y: M.front(sd * x, y), [(0.116, 0.104), (0.104, 0.080), (0.074, 0.050)], 0.03), PINK, w=0.0072)
    # Headphones: a cup, a ring of light, an aerial
    m = trs((sd * 0.204, 0.176, -0.020), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.0, -0.03), (0.080, -0.03), (0.092, 0.000), (0.088, 0.026), (0.070, 0.036), (0.0, 0.034)], 16, 0), black(0.08, 0.27), hull=0.7).xf(m)
    V, F, T = hoop(0.056, 0.0125, 18, 5)
    add(f'earring{t}', 'head', ([v + Vector((0, 0.036, 0)) for v in V], F, [0.2 + 0.8 * x for x in T]), lit(PINK if sd < 0 else VIOLET), glow=True, outline=False).xf(m)
    add(f'earcap{t}', 'head', lathe([(0.040, 0.030), (0.036, 0.046), (0.020, 0.052), (0.0, 0.053)], 10, 0, cap=False), steel(0.12, 0.23), hull=0.5).xf(m)
    a = [((sd * 0.236, 0.232, -0.050), 0.016), ((sd * 0.252, 0.290, -0.072), 0.018), ((sd * 0.272, 0.372, -0.110), 0.002)]
    R = [[(p[0] - 0.007, p[1], p[2]), (p[0], p[1], p[2] + w), (p[0] + 0.007, p[1], p[2]), (p[0], p[1], p[2] - w)] for p, w in a]
    V, F = loft(R)
    add(f'aerial{t}', 'head', (V, F, [0.1, 0.7, 0.1, 0.7, 0.2, 1, 0.2, 1, 1, 1, 1, 1, 0.3, 1]), lit(PINK if sd < 0 else VIOLET), glow=True, outline=False)


def skull_lines(sd, t):
    q = lambda c, seg=0.16: path(lambda a, e: on_helm(sd * a, e), c, seg)  # noqa: E731
    groove(f'seam1{t}', 'head', q([(0.30, 0.72), (0.86, 0.62), (1.30, 0.80), (1.70, 0.62), (2.40, 0.42), (2.75, 0.42)]))
    groove(f'seam2{t}', 'head', q([(2.35, -0.52), (2.30, 0.10), (2.40, 0.42)]))
    neon(f'nape{t}', 'head', q([(2.10, -0.46), (2.12, -0.12), (2.44, 0.10), (2.92, 0.10)]), PINK if sd < 0 else VIOLET, w=0.0085)


both(skull_lines)
glint('shine1', 'head', path(on_helm, [(-0.92, 0.50), (-0.80, 0.86), (-0.52, 1.06)], 0.14), w=0.0120)
glint('shine2', 'head', path(on_helm, [(-1.10, 0.36), (-1.10, 0.60)], 0.12), w=0.0070)
glint('shine3', 'head', path(on_helm, [(0.62, 0.92), (0.86, 0.80)], 0.12), w=0.0070, c='#8f8ba8')
both(head_parts)

# The halo: two rings of light, spikes round the outer one
H = trs((0, 0.478, -0.016), (-0.26, 0, 0))
add('halo', 'head', hoop(0.206, 0.0165, 30, 6), lit(PINK), glow=True, outline=False).xf(H)
add('halo2', 'head', hoop(0.168, 0.0085, 24, 4), lit(VIOLET), glow=True, outline=False).xf(H)
S = []
for i, l in enumerate((0.120, 0.062, 0.150, 0.070, 0.118, 0.066, 0.140, 0.066, 0.118, 0.070, 0.150, 0.062)):
    a = TAU * i / 12 + 0.26
    out = Vector((math.sin(a), 0, math.cos(a)))
    d = (out * 0.82 + Vector((0, 0.62 if i % 2 == 0 else 0.25, 0))).normalized()
    s = Vector((math.cos(a), 0, -math.sin(a)))
    u = d.cross(s)
    c = out * 0.212
    R = [[c + d * l * h + s * math.cos(TAU * j / 4) * w + u * math.sin(TAU * j / 4) * w for j in range(4)] for h, w in ((0, 0.0105), (0.22, 0.0125), (1.0, 0.001))]
    V, F = loft(R)
    S.append((V, F, [0.15] * 4 + [0.45] * 4 + [1.0] * 4 + [0, 1]))
add('spikes', 'head', merge(S), lit(PINK), glow=True, outline=False).xf(H)

for q in P:
    q.xf(trs(s=(HEAD, HEAD, HEAD)))

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.180), (0.076, 0.212), (0.066, 0.222), (0.076, 0.232), (0.070, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.098, 0.084, 0.0), (-0.098, 0.124, 0.106, 0.0), (-0.070, 0.148, 0.124, 0.004), (-0.030, 0.178, 0.142, 0.008), (0.020, 0.204, 0.156, 0.012),
     (0.070, 0.218, 0.162, 0.012), (0.115, 0.214, 0.156, 0.008), (0.152, 0.188, 0.140, 0.002), (0.178, 0.150, 0.116, 0.0), (0.192, 0.106, 0.090, 0.0)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.5, 20) for y, rx, rz, cz in T]), dark(-0.14, 0.19), sharp=60)
FINE = Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(T)]), None)
front = onto(FINE, fallback=0.05)
FINE_BACK = Skin(FINE).back
add('collar', 'chest', lathe([(0.084, 0.150), (0.146, 0.154), (0.152, 0.172), (0.128, 0.198), (0.112, 0.226), (0.098, 0.228), (0.084, 0.212)], 16, 0, sz=0.90, cap=False), steel(0.14, 0.24), sharp=40, hull=0.7)
add('collarlight', 'chest', rbox(0.050, 0.014, 0.016, 0.005, 1), lit([(0, '#ff8fe6'), (1, '#ff8fe6')]), glow=True, outline=False).xf(trs((0, 0.184, 0.128), (-0.65, 0, 0)))

# The shield in the middle of his chest, folded along its keel
shield = lambda x, y: front(0, y) + 0.016 - 0.10 * abs(x)  # noqa: E731
o = [(0.0, 0.146), (0.052, 0.146), (0.082, 0.112), (0.082, 0.016), (0.050, -0.040), (0.0, -0.058)]
SHIELD = add('shield', 'chest', plate(curve(mirrored(o), 0.05), shield, h=0.012, depth=0.05, bevel=0.007, grid=0.040), black(-0.06, 0.16), sharp=24, hull=0.6)
# The equaliser: bars of light, pink into violet
BARS = (0.016, 0.034, 0.024, 0.062, 0.044, 0.080, 0.050, 0.068, 0.030, 0.040, 0.016)
G = []
for i, h in enumerate(BARS):
    x = (i - 5) * 0.0128
    V, F = box(0.0078, h, 0.008)
    G.append(([v + Vector((x, 0.056, shield(x, 0.056) + 0.0135)) for v in V], F))
add('equaliser', 'chest', merge(G), lambda v, n, tag, ao, curv: mix(ramp([(0, '#ff3fd2'), (0.5, '#d86cff'), (1, '#8f4dff')], (v.x + 0.066) / 0.132), rgb('#ffffff'), 0.38 if n.z > 0.3 else 0.1), glow=True, outline=False)


def pec(sd, t):
    f = lambda o: [(sd * x, y) for x, y in o]  # noqa: E731
    B = Skin(add(f'pec{t}', 'chest', plate(curve(f([(0.074, 0.152), (0.124, 0.150), (0.182, 0.112), (0.196, 0.044), (0.168, -0.008), (0.112, -0.030), (0.082, -0.012), (0.102, 0.020), (0.102, 0.112)]), 0.036), front, h=0.024, depth=0.02, bevel=0.008, grid=0.040), black(-0.05, 0.17), sharp=30, hull=0.7))
    # Two lames under it, down to the waist
    L = Skin(add(f'lamea{t}', 'chest', plate(curve(f([(0.066, -0.032), (0.104, -0.042), (0.160, -0.022), (0.142, -0.066), (0.096, -0.078), (0.062, -0.072)]), 0.04), front, h=0.018, depth=0.02, bevel=0.006, grid=0.04), steel(-0.12, 0.0), sharp=30, hull=0.6))
    add(f'lameb{t}', 'chest', plate(curve(f([(0.012, -0.070), (0.060, -0.084), (0.128, -0.078), (0.112, -0.102), (0.060, -0.108), (0.012, -0.106)]), 0.05), front, h=0.012, depth=0.02, bevel=0.005, grid=0), black(-0.14, -0.05), hull=0.6)
    # Neon: down between shield and breast, out over the breast, along the lame
    C = Skin(FINE)
    col = PINK if sd < 0 else VIOLET
    neon(f'seam{t}', 'chest', path(lambda x, y: (lambda q: (q[0] + Vector((0, 0, 0.012)), q[1]))(C.front(sd * x, y)), [(0.062, 0.154), (0.092, 0.116), (0.092, 0.014), (0.056, -0.044), (0.056, -0.066)], 0.05), PINK, w=0.0090, proud=0.010)
    glint(f'pecshine{t}', 'chest', path(lambda x, y: B.front(sd * x, y), [(0.110, 0.140), (0.150, 0.126), (0.180, 0.092)], 0.03), w=0.0060, c='#c8c5dc' if sd < 0 else '#9f9bbc')
    neon(f'breast{t}', 'chest', path(lambda x, y: B.front(sd * x, y), [(0.172, 0.096), (0.150, 0.066), (0.150, 0.022), (0.120, -0.006)], 0.045), col, w=0.0075)
    neon(f'flank{t}', 'chest', path(lambda x, y: L.front(sd * x, y), [(0.138, -0.040), (0.098, -0.058), (0.074, -0.056)], 0.04), col, w=0.0062)


both(pec)

# Shoulders: a plate like a blade, its corner drawn up and out
PAD = [(-0.108, 0.030, 0.070, 0.050, 0.0), (-0.078, 0.000, 0.100, 0.096, 0.0), (-0.016, -0.026, 0.120, 0.122, 0.0), (0.050, -0.056, 0.132, 0.128, -0.002), (0.098, -0.082, 0.160, 0.116, -0.006), (0.128, -0.074, 0.206, 0.086, -0.014), (0.146, -0.010, 0.252, 0.040, -0.026), (0.152, 0.110, 0.272, 0.012, -0.034)]


def pauldron(sd, t):
    at = trs((sd * 0.284, 0.086, -0.004), (0, 0, -sd * 0.10))
    m = at @ trs(s=(sd, 1, 1))
    add(f'padlow{t}', 'chest', lathe([(0.0, 0.040), (0.066, 0.034), (0.100, 0.000), (0.112, -0.060), (0.108, -0.096), (0.092, -0.100), (0.0, -0.070)], 16, 0, sz=1.04), steel(-0.04, 0.12), hull=0.7).xf(at)
    B = Skin(add(f'pad{t}', 'chest', slab(PAD, 14), black(0.02, 0.34), sharp=34, hull=0.8).xf(m))
    # Neon along its lower edge and up the blade, front and back
    c = [(-0.070, 0.022), (0.004, 0.004), (0.060, -0.030), (0.098, -0.034), (0.118, 0.010), (0.132, 0.130)]
    for k, (fn, name) in enumerate(((B.front, 'f'), (B.back, 'b'))):
        spots = []
        for x, y in c:
            q = at @ Vector((sd * x, y, 0))
            spots.append((q.x, q.y))
        neon(f'padline{t}{name}', 'chest', path(fn, spots, 0.045), PINK if sd < 0 or k == 0 else VIOLET, w=0.0090)
    # A second, short line over the shoulder
    spots = [(lambda q: (q.x, q.y))(at @ Vector((sd * x, y, 0))) for x, y in ((-0.040, 0.066), (0.030, 0.060), (0.078, 0.078))]
    neon(f'padtick{t}', 'chest', path(B.front, spots, 0.05), VIOLET, w=0.0065)

    # The lacquer's light along its top edge, a seam across it
    s_ = [(lambda q: (q.x, q.y))(at @ Vector((sd * x, y, 0))) for x, y in ((-0.030, 0.098), (0.040, 0.106), (0.092, 0.132), (0.124, 0.184))]
    glint(f'padshine{t}', 'chest', path(B.front, s_, 0.04), w=0.0065, c='#c8c5dc' if sd < 0 else '#9f9bbc')
    s_ = [(lambda q: (q.x, q.y))(at @ Vector((sd * x, y, 0))) for x, y in ((-0.050, 0.086), (0.050, 0.092), (0.100, 0.112), (0.134, 0.190))]
    groove(f'padseam{t}', 'chest', path(B.back, s_, 0.05))

both(pauldron)

# His back: a black case, two loudspeakers in it
back = trs((0, 0.036, -0.158), (0.06, 0, 0))
CASE = add('case', 'chest', rbox(0.262, 0.196, 0.084, 0.026, 1), black(-0.08, 0.15), hull=0.8).xf(back)


def speaker(sd, t):
    m = back @ trs((sd * 0.064, -0.004, -0.040), (-math.pi / 2, 0, 0))
    add(f'horn{t}', 'chest', lathe([(0.0, -0.004), (0.058, -0.004), (0.060, 0.012), (0.052, 0.017), (0.045, 0.012), (0.022, 0.003), (0.0, 0.003)], 16, 0), steel(-0.05, 0.12), hull=0.5).xf(m)
    V, F, T_ = hoop(0.047, 0.0060, 18, 4)
    add(f'hornring{t}', 'chest', ([v + Vector((0, 0.0165, 0)) for v in V], F, [0.2 + 0.8 * x for x in T_]), lit(PINK if sd < 0 else VIOLET), glow=True, outline=False).xf(m)
    add(f'hornlight{t}', 'chest', lathe([(0.021, 0.002), (0.017, 0.013), (0.0, 0.018)], 10, 0, cap=False), lambda v, n, tag, ao, curv: ramp(PINK if sd < 0 else VIOLET, 0.35 + 0.6 * max(0, -n.z) ** 3), glow=True, outline=False).xf(m)
    # A pair of vents standing up off the case like wings
    a = back @ trs((sd * 0.092, 0.090, -0.012), (-0.35, 0, -sd * 0.80))
    add(f'wing{t}', 'chest', loft([ring(y, rx, rz, cz, 3, 8) for y, rx, rz, cz in ((-0.02, 0.034, 0.022, 0), (0.030, 0.032, 0.019, 0), (0.080, 0.022, 0.012, -0.006), (0.112, 0.004, 0.004, -0.014))]), steel(0.06, 0.26), sharp=34, hull=0.7).xf(a)
    W = [(a @ Vector((0, y, -z)), (a.to_3x3() @ Vector((0, 0.1, -1))).normalized()) for y, z in ((0.000, 0.0205), (0.034, 0.0185), (0.074, 0.0190))]
    neon(f'wingline{t}', 'chest', W, PINK if sd < 0 else VIOLET, w=0.0070)


both(speaker)

# Down his spine, a line of light in links
for i, y in enumerate((-0.078, -0.104)):
    q = FINE_BACK(0, y)
    add(f'link{i}', 'chest', rbox(0.044, 0.018, 0.020, 0.005, 1), lit([(0, '#b98aff'), (1, '#b98aff')]), glow=True, outline=False).xf(Matrix.Translation(q[0]))
groove('caseseam', 'chest', path(Skin(CASE).back, [(-0.100, 0.100), (0.100, 0.100)], 0.07))

# The waist: three lames over a dark core
add('waist', 'spine', lathe([(0.0, -0.080), (0.098, -0.080), (0.106, -0.040), (0.104, 0.030), (0.110, 0.095)], 14, 0, sz=0.86, cap=False), dark(-0.1, 0.1), sharp=60)
for i, (y, r) in enumerate(((-0.052, 0.116), (-0.008, 0.112), (0.036, 0.116))):
    L = Skin(add(f'lame{i}', 'spine', lathe([(0.094, y - 0.020), (r, y - 0.020), (r + 0.005, y - 0.008), (r + 0.001, y + 0.017), (0.094, y + 0.020)], 18, 0, sz=0.88, n=2.3, cap=False), black(y - 0.03, y + 0.025), sharp=40, hull=0.5))
    for sd in (-1, 1):
        neon(f'lameline{i}{sd}', 'spine', [L.round(sd * a, yy) for a, yy in ((0.70, y + 0.010), (0.98, y - 0.004), (1.02, y - 0.013))], PINK if sd < 0 else VIOLET, w=0.0052, proud=0.005)

HP = [(0.066, 0.132, 0.110), (0.044, 0.154, 0.126), (0.008, 0.162, 0.130), (-0.030, 0.146, 0.124), (-0.064, 0.102, 0.110), (-0.090, 0.060, 0.086), (-0.100, 0.030, 0.050)]
add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 16) for y, rx, rz in HP]), dark(-0.12, 0.08), sharp=60)
hipf = onto(Piece('finehip', 'hips', *loft([ring(y, rx, rz, 0, 2.4, 72) for y, rx, rz in spline(HP)]), None), fallback=0.03)
add('belt', 'hips', lathe([(0.118, 0.030), (0.158, 0.028), (0.167, 0.040), (0.164, 0.070), (0.150, 0.080), (0.118, 0.080)], 16, 0, sz=0.83, cap=False), steel(0.0, 0.09), sharp=40, hull=0.7)
o = [(0.0, 0.076), (0.050, 0.076), (0.066, 0.046), (0.040, -0.028), (0.018, -0.082), (0.0, -0.086)]
CUP = Skin(add('cod', 'hips', plate(curve(mirrored(o), 0.045), lambda x, y: hipf(0, min(y, 0.03)) + 0.022 - 0.18 * abs(x), h=0.012, depth=0.05, bevel=0.007, grid=0.040), black(-0.09, 0.08), sharp=24, hull=0.6))
neon('codline', 'hips', path(CUP.front, [(-0.040, 0.050), (0.0, 0.016), (0.040, 0.050)], 0.04), VIOLET, w=0.0070)


def hip_plate(sd, t):
    # A plate over each hip bone
    m = trs((sd * 0.150, 0.012, 0.010), (0, sd * 1.25, 0))
    B = Skin(add(f'hipplate{t}', 'hips', plate(curve([(-0.056, 0.060), (0.056, 0.060), (0.064, 0.006), (0.030, -0.052), (-0.030, -0.052), (-0.064, 0.006)], 0.05), lambda x, y: 0.020 - 1.6 * x * x, h=0.012, depth=0.03, bevel=0.007, grid=0.04), black(-0.06, 0.07), sharp=30, hull=0.6).xf(m))
    n = m.to_3x3() @ Vector((0, 0, 1))
    spots = [B.cast(m @ Vector((x, y, 0.5)), -n) for x, y in ((-0.030, 0.034), (0.0, 0.010), (0.030, 0.034))]
    neon(f'hipline{t}', 'hips', spots, PINK if sd < 0 else VIOLET, w=0.0065)


both(hip_plate)

# ── Arms: a gauntlet, a fist, and a blade of light out of the gauntlet ──────

TIP = -0.664


def arm(sd, t):
    sh, el = f'shoulder{t}', f'elbow{t}'
    col = PINK if sd < 0 else VIOLET
    add(f'arm{t}', sh, lathe([(0.0, -0.02), (0.056, -0.03), (0.058, -0.090), (0.050, -0.098), (0.056, -0.215)], 12, 0, cap=False), dark(-0.24, 0.0), hull=0.5)
    SL = Skin(add(f'sleeve{t}', sh, lathe([(0.054, -0.052), (0.068, -0.056), (0.074, -0.072), (0.071, -0.128), (0.060, -0.146), (0.050, -0.146)], 14, 0, cap=False), black(-0.16, -0.04), sharp=40, hull=0.6))
    add(f'elbowball{t}', el, ellipsoid(0.066, 0.056, 0.066, 12, 6), steel(-0.05, 0.06), hull=0.5)
    # The bracer
    B = Skin(add(f'bracer{t}', el, lathe([(0.0, 0.020), (0.070, 0.018), (0.090, -0.006), (0.097, -0.052), (0.090, -0.116), (0.072, -0.160), (0.0, -0.164)], 14, 0), black(-0.17, 0.03), sharp=40, hull=0.7))
    neon(f'braceline{t}', el, path(lambda a, y: B.round(sd * a / 0.095, y), [(-0.105, -0.018), (-0.080, -0.060), (-0.105, -0.104), (-0.090, -0.136)], 0.04), col, w=0.0070)
    glint(f'braceshine{t}', el, path(lambda a, y: B.round(a, y), [(-0.55 if sd < 0 else -0.35, -0.012), (-0.55 if sd < 0 else -0.35, -0.074)], 0.02), w=0.0060, c='#b4b1c8')
    glint(f'sleeveshine{t}', sh, path(SL.round, [(-0.5, -0.074), (-0.5, -0.118)], 0.015), w=0.0060, c='#b4b1c8')
    # The housing the blade comes out of: on the forearm's outside, turned so
    # the flat of the blade shows from the front and from the side
    yaw = sd * 0.62
    m = trs((0, 0, 0), (0, yaw, 0)) @ trs((0, 0, 0.078))
    rows = [(0.034, 0.036, 0.022, -0.012), (0.018, 0.052, 0.040, -0.004), (-0.040, 0.062, 0.048, 0.0), (-0.120, 0.066, 0.048, 0.002), (-0.178, 0.064, 0.044, 0.002), (-0.200, 0.054, 0.034, 0.002)]
    HS = add(f'housing{t}', el, loft([ring(y, rx, rz, cz, 4.5, 14) for y, rx, rz, cz in rows]), black(-0.21, 0.04), sharp=34, hull=0.8).xf(m)
    G = Skin(HS)
    n = m.to_3x3() @ Vector((0, 0, 1))
    on = lambda x, y: G.cast(m @ Vector((x, y, 0.5)), -n)  # noqa: E731
    # Two windows of light in it, a frame of steel at its mouth
    for i, (y, h) in enumerate(((-0.046, 0.050), (-0.112, 0.030))):
        c = [Vector((x, y + yy)) for x, yy in ((-0.020, h / 2), (-0.020, -h / 2 + 0.006), (0.020, -h / 2 - 0.006), (0.020, h / 2 - 0.004))]
        add(f'window{t}{i}', el, plate(curve(c, 0.06), lambda x, yy: 0.047, h=0.008, depth=0.006, bevel=0.005, grid=0), lambda v, n_, tag, ao, curv: ramp(col, 0.75 if n_.dot(n) > 0.9 else 0.3), glow=True, outline=False).xf(m)
    neon(f'houseline{t}', el, [on(x, y) for x, y in ((0.044, 0.004), (0.044, -0.070), (0.036, -0.096), (0.036, -0.160))], col, w=0.0055)
    add(f'mouth{t}', el, loft([ring(y, rx, rz, 0.002, 4.5, 12) for y, rx, rz in ((-0.186, 0.056, 0.030), (-0.186, 0.064, 0.038), (-0.206, 0.062, 0.036), (-0.216, 0.052, 0.028))]), steel(-0.23, -0.17), sharp=40, hull=0.6).xf(m)
    # The blade: a hot ridge down its middle, its point on the outer edge
    R, T_ = [], []
    for y, w, d, cx in ((-0.205, 0.040, 0.015, 0.0), (-0.232, 0.047, 0.017, 0.0), (-0.330, 0.046, 0.016, 0.0), (-0.440, 0.044, 0.015, 0.0), (-0.560, 0.041, 0.013, 0.0), (-0.606, 0.026, 0.009, 0.014), (TIP, 0.0015, 0.0015, 0.036)):
        c = sd * cx
        R.append([(c - w, y, 0), (c - w * 0.24, y, d), (c + w * 0.24, y, d), (c + w, y, 0), (c + w * 0.24, y, -d), (c - w * 0.24, y, -d)])
        k = 0.90 if y > -0.5 else 0.74 if y > -0.6 else 0.55
        T_ += [0.0, k, k, 0.0, k, k]
    V, F = loft(R)
    add(f'blade{t}', el, (V, F, T_ + [1.0, 0.6]), lambda v, n_, tag, ao, curv: ramp(col, tag), glow=True, sharp=50, hull=1.0, thin=0.004).xf(m @ trs((0, 0, 0.002)))
    # The fist: a palm, four fingers curled in, a thumb over them
    add(f'wrist{t}', el, lathe([(0.052, -0.150), (0.056, -0.172), (0.050, -0.186)], 10, 0, cap=False), dark(-0.2, -0.14), outline=False)
    add(f'palm{t}', el, rbox(0.074, 0.074, 0.088, 0.018, 1), black(-0.26, -0.17), hull=0.6).xf(trs((0, -0.212, -0.006)))
    Fg = []
    for i in range(4):
        z = -0.038 + 0.0215 * i
        Fg.append(moved(rbox(0.062, 0.038, 0.0195, 0.006, 1), trs((-sd * 0.010, -0.252 + 0.002 * abs(i - 1.5), z), (0, 0, sd * 0.10))))
    add(f'fingers{t}', el, merge(Fg), steel(-0.28, -0.23), hull=0.5)
    add(f'thumb{t}', el, rbox(0.030, 0.056, 0.026, 0.008, 1), steel(-0.27, -0.19), hull=0.5).xf(trs((-sd * 0.034, -0.226, 0.036), (0.3, 0, sd * 0.35)))


both(arm)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee, foot, A = f'hip{t}', f'knee{t}', f'foot{t}', 0.225
    col = PINK if sd < 0 else VIOLET
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 10, 6), dark(-0.07, 0.07), outline=False)
    add(f'thighcore{t}', hip, lathe([(0.0, -0.01), (0.066, -0.02), (0.062, -0.235)], 10, 0, cap=False), dark(-0.26, 0.0), outline=False)
    B = Skin(add(f'thigh{t}', hip, lathe([(0.060, -0.030), (0.080, -0.034), (0.089, -0.054), (0.087, -0.120), (0.074, -0.172), (0.060, -0.176)], 16, 0, sz=1.04, n=2.3, cap=False), black(-0.19, -0.02), sharp=40, hull=0.7))
    neon(f'thighline{t}', hip, path(lambda a, y: B.round(sd * a / 0.085, y), [(0.062, -0.050), (0.062, -0.112), (0.030, -0.150)], 0.04), col, w=0.0070)
    glint(f'thighshine{t}', hip, path(lambda a, y: B.round(a / 0.085, y), [(-0.034, -0.056), (-0.036, -0.100), (-0.030, -0.128)], 0.03), w=0.0065, c='#b4b1c8')
    groove(f'thighseam{t}', hip, path(lambda a, y: B.round(sd * a, y), [(2.2, -0.052), (2.5, -0.110), (3.6, -0.110), (3.9, -0.052)], 0.3))
    # Shin
    S = Skin(add(f'shin{t}', knee, lathe([(0.0, -0.010), (0.078, -0.012), (0.090, -0.040), (0.095, -0.090), (0.098, -0.150), (0.100, -0.232)], 16, 0, sz=1.04, n=2.2, cap=False), black(-0.24, 0.0), sharp=45, hull=0.8))
    add(f'kneering{t}', knee, lathe([(0.058, 0.032), (0.078, 0.032), (0.088, 0.018), (0.086, 0.000), (0.068, -0.006)], 12, 0, cap=False), dark(-0.02, 0.04), outline=False)
    # The knee: a block, folded; under it a chevron of light
    cap_ = lambda x, y: 0.114 - 0.42 * abs(x) - 0.42 * max(0, y - 0.020) - 0.10 * max(0, 0.020 - y)  # noqa: E731
    o = [(0.0, 0.074), (0.042, 0.066), (0.064, 0.034), (0.058, -0.022), (0.030, -0.058), (0.0, -0.066)]
    add(f'kneecap{t}', knee, plate(curve(mirrored(o), 0.036), cap_, h=0.020, depth=0.044, bevel=0.008, grid=0.034), steel(-0.07, 0.08), sharp=24, hull=0.5)
    neon(f'chevron{t}', knee, path(S.front, [(-0.076, -0.040), (-0.044, -0.082), (0.0, -0.108), (0.044, -0.082), (0.076, -0.040)], 0.045), PINK, w=0.0085, proud=0.009)
    # A greave down the shin, its light; a line of neon up the calf
    G = Skin(add(f'greave{t}', knee, plate(curve(mirrored([(0.0, -0.122), (0.050, -0.092), (0.058, -0.118), (0.046, -0.176), (0.0, -0.190)]), 0.05), lambda x, y: S.front(x, y)[0].z, h=0.014, depth=0.02, bevel=0.006, grid=0.045), steel(-0.20, -0.08), sharp=28, hull=0.5))
    glint(f'greaveshine{t}', knee, path(G.front, [(-0.036, -0.112), (-0.032, -0.150)], 0.02), w=0.0055)
    neon(f'calf{t}', knee, path(lambda a, y: S.round(sd * a, y), [(2.45, -0.030), (2.45, -0.074), (3.10, -0.112), (3.10, -0.128)], 0.2), col, w=0.0075)
    # Lamps: on the outside of the knee and the ankle
    disc_light(f'kneelamp{t}', knee, trs((sd * 0.094, 0.006, -0.006), (0, 0, -sd * math.pi / 2)), 0.040, VIOLET)
    disc_light(f'anklelamp{t}', knee, trs((sd * 0.112, -0.176, -0.012), (0, 0, -sd * math.pi / 2)), 0.036, col)
    # The boot's cuff, two lames
    add(f'cuff{t}', knee, lathe([(0.088, 0.026), (0.108, 0.022), (0.115, 0.002), (0.111, -0.016), (0.090, -0.018)], 16, 0, n=2.2, cap=False), steel(-0.20, -0.10), sharp=40, hull=0.5).xf(trs((0, -0.142, 0.0), (0.06, 0, 0), (0.97, 1, 1.03)))
    add(f'ankle{t}', knee, lathe([(0.090, -0.014), (0.113, -0.016), (0.121, -0.006), (0.120, 0.010), (0.110, 0.018), (0.090, 0.016)], 16, 0, n=2.2, cap=False), black(-0.22, -0.16), sharp=40, hull=0.6).xf(trs((0, -0.190, 0.004), (0.16, 0, 0), (0.97, 1, 1.03)))
    F0 = -0.309
    S_ = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.102, -0.180), (0.096, 0.104, -0.190), (0.134, 0.101, -0.203),
          (0.170, 0.090, -0.220), (0.196, 0.070, -0.240), (0.212, 0.044, -0.260), (0.217, 0.018, -0.278)]
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, A + F0, segs=14) for z, rx, top in S_]), black(A - 0.33, A - 0.17), sharp=60)
    # A strap over the instep, a cap on the toes, a line of light between them
    S_ = [(0.036, 0.099, -0.180), (0.040, 0.1085, -0.169), (0.080, 0.1105, -0.175), (0.088, 0.102, -0.188)]
    add(f'strap{t}', foot, loft([foot_cut(z, rx, A + top, A + F0 + 0.010, segs=14) for z, rx, top in S_]), steel(A - 0.31, A - 0.16), sharp=40, hull=0.6)
    S_ = [(0.126, 0.097, -0.208), (0.132, 0.1055, -0.194), (0.150, 0.1020, -0.202), (0.176, 0.0920, -0.215), (0.200, 0.0740, -0.234), (0.215, 0.048, -0.254), (0.221, 0.020, -0.274)]
    add(f'toe{t}', foot, loft([foot_cut(z, rx, A + top, A + F0 + 0.010, segs=14) for z, rx, top in S_]), steel(A - 0.31, A - 0.18), sharp=50, hull=0.6)
    glint(f'toeshine{t}', foot, [((-0.044, A - 0.2065, 0.150), (-0.2, 0.9, 0.35)), ((-0.018, A - 0.2015, 0.152), (-0.1, 0.9, 0.35)), ((0.012, A - 0.2015, 0.152), (0, 0.9, 0.35))], w=0.0070)
    c = foot_cut(0.108, 0.1035, A - 0.1935, A + F0, segs=22)
    c = [Vector(q) for q in c if q[1] > A + F0 + 0.030]
    c.sort(key=lambda q: math.atan2(q.x, q.y - (A - 0.262)))
    neon(f'bootline{t}', foot, [(q, Vector((q.x * 0.9, q.y - (A - 0.262), 0.0)).normalized()) for q in c], col, w=0.0075, proud=0.006)
    # (0.955: the two soles stand 4 mm apart, never through each other)
    sole = [(x * 0.955, z) for x, z in ((0.052, -0.122), (0.110, -0.096), (0.112, 0.030), (0.114, 0.130), (0.086, 0.230))]
    o = curve([(x, z, 's') for x, z in sole] + [(-x, z, 's') for x, z in sole[::-1]], 0.075)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n, c0 = len(o), len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), coat('#4a4a62', '#2a2a3c', '#12121c', A - 0.34, A - 0.30))


both(leg)

SC = finish(P, BONES, 'NeonMaster', lambda b: 'torso' if b in TORSO else b)
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:14])
