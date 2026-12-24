"""
The Icebreaker Brute, sculpted (roadmap #3d-icebreaker-brute) after the
promotion picture: a barrel of cracked, frosted steel on two iced-up boots, a
small visored helm under a crown of blue ice, blocks of ice for fists, shards
like feathers down its forearms, a cyan heart in its chest and the frost core
(its weak spot) caged on its back. The boulder and the shield it only carries
now and then are in here too, at full size: its pose folds them away.

The drawn one's skeleton, and ankles and shoulder plates of its own
(src/game/models/figureBones.ts). Metres at scale 1; the game draws it 1.4 times that.

Run like the Masters' scripts; builds the scene "IcebreakerBrute". With LIGHT = True
the ice and the hewn steel come as plain blocks and spikes: what the light version
is packed from (LITE 0.3, WHOLE from here), as cut facets do not thin out well.
"""
import sys
import importlib
import math
import random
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
from master_parts import coat, merge, moved, foot_cut, tube, tube_on, Skin, crystal, ice, RIDGE  # noqa: E402
from android_parts import flat, along, sstep  # noqa: E402

# src/game/models/figureBones.ts
BONES = [
    ('hips', None, (0, 1.0, 0)), ('chest', 'hips', (0, 0.38, 0)), ('head', 'chest', (0, 0.48, 0.06)),
    ('shoulderL', 'chest', (-0.62, 0.22, 0)), ('elbowL', 'shoulderL', (0, -0.42, 0)), ('shoulderR', 'chest', (0.62, 0.22, 0)), ('elbowR', 'shoulderR', (0, -0.42, 0)),
    ('hipL', 'hips', (-0.22, -0.08, 0)), ('kneeL', 'hipL', (0, -0.42, 0)), ('hipR', 'hips', (0.22, -0.08, 0)), ('kneeR', 'hipR', (0, -0.42, 0)),
    ('boulder', 'chest', (0, 1.38, 0.12)), ('shield', 'chest', (0, -0.05, 0.78)),
    ('ankleL', 'kneeL', (0, -0.34, 0)), ('ankleR', 'kneeR', (0, -0.34, 0)), ('padL', 'chest', (-0.62, 0.22, 0)), ('padR', 'chest', (0.62, 0.22, 0))
]
SOLE = -0.16     # under the ankle

LIGHT = globals().get('LIGHT')
WHOLE = r'^(crown|spines|feathers|padice|thighice|boulder|lump|slab|pad[LR]|lame[LR]|finger|thumb|back|kneeice|footice)'
LOOSE = ('shield',)
ORDER = [b[0] for b in BONES]
THICK = 0.016
FINE = 'eye|visor|heart'
EXTRA = {'height': [3.43], 'scale': [1.4]}
P = []


def add(name, bone, geo, paint, **k):
    k.setdefault('thin', 0.003)
    if LIGHT and re.match(WHOLE, name):
        k['hull'] = 1.0
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


# ── Paint ───────────────────────────────────────────────────────────────────

def frosted(base, k=1.0, seed=0.0, size=4.5):
    """Rime over a paint: thick on what faces up, in patches elsewhere."""
    W = rgb('#f4fbff')

    def f(v, n, tag, ao, curv):
        q = noise.noise(Vector((v.x * size + seed, v.y * size - seed, v.z * size + seed * 2))) + 0.5 * noise.noise(Vector((v.x + seed, v.y, v.z)) * size * 3.1)
        w = max(0, min(1, (q - 0.20 + 0.55 * max(0, n.y - 0.25)) * 4.5)) * 0.72 * k
        return mix(base(v, n, tag, ao, curv), W, w * (0.4 + 0.6 * ao))
    return f


def steel(y0, y1, k=1.0, seed=0.0):
    return frosted(coat('#f6faff', '#c3d2e4', '#7387a6', y0, y1, edge='#ffffff', edge_k=0.7, crease='#0f1830'), k, seed)


def dark(y0, y1, k=0.25, seed=5.0):
    return frosted(coat('#56657f', '#313d56', '#151c30', y0, y1, edge='#92a6c4', edge_k=0.5, crease='#060a16'), k, seed)


def bright(y0, y1):
    return coat('#ffffff', '#cdd9e8', '#7486a2', y0, y1, edge='#ffffff', edge_k=0.8, crease='#202a44')


def cut_steel(k=1.0, seed=0.0):
    """Steel in facets (`gem`): pale worn ridges."""
    D, L, W = rgb('#8398b8'), rgb('#eaf2fa'), rgb('#ffffff')

    def base(v, n, tag, ao, curv):
        t = tag - int(tag + 0.004)
        c = W if t > 0.95 else mix(D, L, t)
        return mix(c, rgb('#121b34'), (1 - ao) ** 0.9 * 0.75)
    return frosted(base, k, seed)


# Ice that is lit (the fists, the boots) and ice that glows (the shards)
BLOCK = ice('#7fc4f2', '#94d2f7', '#d8f2ff', '#f2fbff', '#f0fbff', 0.35)
SHARD = ice('#2c95ea', '#57baf6', '#d4f8ff', '#f4ffff', '#ffffff', 0.4)
COLD = [(0, '#ffffff'), (0.38, '#c9faff'), (0.7, '#5fdcff'), (1, '#1f9be6')]


def cold(c, r):
    c = Vector(c)
    return lambda v, n, tag, ao, curv: ramp(COLD, (v - c).length / r)


# ── Cut blocks ──────────────────────────────────────────────────────────────

SUN = Vector((-0.55, 0.55, 0.63)).normalized()


def gem(w, h, d, seed=0, cut=0.20, tilt=0.10, m=None, edges=4, rim=0.009, floor=None, keep=0.42):
    """A block hewn out of ice or steel: a box of tilted sides, its corners and a
    few edges struck off (`keep`: how many corners stay). Tag as `crystal`'s: percent up + tone, ridges bright.
    `m` places it; `floor` cuts it level there."""
    rng = random.Random(seed * 104729 + 7)
    H = Vector((w / 2, h / 2, d / 2))
    S = H * 2.2
    q = [Vector((x, y, z)) for x in (-S.x, S.x) for y in (-S.y, S.y) for z in (-S.z, S.z)]
    polys = [[q[i] for i in f] for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3))]
    planes = []
    for ax in range(3):
        for s in (-1, 1):
            n = Vector([rng.uniform(-tilt, tilt) for _ in range(3)])
            n[ax] = s
            planes.append((n.normalized(), H[ax]))
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                if rng.random() < keep:
                    continue
                n = Vector((sx / H.x, sy / H.y, sz / H.z)).normalized()
                planes.append((n, sum(abs(n[i]) * H[i] for i in range(3)) * (1 - cut * rng.uniform(0.7, 1.5))))
    for _ in range(edges):
        ax = rng.randrange(3)
        n = Vector([0 if i == ax else rng.choice((-1, 1)) / H[i] for i in range(3)]).normalized()
        planes.append((n, sum(abs(n[i]) * H[i] for i in range(3)) * (1 - cut * rng.uniform(0.5, 0.9))))
    if m is not None:
        polys = [[m @ p for p in f] for f in polys]
        R3 = m.to_3x3().inverted().transposed()
        planes = [((R3 @ n).normalized(), (m @ (n * k)).dot((R3 @ n).normalized())) for n, k in planes]
    if floor is not None:
        planes.append((Vector((0, -1, 0)), -floor))
    for n, k in planes:
        out, rimmed = [], []
        for f in polys:
            g = []
            for i, a in enumerate(f):
                b = f[(i + 1) % len(f)]
                da, db = a.dot(n) - k, b.dot(n) - k
                if da <= 1e-7:
                    g.append(a)
                if (da < -1e-7 and db > 1e-7) or (da > 1e-7 and db < -1e-7):
                    c = a.lerp(b, da / (da - db))
                    g.append(c)
                    rimmed.append(c)
            if len(g) > 2:
                out.append(g)
        if len(rimmed) > 2:
            mid = sum(rimmed, Vector()) / len(rimmed)
            u = (rimmed[0] - mid).normalized()
            v = n.cross(u)
            cap = []
            for p in sorted(rimmed, key=lambda p: math.atan2((p - mid).dot(v), (p - mid).dot(u))):
                if not cap or (p - cap[-1]).length > 1e-5:
                    cap.append(p)
            if len(cap) > 2 and (cap[0] - cap[-1]).length < 1e-5:
                cap.pop()
            if len(cap) > 2:
                out.append(cap)
        polys = out
    lo, hi = min(p.y for f in polys for p in f), max(p.y for f in polys for p in f)
    up = lambda p: round(98 * (p.y - lo) / max(1e-6, hi - lo))  # noqa: E731
    V, F, T, at = [], [], [], {}

    def corner(p):
        key = tuple(round(x, 4) for x in p)
        if key not in at:
            at[key] = len(V)
            V.append(p)
            T.append(up(p) + (0.55 if LIGHT else RIDGE))
        return at[key]
    body = sum((sum(f, Vector()) / len(f) for f in polys), Vector()) / len(polys)
    for f in polys:
        L = []
        for p in f:
            i = corner(p)
            if not L or (i != L[-1] and i != L[0]):
                L.append(i)
        if len(L) < 3:
            continue
        mid = sum((V[i] for i in L), Vector()) / len(L)
        n = (V[L[1]] - V[L[0]]).cross(V[L[2]] - V[L[0]]).normalized()
        n = n if n.dot(mid - body) > 0 else -n
        tone = max(0.02, min(0.93, 0.44 + 0.46 * n.dot(SUN) + rng.uniform(-0.12, 0.12)))
        if LIGHT:
            F.append(tuple(L))
            continue
        inner = []
        for i in L:
            r = (mid - V[i]).length
            V.append(V[i].lerp(mid, min(0.4, rim * 1.4 / max(1e-6, r))))
            T.append(up(V[i]) + tone)
            inner.append(len(V) - 1)
        F += [(L[i], L[(i + 1) % len(L)], inner[(i + 1) % len(L)], inner[i]) for i in range(len(L))]
        F.append(tuple(inner))
    return V, F, T


def rivets(spots, r=0.012):
    """Stud heads, four-sided: there are a lot of them, all small."""
    out = []
    for p, n in spots:
        q = Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()
        out.append(moved(loft([ring(-r * 0.3, r * 1.15, r * 1.15, segs=4), ring(r * 0.62, r * 0.78, r * 0.78, segs=4)], False), Matrix.Translation(Vector(p)) @ q))
    return merge(out)


def drips(rows):
    """Icicles: plain four-sided spikes. Rows as `shards`'."""
    out = []
    for b, u, l, w in rows:
        q = Vector((0, 1, 0)).rotation_difference(Vector(u).normalized()).to_matrix().to_4x4()
        V, F = loft([ring(0, w, w, segs=4), ring(l * 0.4, w * 0.7, w * 0.7, segs=4), ring(l, 0.0006, 0.0006, segs=4)], False)
        out.append(moved((V, F, [40.6] * 4 + [70.7] * 4 + [98.9] * (len(V) - 8)), Matrix.Translation(Vector(b)) @ q))
    return merge(out)


def spike(b, u, l, w):
    q = Vector((0, 1, 0)).rotation_difference(Vector(u).normalized()).to_matrix().to_4x4()
    V, F = loft([ring(0, w * 0.8, w * 0.7, segs=4), ring(l * 0.3, w, w * 0.88, segs=4)], False, False)
    n = len(V)
    return moved((V + [Vector((0, l, 0))], F + [(4 + j, 4 + (j + 1) % 4, n) for j in range(4)], [0.45, 0.8, 0.6, 0.3, 30.45, 30.85, 30.6, 30.3, 99.7]), Matrix.Translation(Vector(b)) @ q)


def shards(rows, seed=0, sides=5, **k):
    """A cluster of crystals as one piece: rows of (base, up, length, width)."""
    if LIGHT:
        return merge([spike(*q) for q in rows])
    return merge([crystal(b, u, l, w, side=(1, 0.01, 0.02) if abs(Vector(u).normalized().x) < 0.8 else (0, 0, 1), sides=sides, seed=seed + i, **k) for i, (b, u, l, w) in enumerate(rows)])


def crack(name, bone, skin, pts, w=0.0062):
    """A dark crack along `pts`, each a place (x, y) on the skin seen from in front."""
    out = []
    for i in range(len(pts) - 1):
        a, b = Vector(pts[i]), Vector(pts[i + 1])
        k = max(1, round((b - a).length / 0.07))
        out += [skin(*a.lerp(b, j / k)) for j in range(k)]
    add(name, bone, tube_on(out + [skin(*pts[-1])], w=w, proud=0.0036), flat('#1a2440'), outline=False)


def disc(name, bone, x, y, z, r, sd, deep=0.05, paint=None):
    """A round joint cover facing out to the side."""
    m = trs((x, y, z), (0, 0, -sd * math.pi / 2))
    add(f'{name}rim', bone, lathe([(0.0, -deep), (r, -deep), (r * 1.02, 0.0), (r * 0.92, 0.018), (r * 0.70, 0.018), (r * 0.64, 0.004), (0.0, 0.004)], 10, 0), paint or steel(y - r, y + r, 0.4), sharp=40, hull=0.7).xf(m)
    add(f'{name}hub', bone, lathe([(0.0, 0.0), (r * 0.46, 0.0), (r * 0.42, 0.022), (0.0, 0.026)], 8, 0), dark(y - r, y + r), sharp=40, outline=False).xf(m)


# ── The barrel of a chest ───────────────────────────────────────────────────
CHEST = [(-0.235, 0.330, 0.255), (-0.200, 0.375, 0.290), (-0.100, 0.465, 0.355), (0.020, 0.530, 0.400), (0.130, 0.552, 0.415), (0.230, 0.530, 0.395), (0.320, 0.455, 0.345), (0.385, 0.340, 0.285), (0.420, 0.220, 0.210)]
CH = add('chest', 'chest', loft([ring(y, a, b, 0.0, 2.45, 26) for y, a, b in CHEST]), steel(-0.24, 0.42, 0.9, 1), sharp=50)
CS = Skin(CH)
FR, BK = CS.front, CS.back
fr = lambda x, y: FR(x, y)[0].z  # noqa: E731
# Its breast in two plates, open round the heart
for sd, t in ((-1, 'L'), (1, 'R')):
    o = [(0.052, 0.330), (0.250, 0.325), (0.400, 0.235), (0.440, 0.060), (0.350, -0.075), (0.150, -0.130), (0.135, -0.040), (0.196, 0.060), (0.196, 0.160), (0.120, 0.255)]
    V, F = plate(curve([(sd * x, y) for x, y in o], 0.07), fr, h=0.020, depth=0.03, bevel=0.011, grid=0.085)
    BP = add(f'breast{t}', 'chest', (V, F), steel(-0.16, 0.36, 1.0, 14 + sd * 3), sharp=36, hull=0.8)
    add(f'breastriv{t}', 'chest', rivets([(Vector((sd * x, y, fr(sd * x, y) + 0.020)), FR(sd * x, y)[1]) for x, y in ((0.150, 0.298), (0.285, 0.270), (0.395, 0.150), (0.385, 0.030), (0.300, -0.060), (0.180, -0.095))], 0.013), bright(-0.2, 0.4), outline=False)
    bs = Skin(BP)
    crack(f'crackA{t}', 'chest', bs.front, [(sd * x, y) for x, y in (((0.215, 0.245), (0.262, 0.185), (0.250, 0.130), (0.318, 0.075), (0.330, 0.010)) if sd < 0 else ((0.400, 0.170), (0.330, 0.150), (0.300, 0.085), (0.232, 0.050), (0.225, -0.020), (0.180, -0.060)))])
    crack(f'crackB{t}', 'chest', bs.front, [(sd * x, y) for x, y in (((0.250, 0.130), (0.215, 0.090)) if sd < 0 else ((0.300, 0.085), (0.345, 0.040), (0.340, -0.010)))], 0.0045)
# The heart: a cyan lens in a heavy ring
hm = Matrix.Translation((0, 0.110, fr(0, 0.110) - 0.012)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
add('heartring', 'chest', lathe([(0.112, -0.04), (0.172, -0.04), (0.172, 0.026), (0.156, 0.046), (0.130, 0.046), (0.112, 0.022)], 17, 0, cap=False), dark(0.0, 0.26, 0.5), sharp=40, hull=0.8).xf(hm)
add('heart', 'chest', lathe([(0.0, 0.0), (0.118, 0.0), (0.104, 0.030), (0.066, 0.050), (0.0, 0.058)], 16, 0), cold(hm @ Vector((-0.02, 0.05, -0.02)), 0.135), glow=True, outline=False).xf(hm)
add('heartriv', 'chest', rivets([(hm @ Vector((math.cos(a) * 0.150, 0.045, math.sin(a) * 0.150)), (0, 0, 1)) for a in (TAU * (i + 0.5) / 6 for i in range(6))], 0.010), bright(0, 0.26), outline=False)
# The hem under it, and the collar its helm sits in
add('hem', 'chest', loft([ring(y, a + g, b + g, 0, 2.45, 22) for y, a, b, g in ((-0.262, 0.330, 0.255, -0.02), (-0.258, 0.340, 0.265, 0.014), (-0.196, 0.378, 0.292, 0.018), (-0.180, 0.390, 0.300, -0.01))]), dark(-0.27, -0.17, 0.6), sharp=40, hull=0.7)
GO = trs((0, 0.392, 0.030), (0.14, 0, 0))
add('gorget', 'chest', lathe([(0.170, -0.060), (0.330, -0.052), (0.322, 0.010), (0.270, 0.078), (0.236, 0.086), (0.216, 0.070), (0.200, -0.02)], 19, 0, cap=False), steel(0.33, 0.50, 0.8, 3), sharp=40).xf(GO)
add('gorgetin', 'chest', lathe([(0.0, 0.004), (0.214, 0.010)], 16, 0, cap=False), flat('#0c1224'), outline=False).xf(GO)
add('gorgetriv', 'chest', rivets([(GO @ Vector((math.sin(a) * 0.298, 0.042, math.cos(a) * 0.298)), GO.to_3x3() @ Vector((math.sin(a) * 0.8, 0.6, math.cos(a) * 0.8))) for a in (TAU * i / 9 for i in range(9))], 0.014), bright(0.36, 0.48), outline=False)
# The frost core on its back: its weak spot, behind bars
bm_ = Matrix.Translation((0, 0.140, BK(0, 0.14)[0].z + 0.012)) @ Matrix.Rotation(-math.pi / 2, 4, 'X')
add('corering', 'chest', lathe([(0.165, -0.04), (0.236, -0.04), (0.236, 0.030), (0.216, 0.056), (0.186, 0.056), (0.165, 0.026)], 17, 0, cap=False), dark(-0.1, 0.38, 0.6), sharp=40, hull=0.8).xf(bm_)
add('core', 'chest', lathe([(0.0, 0.0), (0.172, 0.0), (0.158, 0.060), (0.112, 0.108), (0.055, 0.130), (0.0, 0.136)], 16, 0), cold(bm_ @ Vector((0, 0.13, 0)), 0.20), glow=True, outline=False).xf(bm_)
add('cage', 'chest', merge([tube([bm_ @ (Matrix.Rotation(a, 4, 'Y') @ Vector((math.cos(b) * 0.212, 0.036 + math.sin(b) * 0.142, 0))) for b in (math.pi * i / 6 for i in range(7))], 0.017, 4) for a in (0.0, math.pi / 3, 2 * math.pi / 3)]), dark(-0.1, 0.38, 0.5), hull=0.8)
add('coreriv', 'chest', rivets([(bm_ @ Vector((math.cos(a) * 0.202, 0.055, math.sin(a) * 0.202)), (0, 0, -1)) for a in (TAU * (i + 0.5) / 6 for i in range(6))], 0.012), bright(-0.1, 0.4), outline=False)
sp = []
for x, y, l, w in ((-0.36, 0.20, 0.24, 0.055), (-0.25, 0.33, 0.34, 0.066), (-0.09, 0.385, 0.27, 0.052), (0.10, 0.385, 0.33, 0.060), (0.25, 0.325, 0.28, 0.062), (0.37, 0.20, 0.22, 0.050)):
    p, n = BK(x, y)
    sp.append((p - n * 0.02, (x * 0.9, 0.85, -0.75), l, w))
add('spines', 'chest', shards(sp, 40, 4), SHARD, glow=True, sharp=12, hull=0.4)
crack('crackC', 'chest', BK, [(-0.40, 0.05), (-0.33, -0.02), (-0.34, -0.08), (-0.26, -0.13)])
crack('crackD', 'chest', BK, [(0.42, 0.13), (0.35, 0.04), (0.37, -0.03), (0.29, -0.10)])
for sd, t in ((-1, 'L'), (1, 'R')):
    # Vents low on its back
    p, n = BK(sd * 0.20, -0.135)
    q = Vector((0, 0, 1)).rotation_difference(n).to_matrix().to_4x4()
    for i in range(3):
        add(f'vent{i}{t}', 'chest', rbox(0.150 - 0.014 * i, 0.018, 0.022, 0.005, 1), flat('#10182e'), outline=False).xf(Matrix.Translation(p + Vector((0, 0.030 - 0.034 * i, 0))) @ q)

# ── The waist: lames under the hem; the pelvis ─────────────────
for i, (y, a, b) in enumerate(((0.096, 0.312, 0.250), (0.172, 0.318, 0.252))):
    add(f'lame{i}', 'hips', loft([ring(y + dy, a + g, b + g, 0.006, 2.5, 20) for dy, g in ((-0.040, -0.030), (-0.038, 0.004), (0.022, 0.016), (0.034, 0.008), (0.038, -0.030))]), dark(y - 0.05, y + 0.05, 0.35, i * 3), sharp=40, hull=0.7)
add('pelvis', 'hips', loft([ring(y, a, b, 0, 2.6, 24) for y, a, b in ((-0.200, 0.110, 0.130), (-0.170, 0.190, 0.190), (-0.090, 0.305, 0.250), (0.000, 0.350, 0.275), (0.050, 0.345, 0.272))]), dark(-0.2, 0.06, 0.3, 9), sharp=50)
BE = add('belt', 'hips', loft([ring(y, 0.352 + g, 0.276 + g, 0, 2.6, 22) for y, g in ((-0.010, -0.02), (-0.006, 0.014), (0.058, 0.018), (0.066, 0.008), (0.066, -0.03))]), steel(-0.03, 0.08, 1.0, 4), sharp=40, hull=0.8)
bs = Skin(BE)
add('beltriv', 'hips', rivets([bs.round(a, 0.026) for a in (TAU * i / 9 for i in range(9))], 0.012), bright(-0.05, 0.1), outline=False)
V, F = plate(curve([(-0.125, 0.030), (0.125, 0.030), (0.105, -0.110), (0.040, -0.205), (-0.040, -0.205), (-0.105, -0.110)], 0.07), lambda x, y: 0.272 + 0.35 * min(0, y + 0.02) - 1.2 * x * x, h=0.026, depth=0.10, bevel=0.012, grid=0.09)
add('cod', 'hips', (V, F), steel(-0.21, 0.05, 1.0, 6), sharp=36, hull=0.8)
# Icicles off the belt and the hem
ic = []
for i in range(9):
    a = TAU * (i + 0.35) / 9 + 0.2 * math.sin(i * 5)
    p, n = bs.round(a, 0.004)
    ic.append((p - n * 0.012 + Vector((0, 0.012, 0)), (n.x * 0.15, -1, n.z * 0.15), 0.070 + 0.045 * abs(math.sin(i * 2.3)), 0.017))
add('icicles', 'hips', drips(ic), BLOCK, sharp=40, outline=False)

# ── The helm: small, sunk in its collar, a dark visor and a crown of ice ────
HELM = [(-0.060, 0.128, 0.140), (-0.045, 0.142, 0.156), (0.060, 0.164, 0.178), (0.160, 0.168, 0.180), (0.215, 0.150, 0.162), (0.240, 0.090, 0.100)]
HE = add('helm', 'head', loft([ring(y, a, b, 0.005, 2.5, 20) for y, a, b in HELM]), steel(-0.08, 0.24, 0.5, 20), sharp=46)
hs = Skin(HE)
hf = lambda x, y: hs.front(x, y)[0].z  # noqa: E731
# The visor: a slot across, a cleft down its middle
o = [(-0.134, 0.150), (0.134, 0.150), (0.128, 0.076), (0.040, 0.050), (0.026, -0.030), (-0.026, -0.030), (-0.040, 0.050), (-0.128, 0.076)]
V, F = plate(curve(o, 0.05), hf, h=0.004, depth=0.012, bevel=0.002, grid=0.05)
add('visor', 'head', (V, F), flat('#080d1c'), outline=False)
for sd, t in ((-1, 'L'), (1, 'R')):
    o = [(0.014, 0.080), (0.060, 0.090), (0.116, 0.112), (0.112, 0.132), (0.050, 0.124), (0.014, 0.112)]
    V, F = plate(curve([(sd * x, y) for x, y in o], 0.03), hf, h=0.013, depth=0.006, bevel=0.003, grid=0)
    add(f'eye{t}', 'head', (V, F), lambda v, n, tag, ao, curv: ramp(COLD, abs(v.y - 0.106) / 0.034 * 0.8), glow=True, outline=False)
    # A cheek plate either side of the cleft
    o = [(0.036, 0.040), (0.120, 0.066), (0.142, 0.030), (0.122, -0.040), (0.040, -0.050)]
    V, F = plate(curve([(sd * x, y) for x, y in o], 0.06), hf, h=0.018, depth=0.02, bevel=0.007, grid=0)
    add(f'cheek{t}', 'head', (V, F), steel(-0.06, 0.07, 0.5, 22 + sd), sharp=36, hull=0.8)
    disc(f'ear{t}', 'head', sd * 0.166, 0.070, 0.0, 0.056, sd, 0.03)
BR = add('brow', 'head', loft([ring(y, 0.170 + g, 0.184 + g, 0.005, 2.5, 20) for y, g in ((0.146, -0.02), (0.150, 0.018), (0.206, 0.020), (0.214, 0.012), (0.214, -0.03))]), steel(0.13, 0.23, 0.6, 24), sharp=40)
bw = Skin(BR)
add('browriv', 'head', rivets([bw.round(a, 0.180) for a in (TAU * i / 9 for i in range(9))], 0.0105), bright(0.1, 0.25), outline=False)
cr = []
for i in range(11):
    a = TAU * i / 11
    f = 0.5 + 0.5 * math.cos(a)
    cr.append(((math.sin(a) * 0.122, 0.195, 0.005 + math.cos(a) * 0.130), (math.sin(a) * 0.62, 1.0, math.cos(a) * 0.30 - 0.06), (0.19 + 0.10 * f) * (0.78 if i % 2 else 1.0), 0.042 + 0.008 * f))
cr += [((0.0, 0.215, 0.050), (0.02, 1, 0.05), 0.380, 0.060), ((-0.062, 0.215, 0.0), (-0.22, 1, -0.03), 0.300, 0.050), ((0.062, 0.215, 0.0), (0.22, 1, -0.05), 0.320, 0.052), ((0.0, 0.210, -0.060), (0.0, 1, -0.25), 0.270, 0.052)]
add('crown', 'head', shards(cr, 80, 4), SHARD, glow=True, sharp=12, hull=0.4)


# ── The arms ────────────────────────────────────────────────────────────────

def arm(sd, t):
    sh, el, pd = f'shoulder{t}', f'elbow{t}', f'pad{t}'
    # The pauldron: hewn steel over the joint, a lame under it, ice standing on it
    m = trs((sd * 0.100, 0.150, 0.0), (0, 0, -sd * 0.30))
    add(f'pad{t}', pd, gem(0.46, 0.24, 0.52, 3 if sd < 0 else 8, 0.20, 0.06, m, 3, 0.012), cut_steel(1.0, 30 + sd * 4), sharp=12, hull=0.55)
    m2 = trs((sd * 0.196, 0.015, 0.0), (0, 0, -sd * 0.62))
    add(f'lame{t}', pd, gem(0.26, 0.20, 0.44, 5 if sd < 0 else 6, 0.18, 0.05, m2, 2, 0.010), cut_steel(0.7, 33 + sd * 4), sharp=12, hull=0.55)
    add(f'padriv{t}', pd, rivets([(m @ Vector((sd * x, y, z)), m.to_3x3() @ Vector((sd * a, 0, b))) for x, y, z, a, b in ((-0.10, -0.04, 0.258, 0, 1), (0.08, -0.04, 0.258, 0, 1), (-0.10, -0.04, -0.258, 0, -1), (0.08, -0.04, -0.258, 0, -1))], 0.016), bright(0, 0.3), outline=False)
    rows = [((sd * 0.060, 0.235, 0.020), (sd * 0.10, 1, 0.05), 0.340, 0.068), ((sd * 0.155, 0.205, -0.060), (sd * 0.45, 1, -0.20), 0.270, 0.058), ((sd * 0.160, 0.205, 0.090), (sd * 0.42, 1, 0.30), 0.230, 0.052), ((sd * -0.030, 0.240, -0.090), (sd * -0.12, 1, -0.35), 0.230, 0.050), ((sd * -0.020, 0.240, 0.120), (sd * -0.08, 1, 0.42), 0.190, 0.044), ((sd * 0.245, 0.165, 0.010), (sd * 0.85, 1, 0.05), 0.190, 0.044)]
    add(f'padice{t}', pd, shards(rows, 100 if sd < 0 else 110, 4), SHARD, glow=True, sharp=12, hull=0.4)
    # The joint, a ribbed dark upper arm
    add(f'ball{t}', sh, ellipsoid(0.185, 0.185, 0.185, 12, 8), dark(-0.2, 0.2, 0.2), hull=0.6)
    prof = [(0.0, 0.0), (0.120, -0.02)]
    for i in range(3):
        y = -0.150 - i * 0.070
        prof += [(0.150, y), (0.150, y - 0.046), (0.124, y - 0.056)]
    add(f'upper{t}', sh, lathe(prof + [(0.110, -0.40), (0.0, -0.41)], 11, 0), dark(-0.40, 0.0, 0.35, 11 + sd), sharp=36, hull=0.7)
    # The elbow and the gauntlet
    disc(f'elbow{t}', el, sd * 0.172, 0.022, 0.0, 0.088, sd, 0.06)
    G = [(0.075, 0.120, 0.130, 0, 0), (0.040, 0.165, 0.172, 0, 0), (-0.060, 0.192, 0.196, 0, 0), (-0.180, 0.196, 0.198, 0, 0), (-0.280, 0.178, 0.180, 0, 0), (-0.315, 0.150, 0.154, 0, 0)]
    GA = add(f'gauntlet{t}', el, along([(y, a, b, x, z) for y, a, b, x, z in G], 14, 2.7), steel(-0.33, 0.08, 1.0, 40 + sd * 5), sharp=46)
    gs = Skin(GA)
    crack(f'crackE{t}', el, gs.front, [(sd * x, y) for x, y in (((0.06, 0.04), (0.02, -0.03), (0.07, -0.09), (0.03, -0.16), (0.08, -0.24)) if sd < 0 else ((-0.09, 0.01), (-0.03, -0.05), (-0.06, -0.12), (0.03, -0.17), (0.10, -0.15)))])
    crack(f'crackF{t}', el, gs.back, [(sd * x, y) for x, y in ((-0.09, 0.02), (-0.04, -0.07), (-0.08, -0.14), (-0.02, -0.22))])
    add(f'wrist{t}', el, lathe([(0.0, -0.290), (0.160, -0.290), (0.186, -0.306), (0.186, -0.342), (0.160, -0.358), (0.0, -0.36)], 12, 0), dark(-0.36, -0.28, 0.4), sharp=40, hull=0.7)
    # Shards like feathers down its outer side, laid back toward the elbow
    rows = []
    for i, (y, z, l, w) in enumerate(((-0.245, 0.105, 0.20, 0.044), (-0.255, 0.0, 0.25, 0.050), (-0.245, -0.105, 0.21, 0.044), (-0.150, 0.045, 0.33, 0.060), (-0.150, -0.060, 0.35, 0.062), (-0.045, 0.085, 0.29, 0.054), (-0.040, -0.030, 0.36, 0.064), (-0.045, -0.115, 0.28, 0.052))):
        p, n = gs.cast((sd * 2, y, z), (-sd, 0, 0))
        rows.append((p - n * 0.02, (sd * 0.62, 0.90, z * 2.6), l, w))
    add(f'feathers{t}', el, shards(rows, 130 if sd < 0 else 150, 4), SHARD, glow=True, sharp=12, hull=0.4)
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
    add(f'hipball{t}', hp, ellipsoid(0.150, 0.150, 0.150, 14, 9), dark(-0.15, 0.15, 0.1), outline=False)
    TH = [(-0.375, 0.118, 0.124, 0, 0), (-0.330, 0.142, 0.150, 0, 0), (-0.200, 0.158, 0.168, 0, 0.004), (-0.090, 0.156, 0.166, sd * 0.006, 0.004), (-0.030, 0.126, 0.136, sd * 0.01, 0)]
    TP = add(f'thigh{t}', hp, along(TH, 16, 2.7), steel(-0.38, -0.02, 0.9, 50 + sd * 5), sharp=46)
    ts = Skin(TP)
    crack(f'crackG{t}', hp, ts.front, [(sd * x, y) for x, y in (((0.07, -0.08), (0.01, -0.14), (0.05, -0.20), (-0.01, -0.27)) if sd < 0 else ((-0.06, -0.07), (-0.02, -0.13), (-0.07, -0.19)))])
    rows = []
    for y, z, l, w in ((-0.27, 0.05, 0.19, 0.044), (-0.20, -0.06, 0.23, 0.050), (-0.15, 0.04, 0.16, 0.038)):
        p, n = ts.cast((sd * 2, y, z), (-sd, 0, 0))
        rows.append((p - n * 0.02, (sd * 0.9, 0.75, z * 3), l, w))
    add(f'thighice{t}', hp, shards(rows, 170 if sd < 0 else 180, 4), SHARD, glow=True, sharp=12, hull=0.4)
    # The knee: a boulder of ice over a dark hinge
    add(f'hinge{t}', kn, lathe([(0.0, -0.13), (0.118, -0.13), (0.118, 0.13), (0.0, 0.13)], 10, 0.012), dark(-0.12, 0.12, 0.1), sharp=40, outline=False).xf(trs((0, 0, 0), (0, 0, math.pi / 2)))
    disc(f'kneepin{t}', kn, sd * 0.150, 0.0, -0.010, 0.076, sd, 0.05)
    add(f'kneeice{t}', kn, gem(0.255, 0.265, 0.190, 61 + sd, 0.24, 0.10, trs((0, 0.012, 0.150), (-0.10, 0, 0)), 3, 0.011), BLOCK, sharp=12, hull=0.38)
    # The boot's shaft, rime run down from its cuff
    SH = [(-0.330, 0.170, 0.180, 0, 0.006), (-0.280, 0.182, 0.192, 0, 0.006), (-0.160, 0.170, 0.180, 0, 0.002), (-0.085, 0.160, 0.168, 0, 0)]
    dk = dark(-0.34, -0.06, 0.2, 60 + sd)

    def run(v, n, tag, ao, curv):
        a = math.atan2(v.x, v.z)
        lo = -0.150 - 0.055 * math.sin(a * 5 + sd) - 0.035 * math.sin(a * 11 + 2)
        return mix(dk(v, n, tag, ao, curv), rgb('#eaf7ff'), 0.85 * sstep(lo - 0.012, lo + 0.012, v.y))
    fine = []
    for i in range(len(SH) - 1):
        fine += [tuple(p + (q - p) * k / 2 for p, q in zip(SH[i], SH[i + 1])) for k in range(2)]
    add(f'shaft{t}', kn, along(fine + [SH[-1]], 16, 2.7), run, sharp=46, hull=0.5)
    add(f'cuff{t}', kn, along([(-0.122, 0.150, 0.160, 0, 0), (-0.118, 0.186, 0.196, 0, 0), (-0.070, 0.182, 0.192, 0, 0), (-0.062, 0.150, 0.160, 0, 0)], 14, 2.7), steel(-0.13, -0.05, 1.0, 64 + sd), sharp=40, hull=0.7)
    rows = [((math.sin(a) * 0.174, -0.112, math.cos(a) * 0.184), (math.sin(a) * 0.10, -1, math.cos(a) * 0.10), l, 0.019) for a, l in ((-0.9, 0.075), (-0.25, 0.105), (0.35, 0.070), (1.0, 0.095), (2.2, 0.08), (3.6, 0.10), (4.6, 0.07))]
    add(f'drips{t}', kn, drips(rows), BLOCK, sharp=40, outline=False)
    # The foot: a dark last, blocks of ice frozen onto it
    disc(f'anklepin{t}', an, sd * 0.168, 0.010, 0.0, 0.066, sd, 0.05)
    FT = [(-0.200, 0.120, 0.010, SOLE + 0.012), (-0.160, 0.160, 0.050, SOLE + 0.008), (0.060, 0.176, 0.060, SOLE + 0.008), (0.180, 0.176, 0.000, SOLE + 0.008), (0.270, 0.150, -0.055, SOLE + 0.012)]
    add(f'foot{t}', an, loft([foot_cut(z, a, b, c, segs=18, n=3.4) for z, a, b, c in FT]), dark(SOLE, 0.06, 0.5, 70 + sd), sharp=46, hull=0.7)
    for i, (w, h, d, p, r) in enumerate(((0.250, 0.170, 0.250, (sd * 0.010, -0.088, 0.225), (0.24, 0.05, 0)), (0.170, 0.150, 0.250, (sd * 0.128, -0.092, 0.110), (0.10, sd * 0.24, 0)), (0.150, 0.140, 0.230, (-sd * 0.118, -0.098, 0.120), (0.12, -sd * 0.22, 0)))):
        add(f'footice{i}{t}', an, gem(w, h, d, 300 + i * 5 + sd, 0.22, 0.10, trs(p, r), 2, 0.010, SOLE + 0.0025 * i), BLOCK, sharp=12, hull=0.38)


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

# The shield: a palisade of ice columns, a steel boss with a snowflake alight in it
for i, (x, w, h, d, z, r) in enumerate(((-0.66, 0.34, 1.12, 0.20, -0.060, 0.10), (-0.36, 0.38, 1.56, 0.25, -0.020, 0.05), (0.0, 0.44, 1.80, 0.29, 0.010, 0.0), (0.37, 0.38, 1.62, 0.25, -0.022, -0.05), (0.67, 0.34, 1.06, 0.20, -0.062, -0.11))):
    add(f'slab{i}', 'shield', gem(w, h, d, 90 + i, 0.16, 0.035, trs((x, 0.05 + 0.03 * (i % 2), z), (0, x * 0.45, r)), 2, 0.016), BLOCK, sharp=12, hull=0.38)
SB = Matrix.Translation((0, 0.06, 0.135)) @ Matrix.Rotation(math.pi / 2, 4, 'X')
add('boss', 'shield', lathe([(0.0, -0.05), (0.330, -0.05), (0.330, 0.040), (0.306, 0.066), (0.268, 0.066), (0.250, 0.042), (0.0, 0.042)], 14, 0), dark(-0.28, 0.40, 0.6, 3), sharp=40, hull=0.8).xf(SB)
add('bossriv', 'shield', rivets([(SB @ Vector((math.cos(a) * 0.288, 0.065, math.sin(a) * 0.288)), (0, 0, 1)) for a in (TAU * i / 7 for i in range(7))], 0.017), bright(-0.3, 0.4), outline=False)
fl = []
for k in range(6):
    r = trs((0, 0, 0), (0, 0, k * TAU / 6))
    up = [((0, y, 0), (0, 0, 1)) for y in (0.018, 0.215)]
    fl.append(moved(tube_on(up, 0.017, 0.015), r))
    for s in (-1, 1):
        fl.append(moved(tube_on([((s * 0.012, 0.115, 0), (0, 0, 1)), ((s * 0.070, 0.170, 0), (0, 0, 1))], 0.012, 0.012), r))
add('flake', 'shield', merge(fl), lambda v, n, tag, ao, curv: ramp(COLD, 0.75 - 0.6 * (tag or 0)), glow=True, outline=False).xf(Matrix.Translation((0, 0.06, 0.180)))
P[-1].hub = Vector((0, 0.06, -5))
add('slabice', 'shield', shards([((-0.70, 0.42, 0.0), (-0.45, 1, 0.1), 0.34, 0.066), ((-0.50, 0.66, 0.02), (-0.20, 1, 0.1), 0.30, 0.060), ((0.52, 0.68, 0.02), (0.18, 1, 0.1), 0.34, 0.064), ((0.74, 0.40, 0.0), (0.5, 1, 0.1), 0.32, 0.062), ((-0.62, -0.42, 0.06), (-0.6, -0.6, 0.5), 0.26, 0.056), ((0.62, -0.42, 0.06), (0.6, -0.6, 0.5), 0.26, 0.056)], 230), SHARD, glow=True, sharp=12, hull=0.4)
add('grip', 'shield', tube([(-0.20, 0.05, -0.12), (-0.18, 0.05, -0.24), (0.18, 0.05, -0.24), (0.20, 0.05, -0.12)], 0.034, 8), dark(-0.1, 0.2, 0.2), hull=0.7)

for q in P:
    if q.bone == 'head':
        q.xf(trs((0, -0.035, 0), s=(1.16, 1.12, 1.14)))

finish(P, BONES, 'IcebreakerBrute', lambda b: b if b in ('head', 'boulder', 'shield') else 'torso' if b in ('hips', 'chest') or b[:3] == 'pad' else ('leg' if b[:-1] in ('hip', 'knee', 'ankle') else 'arm') + b[-1])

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
    posed(chest=(0.5, 0, 0), head=(-0.2, 0, 0), shoulderL=(-1.2, 0, -0.2), shoulderR=(-1.2, 0, 0.2), hipR=(-0.6, 0, 0), kneeR=(0.9, 0, 0), ankleR=(-0.3, 0, 0), hipL=(0.4, 0, 0), kneeL=(0.5, 0, 0))
]
UNDER, LOW = -50.0, 0.02
