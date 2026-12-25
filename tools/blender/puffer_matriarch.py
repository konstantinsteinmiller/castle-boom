"""
The Puffer Matriarch, sculpted (roadmap #3d-puffer-matriarch) after the
promotion picture: a diving bell of a pufferfish. Riveted brass plates over a
dark hull, red spines each bolted in a socket of its own, two great eyes under
steel brows, coral lips, a cream apron with a ribbed teal lamp let into it, a
crown of gold spikes and sea-glass gems, a fan of a fin on either flank and one
for a tail; three little puffers of the same make swim round her.

The drawn one's skeleton (src/game/models/figureBones.ts). Metres at scale 1,
her middle at 0. Each spine is on a bone of its own at its root: the swell grows
it out of her along her skin's normal.

Run like the Masters' scripts; builds the scene "PufferMatriarch". With LIGHT =
True the small round things come with fewer sides (LITE 0.3, WHOLE from here).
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
from mathutils import noise  # noqa: E402
from sculpt_kit import *  # noqa: E402,F403
from master_parts import coat, merge, moved, tube_on  # noqa: E402
from android_parts import flat  # noqa: E402

LIGHT = bool(globals().get('LIGHT'))
R = 0.95          # MATRIARCH_R
ROOT, TALL = 0.06, 0.30      # a spine's root under the skin, its length

# src/game/models/figureBones.ts
SPINES = []
for pitch, n in ((-0.75, 9), (-0.25, 13), (0.25, 13), (0.7, 10)):
    for k in range(n):
        yaw = k / n * TAU + pitch * 0.7
        if abs(math.atan2(math.sin(yaw), math.cos(yaw))) < 0.75 and pitch > -0.5:
            continue
        SPINES.append((yaw, pitch))


def out(yaw, pitch):
    return Vector((math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch)))


def sk(yaw, pitch, off=0.0):
    return out(yaw, pitch) * (R + off)


BONES = [
    ('root', None, (0, 0, 0)), ('body', 'root', (0, 0, 0)), ('crown', 'body', (0, R * 0.86, -0.05)), ('lips', 'body', (0, -0.18, R * 0.95)),
    ('finL', 'body', (-R * 0.95, -0.05, -0.05)), ('finR', 'body', (R * 0.95, -0.05, -0.05)), ('tail', 'body', (0, 0.02, -R * 0.95)),
    *((f'esc{k}', 'root', (math.sin(k / 3 * TAU) * 1.65, 0, math.cos(k / 3 * TAU) * 1.65)) for k in range(3)),
    *((f'sp{i}', 'body', tuple(out(y, p) * (R - ROOT))) for i, (y, p) in enumerate(SPINES))
]
AT = {b: Vector(p) for b, _, p in BONES}
ORDER = [b[0] for b in BONES]
THICK = 0.016
FINE = 'eye|iris|lips|spine'
EXTRA = {'height': [1.35 * 1.25], 'scale': [1.25]}
P, CUT = [], []


def add(name, bone, geo, paint, cut=False, hub=None, **k):
    k.setdefault('thin', 0.003)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    if hub is not None:
        p.hub = Vector(hub)
    if cut:
        CUT.append(name)
    P.append(p)
    return p


# ── Paint ───────────────────────────────────────────────────────────────────

def nz(v, s, seed=0.0):
    return noise.noise(Vector((v.x * s + seed, v.y * s - seed, v.z * s + seed * 2)))


def brass(hi='#ffee8e', base='#ffc42c', lo='#c9780f', y0=-0.95, y1=0.95, seed=0.0, wear=1.0, at=(0, 0, 0)):
    """Sea-worn brass: every plate its own tone (tag 0..1), pale rims, salt and
    verdigris in blots towards the bottom, brown in the seams."""
    H, B, L, E, C = rgb(hi), rgb(base), rgb(lo), rgb('#fff3b4'), rgb('#3a1c08')
    G, D = rgb('#7fb08a'), rgb('#a85a10')
    o = Vector(at)

    def f(v, n, tag, ao, curv):
        w = v + o
        t = (w.y - y0) / (y1 - y0) + 0.10 * (tag - 0.5)
        c = mix(L, B, t * 2) if t < 0.5 else mix(B, H, t * 2 - 1)
        c = mix(c, L if tag < 0.5 else H, abs(tag - 0.5) * 0.45)
        c = mix(c, H, max(0, n.y * 0.5 + n.z * 0.3) * 0.35)
        q = nz(w, 5, seed) + 0.5 * nz(w, 15, seed)
        c = mix(c, D, max(0, min(1, (q - 0.16) * 2.4)) * 0.40 * wear)
        c = mix(c, G, max(0, min(1, (-q - 0.24) * 2.6)) * 0.40 * wear * max(0, min(1, 0.75 - t)))
        if curv > 0.10:
            c = mix(c, E, min(1, (curv - 0.10) * 2.2) * 0.65)
        return mix(c, C, (1 - ao) ** 1.4 * 0.85)
    return f


def cream(v, n, tag, ao, curv):
    c = mix(rgb('#d9b878'), rgb('#fff0c8'), (v.y + 1.0) / 0.7)
    q = nz(v, 6, 3) + 0.5 * nz(v, 17, 3)
    c = mix(c, rgb('#a87c46'), max(0, min(1, (q - 0.08) * 2.2)) * 0.45)
    return mix(mix(c, rgb('#ffffff'), max(0, curv - 0.1) * 0.8), rgb('#4a2a12'), (1 - ao) ** 0.9 * 0.7)


def steel(y0, y1, k=0.6):
    return coat('#dfe5f0', '#8e96a8', '#454b5c', y0, y1, edge='#ffffff', edge_k=k, crease='#10121c')


def red(axis, root):
    """Lacquered red, soot at the root, pale at the point, a light down one side."""
    S = [(0.0, '#6a1018'), (0.25, '#c02026'), (0.62, '#f04a38'), (0.9, '#ff8a68'), (1, '#ffd9c0')]

    def f(v, n, tag, ao, curv):
        c = ramp(S, tag)
        lit = n.dot(Vector((-0.45, 0.75, 0.5)).normalized())
        c = mix(c, rgb('#ffb49a'), max(0, lit - 0.45) * 0.9)
        return mix(c, rgb('#5a0c1c'), max(0, -lit) * 0.55)
    return f


def gold(y0, y1):
    return coat('#fff3a8', '#ffc832', '#b06a10', y0, y1, edge='#fffbe0', edge_k=0.8, crease='#4a2408')


# ── Shapes ──────────────────────────────────────────────────────────────────

def to(n, p=(0, 0, 0)):
    """Up turned to `n`, moved to `p`."""
    return Matrix.Translation(Vector(p)) @ Vector((0, 1, 0)).rotation_difference(Vector(n).normalized()).to_matrix().to_4x4()


def dots(spots, r=0.016, sides=5):
    """Rivet heads, a low cone each: there are a great many."""
    V, F = [], []
    for p, n in spots:
        q, b = to(n, p), len(V)
        V += [q @ Vector((math.cos(TAU * j / sides) * r, -r * 0.2, math.sin(TAU * j / sides) * r)) for j in range(sides)] + [q @ Vector((0, r * 0.75, 0))]
        F += [(b + j, b + (j + 1) % sides, b + sides) for j in range(sides)]
    return V, F


def patch(at, nu, nv, h=0.008, bevel=0.014, sink=0.034, tone=0.5):
    """A curved plate: at(u, v) → (yaw, pitch); its rim broken, walls down into the hull."""
    yc = [at(0.5, 0.5), at(0, 0.5), at(1, 0.5), at(0.5, 0), at(0.5, 1)]
    w = (sk(*yc[2]) - sk(*yc[0])).length + (sk(*yc[1]) - sk(*yc[0])).length
    t = (sk(*yc[4]) - sk(*yc[3])).length
    bu, bv = bevel / w, bevel / t
    U = [bu + (1 - 2 * bu) * i / nu for i in range(nu + 1)]
    W = [bv + (1 - 2 * bv) * j / nv for j in range(nv + 1)]
    V = [sk(*at(u, v), h) for v in W for u in U]
    g = lambda i, j: j * (nu + 1) + i  # noqa: E731
    F = [(g(i, j), g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)) for j in range(nv) for i in range(nu)]
    rim = [(i, 0) for i in range(nu)] + [(nu, j) for j in range(nv)] + [(i, nv) for i in range(nu, 0, -1)] + [(0, j) for j in range(nv, 0, -1)]
    b, m = len(V), len(rim)
    for i, j in rim:
        V.append(sk(*at(0 if i == 0 else 1 if i == nu else U[i], 0 if j == 0 else 1 if j == nv else W[j]), -sink))
    F += [(g(*rim[k]), b + k, b + (k + 1) % m, g(*rim[(k + 1) % m])) for k in range(m)]
    V.append(sum((V[b + k] for k in range(m)), Vector()) / m)
    F += [(b + (k + 1) % m, b + k, len(V) - 1) for k in range(m)]
    return V, F, [tone] * len(V)


def disc(prof, segs, n, p):
    """A turned thing (radius, height) standing on `p` along `n`; open below."""
    return moved(lathe(prof, segs, 0, cap=False), to(n, p))


def fan(rows, rays, a0, a1, reach, x=0.0, thick=0.017, scallop=0.13):
    """A fin in the plane of up and back: rays, webs between them, the rim drawn
    in between two rays. `reach(s)`: how far out at s 0..1 over the spread."""
    cols = rays * 2 - 1
    V, F, T = [], [], []
    for side in (1, -1):
        for r in rows:
            for c in range(cols):
                s = c / (cols - 1)
                a = a0 + (a1 - a0) * s
                ray = c % 2 == 0
                l = r[0] + (reach(s) * (1 if ray else 1 - scallop) - r[0]) * r[1]
                w = thick * (1 if ray else 0.35) * (1 - 0.82 * r[1])
                V.append(Vector((x + side * w, math.sin(a) * l, -math.cos(a) * l)))
                T.append((1.0 if ray else 0.0) * (1 - 0.3 * r[1]))
    nr = len(rows)
    g = lambda s, i, c: s * nr * cols + i * cols + c  # noqa: E731
    for i in range(nr - 1):
        for c in range(cols - 1):
            F += [(g(0, i, c), g(0, i, c + 1), g(0, i + 1, c + 1), g(0, i + 1, c)), (g(1, i, c), g(1, i + 1, c), g(1, i + 1, c + 1), g(1, i, c + 1))]
    rim = [(i, 0) for i in range(nr)] + [(nr - 1, c) for c in range(1, cols)] + [(i, cols - 1) for i in range(nr - 2, -1, -1)] + [(0, c) for c in range(cols - 2, 0, -1)]
    for k in range(len(rim)):
        p, q = rim[k], rim[(k + 1) % len(rim)]
        F.append((g(0, *p), g(1, *p), g(1, *q), g(0, *q)))
    return V, F, T


def web(k=1.0):
    def f(v, n, tag, ao, curv):
        far = min(1, math.hypot(v.y, v.z) / (0.55 * k))
        c = mix(rgb('#d08418'), rgb('#ffd24a'), tag)
        c = mix(c, rgb('#ffe9a0'), max(0, far - 0.55) * 0.9 * (0.4 + tag))
        return mix(c, rgb('#5a2c0a'), max(0, 0.35 - far) * 1.1)
    return f


# ── The hull and its plates ─────────────────────────────────────────────────
# (Its line stands where the plates' faces are)
V, F = ellipsoid(R - 0.020, R - 0.020, R - 0.020, 22 if LIGHT else 30, 14 if LIGHT else 19)
add('hull', 'body', (V, F), flat('#3b1f0c'), cut=True, hull=1.0, thin=-0.024)


def low(yaw):
    """Where the brass of her face ends and the cream begins."""
    t = (yaw / 0.80 + 1) * 3
    return -0.40 - 0.055 * (1 - 2 * abs(t - math.floor(t) - 0.5) * 2) * (1 if abs(yaw) < 0.79 else 0) + 0.10 * abs(yaw)


plates, spots = [], []
SEAM = 0.0075


def clear(y, p, far=0.165):
    d = out(y, p)
    return all(d.angle(out(*q)) > far for q in SPINES) and d.angle(Vector((1, -0.05, -0.05))) > 0.24 and d.angle(Vector((-1, -0.05, -0.05))) > 0.24 and d.angle(Vector((0, 0.02, -1))) > 0.22


def panel(y0, y1, p0, p1, tone, h=0.008, rows=3, studs='tl', cut=0.0):
    c = math.cos((p0 + p1) / 2)
    y0, y1, p0, p1 = y0 + SEAM / c, y1 - SEAM / c, p0 + SEAM, p1 - SEAM
    nu = max(3, round((y1 - y0) * c / (0.30 if LIGHT else 0.155)))
    at = lambda u, v: (y0 + (y1 - y0) * u, p0 + (p1 - p0) * v)  # noqa: E731
    plates.append(patch(at, nu, 2 if LIGHT else rows, h, tone=tone))
    e = 0.052
    for side in studs:
        if side in 'tb':
            q = p1 - e if side == 't' else p0 + e
            m = max(2, round((y1 - y0) * math.cos(q) / 0.17))
            row = [(y0 + e / c + (y1 - y0 - 2 * e / c) * i / (m - 1), q) for i in range(m)]
        else:
            q = y0 + e / c if side == 'l' else y1 - e / c
            m = max(2, round((p1 - p0) / 0.16))
            row = [(q, p0 + e + (p1 - p0 - 2 * e) * i / (m - 1)) for i in range(1, m - 1)]
        spots.extend((sk(y, p, h), out(y, p)) for y, p in row if clear(y, p))


BACK = TAU - 1.60
rnd = random.Random(5)
for p0, p1, cuts in ((-1.10, -0.55, (0, 0.24, 0.52, 0.77, 1)), (-0.55, -0.02, (0, 0.17, 0.38, 0.60, 0.83, 1)), (-0.02, 0.56, (0, 0.23, 0.42, 0.62, 0.79, 1))):
    for a, b in zip(cuts, cuts[1:]):
        panel(0.80 + BACK * a, 0.80 + BACK * b, p0, p1, rnd.random(), 0.006 + 0.007 * rnd.random(), studs='tl' if p0 > -0.6 else 'br')
cuts = (0.50, 1.35, 2.25, 3.05, 3.95, 4.90, TAU - 0.50)
for a, b in zip(cuts, cuts[1:]):
    panel(a, b, 0.56, 1.05, rnd.random(), 0.006 + 0.007 * rnd.random(), 2, 'bl')
# Her face, her forehead (a plate over the plates, stepped), her cream apron
face = lambda u, v: ((u * 2 - 1) * 0.79, low((u * 2 - 1) * 0.79) * (1 - v) + 0.55 * v)  # noqa: E731
plates.append(patch(face, 9, 4 if LIGHT else 6, 0.008, tone=0.62))


def brow_plate(u, v):
    s = u * 2 - 1
    w = 0.30 + 0.20 * min(1, max(0, (v - 0.02) * 7))
    return s * w * (1 + 0.5 * v), 0.46 + 0.60 * v


plates.append(patch(brow_plate, 6, 5, 0.026, 0.016, 0.02, 0.85))
spots += [(sk(*brow_plate(u, v), 0.026), out(*brow_plate(u, v))) for u, v in ((0.09, 0.93), (0.37, 0.93), (0.63, 0.93), (0.91, 0.93), (0.09, 0.45), (0.91, 0.45), (0.12, 0.08), (0.88, 0.08), (0.10, 0.68), (0.90, 0.68))]
add('plates', 'body', merge(plates), brass(), cut=LIGHT, sharp=24, outline=False)
for y0, q, up in ((0, 1.05 + SEAM, 1), (0, -1.10 - SEAM, -1)):
    prof = [(math.cos(a) * r, math.sin(a) * r * up) for a, r in ((abs(q), R - 0.034), (abs(q) + 0.014, R + 0.008), (1.28, R + 0.008), (1.5708, R + 0.008))]
    add('cap' + 'TB'[up < 0], 'body', lathe(prof, 16, 0), brass(seed=4), sharp=24, outline=False)
apron = lambda u, v: ((u * 2 - 1) * 0.79, -1.09 * (1 - v) + (low((u * 2 - 1) * 0.79) - 0.016) * v)  # noqa: E731
add('apron', 'body', patch(apron, 9, 3 if LIGHT else 5, 0.006, tone=0.5), cream, sharp=24, outline=False)
spots += [(sk(*apron(u, v), 0.006), out(*apron(u, v))) for u, v in ((0.06, 0.88), (0.05, 0.62), (0.05, 0.36), (0.94, 0.88), (0.95, 0.62), (0.95, 0.36), (0.30, 0.06), (0.70, 0.06))]
if LIGHT:
    spots = spots[::2]
add('rivets', 'body', dots(spots, 0.0165, 4 if LIGHT else 5), brass('#fff0a0', '#d8952a', '#7a4510', seed=2, wear=0.3), cut=True, hub=(0, 0, 0), outline=False)
# A grille either side, behind the eye
for sd, t in ((-1, 'L'), (1, 'R')):
    V, F = patch(lambda u, v: (sd * (0.90 + 0.17 * u), 0.03 + 0.13 * v), 2, 1, 0.017, 0.006, 0.0)[:2]
    add(f'vent{t}', 'body', (V, F), flat('#1d1418'), outline=False)
    add(f'slats{t}', 'body', merge([patch(lambda u, v: (sd * (0.905 + 0.16 * u), 0.043 + 0.040 * i + 0.020 * v), 2, 1, 0.027, 0.005, -0.012) for i in range(3)]), steel(0.0, 0.18), cut=True, outline=False)

# ── Her eyes ────────────────────────────────────────────────────────────────
BALL = 0.242
for sd, t in ((-1, 'L'), (1, 'R')):
    c = Vector((sd * 0.375, 0.225, 0.755))
    d = c.normalized()
    add(f'socket{t}', 'body', moved(lathe([(0.262, -0.06), (0.300, 0.040), (0.292, 0.068), (0.262, 0.078), (0.222, 0.062), (0.205, 0.0)], 16 if LIGHT else 24, 0, cap=False), to(d, d * (R - 0.012))), steel(0.0, 0.5), hub=d * (R - 0.10), sharp=40, hull=0.7)
    n = 9
    m = to(d, d * (R + 0.056))
    add(f'sockdots{t}', 'body', dots([(m @ Vector((math.cos(TAU * j / n) * 0.277, 0, math.sin(TAU * j / n) * 0.277)), d) for j in range(n)], 0.013, 4), steel(0.0, 0.5), cut=True, hub=d * 0.8, outline=False)
    V, F = ellipsoid(BALL, BALL, BALL, 20, 13)
    look = (d * 0.35 + Vector((-sd * 0.05, -0.06, 0.65))).normalized()
    white = lambda v, n, tag, ao, curv, c=c: mix(mix(rgb('#b9c4d6'), rgb('#ffffff'), 0.35 + 0.65 * max(0, min(1, 0.6 + n.y * 0.5 + n.z * 0.4))), rgb('#5a6680'), max(0, (v.y - c.y) / BALL - 0.55) * 1.6 + (1 - ao) * 0.5)  # noqa: E731
    add(f'eye{t}', 'body', ([q @ v + c for v in V for q in [Vector((0, 1, 0)).rotation_difference(look).to_matrix()]], F), white, sharp=80, hull=0.7)
    TONES = [(0.0, '#0a0c14'), (0.255, '#0a0c14'), (0.262, '#c4dcf0'), (0.33, '#7fa2c4'), (0.455, '#3b5674'), (0.462, '#141c2c'), (0.53, '#141c2c')]
    sg = 12 if LIGHT else 20
    if LIGHT:
        TONES = [TONES[i] for i in (0, 1, 2, 4, 5, 6)]
    rows = [ring(math.cos(a) * BALL * 1.012, math.sin(a) * BALL * 1.012, math.sin(a) * BALL * 1.012, segs=sg) for a, _ in TONES[1:]]
    V, F = loft(rows, True, False)
    V[-1] = Vector((0, BALL * 1.012, 0))
    k = [i for i, _ in enumerate(TONES[1:]) for _ in range(sg)] + [0]
    V.append(Vector((0, BALL * 0.80, 0)))      # (closed below, under the ball's skin)
    b = sg * (len(rows) - 1)
    F += [(b + j, b + (j + 1) % sg, len(V) - 1) for j in range(sg)]
    k.append(len(rows) - 1)
    add(f'iris{t}', 'body', moved((V, F, [float(i) for i in k]), to(look, c)), lambda v, n, tag, ao, curv, TONES=TONES: mix(rgb(TONES[1 + round(tag)][1]), rgb('#e8f6ff'), max(0, -n.y) * 0.4 if 1 <= round(tag) <= len(TONES) - 4 else 0), cut=LIGHT, sharp=80, outline=False)
    g = (look + Vector((-0.28, 0.34, 0.0))).normalized()
    add(f'glint{t}', 'body', moved(ellipsoid(0.046, 0.012, 0.036, 9, 4), to(g, c + g * BALL * 1.012)), flat('#ffffff'), glow=True, outline=False)
    g = (look + Vector((0.24, -0.30, 0.0))).normalized()
    add(f'gleam{t}', 'body', moved(ellipsoid(0.020, 0.010, 0.020, 7, 4), to(g, c + g * BALL * 1.012)), flat('#dff2ff'), glow=True, outline=False)
    # The brow: a bar of steel bent over the eye, low towards her nose
    x = Vector((0, 1, 0)).cross(d).normalized() * sd      # (outwards)
    y = d.cross(x) * sd
    y = y if y.y > 0 else -y
    rows, N = [], 7
    P0, P1 = Vector((0.285, 0.205)), Vector((-0.215, 0.030))      # from her temple to her nose, before the eye
    u = (P1 - P0).normalized()
    side = Vector((u.y, -u.x)) if u.x < 0 else Vector((-u.y, u.x))
    for i in range(N + 1):
        s = i / N
        q = P0.lerp(P1, s) + side * 0.035 * math.sin(math.pi * s)
        # (bent round the ball it lies on)
        dome = math.sqrt(max(0.0, 0.262 ** 2 - min(0.25, q.length) ** 2))
        w = 0.040 + 0.030 * min(1, s * 1.6)
        c0, o = c + d * (0.035 + dome), x * side.x + y * side.y
        rows.append([c0 + x * q.x + y * q.y + o * (w * p) + d * h for p, h in ((-1, -0.10), (-1, 0.030), (-0.62, 0.052), (0.62, 0.052), (1, 0.030), (1, -0.10))])
    add(f'brow{t}', 'body', loft(rows), coat('#8a92a4', '#4c5466', '#262b38', 0.24, 0.52, edge='#e6ecfa', edge_k=0.75, crease='#0c0e16'), sharp=32, hull=1.0)
    add(f'nostril{t}', 'body', moved(ellipsoid(0.024, 0.008, 0.036, 8, 4), to(out(sd * 0.075, 0.115), sk(sd * 0.075, 0.115, 0.009))), flat('#3a1808'), outline=False)

# ── Her lips ────────────────────────────────────────────────────────────────
N, M = (16, 6) if LIGHT else (32, 9)
R0, T = [], []
for i in range(N):
    a = TAU * i / N
    s, cs = math.sin(a), math.cos(a)
    bow = math.exp(-(cs * 0.24 / 0.055) ** 2) if s > 0 else 0
    x, y = 0.232 * cs, 0.150 * s - 0.030 * bow
    r = 0.040 + 0.052 * abs(s) ** 0.6 * (1.0 if s > 0 else 1.12) - 0.012 * bow
    z = 0.050 - 0.42 * x * x - 0.10 * abs(cs) ** 6 * 0.4
    o = Vector((cs, s, 0)).normalized()
    crease = i % 4 == 0 and abs(cs) < 0.93
    rr = r * (0.955 if crease else 1.0)
    R0.append([Vector((x, y, z)) + o * math.cos(TAU * j / M) * rr + Vector((0, 0, 1)) * math.sin(TAU * j / M) * rr * 1.05 for j in range(M)])
    T += [1.0 if crease else 0.0] * M
V = [p for r in R0 for p in r]
F = [(i * M + j, i * M + (j + 1) % M, ((i + 1) % N) * M + (j + 1) % M, ((i + 1) % N) * M + j) for i in range(N) for j in range(M)]


def coral(v, n, tag, ao, curv):
    c = mix(rgb('#a8242c'), rgb('#ff7a66'), 0.5 + 0.5 * n.z * 0.6 + n.y * 0.4)
    c = mix(c, rgb('#ffd0bc'), max(0, n.dot(Vector((-0.3, 0.72, 0.62))) - 0.72) * 2.6)
    return mix(mix(c, rgb('#8a1820'), tag * 0.55), rgb('#4a0a14'), (1 - ao) * 0.6 + max(0, -n.z) * 0.4)


add('lips', 'lips', (V, F, T), coral, cut=True, sharp=80, hull=0.75)
rows = [[(0.232 * k * math.cos(TAU * j / 18), 0.150 * k * math.sin(TAU * j / 18), z) for j in range(18)] for k, z in ((1.0, 0.010), (0.98, 0.046), (0.62, 0.052))]
V, F = loft(rows, True, True)
add('throat', 'lips', (V, F), lambda v, n, tag, ao, curv: mix(rgb('#1a0508'), rgb('#6a1420'), max(0, math.hypot(v.x / 0.232, v.y / 0.150) - 0.55) * 1.8), cut=True, outline=False)
V, F = ellipsoid(0.120, 0.070, 0.012, 14, 6)
add('gullet', 'lips', ([v + Vector((0, -0.004, 0.056)) for v in V], F), lambda v, n, tag, ao, curv: mix(rgb('#2aa6b4'), rgb('#07262e'), math.hypot(v.x / 0.120, v.y / 0.070) ** 1.4), glow=True, outline=False)

# ── The lamp in her belly (the weak spot) ───────────────────────────────────
LP = -0.725


def lamp(a, k, off=0.0):
    p = LP + 0.225 * k * math.sin(a)
    return sk(0.375 * k * math.cos(a) / math.cos(LP), p, off), out(0.375 * k * math.cos(a) / math.cos(LP), p)


n = 18 if LIGHT else 28
rows = []
for k, h in ((1.13, -0.01), (1.12, 0.030), (1.05, 0.046), (0.97, 0.042), (0.93, 0.006)):
    rows.append([lamp(TAU * j / n, k, h)[0] for j in range(n)])
add('bezel', 'body', loft(rows, False, False), coat('#8a93a8', '#4e566a', '#262c3a', -0.95, -0.40, edge='#e2eaff', edge_k=0.8, crease='#0a0c14'), hub=sk(0, LP, -0.1), sharp=36, cut=LIGHT, hull=0.6)
add('lampbolts', 'body', dots([(lamp(TAU * (j + 0.5) / 12, 1.055, 0.043)) for j in range(12)], 0.012, 4), steel(-0.95, -0.4), cut=True, hub=(0, 0, 0), outline=False)
rows = [[lamp(TAU * j / 16, k, h)[0] for j in range(16)] for k, h in ((0.96, 0.0), (0.95, 0.010), (0.62, 0.016), (0.30, 0.018))]
V, F = loft(rows)
V[-1] = sk(0, LP, 0.018)
add('lamp', 'body', (V, F), lambda v, n, tag, ao, curv: ramp([(0, '#f2ffff'), (0.35, '#a8fbff'), (0.75, '#3fdcea'), (1, '#1a9fb8')], min(1, math.hypot(v.x / 0.36, (math.asin(max(-1, min(1, v.y / v.length))) - LP) / 0.215))), glow=True, outline=False)
bars = []
for i in range(5):
    x = -0.66 + 0.33 * i
    rail = []
    for j in range(5):
        y = -1 + 2 * j / 4
        half = math.sqrt(max(0, 1 - x * x)) * 0.95
        px, py = x + 0.16 * y * half, y * half
        yaw, p = 0.375 * px / math.cos(LP), LP + 0.225 * py
        rail.append((sk(yaw, p, 0.017), out(yaw, p)))
    bars.append(tube_on(rail, w=0.015, proud=0.018))
add('ribs', 'body', merge(bars), coat('#5f7f92', '#33505f', '#182a36', -0.95, -0.4, edge='#c8f4ff', edge_k=0.7, crease='#0a1218'), hub=(0, 0, 0), sharp=50, outline=False)

# ── Her spines, each in its socket ──────────────────────────────────────────
socks, bolts = [], []
for i, (yaw, pitch) in enumerate(SPINES):
    d = out(yaw, pitch)
    if pitch < -0.5 and abs(math.atan2(math.sin(yaw), math.cos(yaw))) < 0.7:
        continue      # (where the lamp is; its bone stays)
    side = 5 if LIGHT else 8
    rows, tg = [], []
    for s, r in ((0.0, 0.080), (0.42, 0.060)) if LIGHT else ((0.0, 0.080), (0.24, 0.079), (0.60, 0.046)):
        rows.append(ring(s * TALL, r, r, segs=side))
        tg += [max(0, (s - 0.14) / 0.86)] * side
    V, F = loft(rows, True, False)
    V.append(Vector((0, TALL, 0)))
    F += [(len(V) - 1 - side + j, len(V) - 1 - side + (j + 1) % side, len(V) - 1) for j in range(side)]
    add(f'spine{i}', f'sp{i}', moved((V, F, tg + [0.0, 1.0]), to(d)), red(d, 0), cut=True, sharp=70, hull=1.0 if LIGHT else 0.9)
    q = to(d, d * (R + 0.004))
    turn = Matrix.Rotation(i * 1.3, 4, 'Y')
    socks.append(moved(lathe([(0.142, -0.02), (0.100, 0.028)] if LIGHT else [(0.142, -0.02), (0.130, 0.022), (0.092, 0.030), (0.084, 0.0)], 7 if LIGHT else 10, 0, cap=False), q))
    if not LIGHT:
        bolts += [((q @ turn) @ Vector((math.cos(TAU * j / 4) * 0.112, 0.025, math.sin(TAU * j / 4) * 0.112)), d) for j in range(4)]
add('sockets', 'body', merge(socks), brass('#ffd052', '#e09a22', '#8a4c0c', seed=7, wear=0.6), cut=True, hub=(0, 0, 0), sharp=30, outline=False)
if bolts:
    add('sockbolts', 'body', dots(bolts, 0.012, 4), gold(-0.9, 0.9), hub=(0, 0, 0), outline=False)

# ── The crown ───────────────────────────────────────────────────────────────
CR = AT['crown']
tilt = Matrix.Rotation(-0.05, 4, 'X')
add('circlet', 'crown', moved(lathe([(0.330, 0.0), (0.405, 0.0), (0.428, 0.020), (0.428, 0.092), (0.402, 0.118), (0.325, 0.118), (0.318, 0.06)], 16 if LIGHT else 24, 0, cap=False), tilt), gold(-0.02, 0.14), cut=LIGHT, hub=(0, 0.06, 0), sharp=36, hull=0.6)
P[-1].hub = Vector((0, -0.6, 0))
spikes, gems, bez = [], [], []
for k in range(7):
    a = k / 7 * TAU
    tall = 0.64 if k == 0 else 0.46
    d = Vector((math.sin(a) * 0.30, 1, math.cos(a) * 0.30)).normalized()
    b = tilt @ Vector((math.sin(a) * 0.365, 0.105, math.cos(a) * 0.365))
    side = 5 if LIGHT else 8
    rows, tg = [], []
    for s, r in ((-0.05, 0.080), (0.40, 0.048)) if LIGHT else ((-0.05, 0.086), (0.09, 0.086), (0.10, 0.066), (0.55, 0.036)):
        rows.append(ring(s * tall, r, r, segs=side))
        tg += [max(0, s)] * side
    V, F = loft(rows, True, False)
    V.append(Vector((0, tall, 0)))
    F += [(len(V) - 1 - side + j, len(V) - 1 - side + (j + 1) % side, len(V) - 1) for j in range(side)]
    spikes.append(moved((V, F, tg + [0.0, 1.0]), to(d, b)))
    a += math.pi / 7
    g = Vector((math.sin(a), 0.42, math.cos(a))).normalized()
    p = tilt @ Vector((math.sin(a) * 0.418, 0.078, math.cos(a) * 0.418))
    bez.append(disc([(0.088, -0.03), (0.084, 0.020), (0.062, 0.026)], 8, g, p))
    V, F = ellipsoid(0.066, 0.056, 0.066, 7 if LIGHT else 10, 4 if LIGHT else 7)
    gems.append(moved((V, F), to(g, p + g * 0.012)))
S = [(0, '#c87a10'), (0.12, '#ffb41e'), (0.5, '#ffdc50'), (0.9, '#fff6b8'), (1, '#ffffff')]
add('spikes', 'crown', merge(spikes), lambda v, n, tag, ao, curv: mix(mix(ramp(S, tag), rgb('#fff6c0'), max(0, n.dot(Vector((-0.5, 0.4, 0.77))) - 0.45) * 1.1), rgb('#9a5a0a'), max(0, -n.dot(Vector((-0.5, 0.4, 0.77)))) * 0.4 + (1 - ao) * 0.5), cut=True, sharp=50, hull=0.9)
if not LIGHT:
    add('bezels', 'crown', merge(bez), gold(-0.02, 0.14), cut=True, hub=(0, -0.2, 0), sharp=30, outline=False)
add('gems', 'crown', merge(gems), lambda v, n, tag, ao, curv: mix(mix(rgb('#1c7fd0'), rgb('#6fe0ff'), 0.5 + 0.6 * n.y), rgb('#ffffff'), max(0, n.dot(Vector((-0.35, 0.8, 0.5))) - 0.80) * 5), cut=LIGHT, glow=True, outline=False)

# ── Fins and tail ───────────────────────────────────────────────────────────
for sd, t in ((-1, 'L'), (1, 'R')):
    o = AT[f'fin{t}']
    d = Vector((sd, -0.05, -0.05)).normalized()
    p = d * (R + 0.002)
    add(f'hub{t}', 'body', disc([(0.190, -0.05), (0.190, 0.022), (0.166, 0.044), (0.106, 0.044), (0.098, 0.0)], 14 if LIGHT else 18, d, p), steel(-0.25, 0.15), cut=True, hub=p - d * 0.3, sharp=32, hull=0.7)
    m = to(d, p + d * 0.036)
    add(f'hubdots{t}', 'body', dots([(m @ Vector((math.cos(TAU * j / 6) * 0.136, 0.006, math.sin(TAU * j / 6) * 0.136)), d) for j in range(6)], 0.015, 5), steel(-0.25, 0.15), cut=True, hub=(0, 0, 0), outline=False)
    add(f'pin{t}', f'fin{t}', disc([(0.092, -0.02), (0.092, 0.075), (0.072, 0.098), (0.034, 0.185), (0.0, 0.200)], 10, (sd, 0, 0), (sd * 0.01, 0, 0)), gold(-0.09, 0.10), cut=True, hub=(-sd * 0.2, 0, 0), sharp=36, hull=0.8)
    add(f'fan{t}', f'fin{t}', fan(((0.05, 0.0), (0.05, 1.0)) if LIGHT else ((0.05, 0.0), (0.05, 0.55), (0.05, 1.0)), 5 if LIGHT else 6, -0.92, 0.92, lambda s: 0.50 - 0.09 * abs(s * 2 - 1) ** 2, sd * 0.090), web(0.85), cut=LIGHT, sharp=50, hull=0.8)
d = Vector((0, 0.02, -1)).normalized()
add('hubT', 'body', disc([(0.180, -0.05), (0.180, 0.022), (0.156, 0.044), (0.094, 0.044), (0.086, 0.0)], 14 if LIGHT else 18, d, d * (R + 0.002)), steel(-0.16, 0.2), cut=True, hub=d * 0.6, sharp=32, hull=0.7)
add('stem', 'tail', disc([(0.082, -0.04), (0.082, 0.100), (0.064, 0.130), (0.0, 0.140)], 10, (0, 0, -1), (0, 0, 0)), gold(-0.08, 0.08), cut=True, hub=(0, 0, 0.2), sharp=36, hull=0.8)
add('tailfan', 'tail', fan(((0.09, 0.0), (0.09, 1.0)) if LIGHT else ((0.09, 0.0), (0.09, 0.45), (0.09, 1.0)), 6 if LIGHT else 8, -1.12, 1.12, lambda s: 0.66 - 0.10 * (1 - abs(s * 2 - 1)) ** 2 - 0.08 * abs(s * 2 - 1) ** 4, 0.0, 0.022), web(1.1), cut=LIGHT, sharp=50, hull=0.8)

# ── Her little ones ─────────────────────────────────────────────────────────
r, T3 = 0.22, 3 if LIGHT else 5      # (T3: a thorn's sides)


def young(v, n, tag, ao, curv):
    c = brass(y0=-0.24, y1=0.22, wear=0.7, seed=3)(v, n, 0.5, ao, 0)
    k = max(0, min(1, (-0.055 - v.y + 0.02 * math.sin(math.atan2(v.x, v.z) * 7)) * 26))
    c = mix(c, rgb('#f8e6b8'), k)
    return c


for k in range(3):
    b = f'esc{k}'
    V, F = ellipsoid(r, r * 0.96, r, 11 if LIGHT else 16, 7 if LIGHT else 11)
    add(f'e{k}ball', b, (V, F), young, cut=True, sharp=80, hull=0.8)
    ts, fs = [], []
    for yaw, pitch in ((0.0, 1.25), (1.0, 0.72), (-1.0, 0.72), (2.2, 0.75), (-2.2, 0.75), (1.35, 0.05), (-1.35, 0.05), (2.45, 0.05), (-2.45, 0.05), (0.75, -0.70), (-0.75, -0.70), (2.3, -0.70), (-2.3, -0.70)):
        d = out(yaw, pitch)
        V, F = loft([ring(0, 0.029, 0.029, segs=T3)], False, False)
        ts.append(moved((V + [Vector((0, 0.115, 0))], [(j, (j + 1) % T3, T3) for j in range(T3)], [0.25] * T3 + [1.0]), to(d, d * (r - 0.014))))
    add(f'e{k}thorn', b, merge(ts), red(None, 0), cut=True, hub=(0, 0, 0), sharp=70, hull=1.0)
    for sd, t in ((-1, 'L'), (1, 'R')):
        c = Vector((sd * 0.088, 0.062, 0.165))
        V, F = ellipsoid(0.066, 0.066, 0.066, 8 if LIGHT else 12, 6 if LIGHT else 8)
        add(f'e{k}eye{t}', b, ([v + c for v in V], F), lambda v, n, tag, ao, curv: mix(rgb('#b9c4d6'), rgb('#ffffff'), 0.6 + n.y * 0.5 + n.z * 0.3), cut=True, sharp=80, hull=0.7)
        look = Vector((sd * 0.10, -0.02, 1)).normalized()
        V, F = loft([ring(math.cos(a) * 0.0675, math.sin(a) * 0.0675, math.sin(a) * 0.0675, segs=9) for a in (0.62, 0.30)], True, True)
        V[-1], V[-2] = Vector((0, 0.0675, 0)), Vector((0, 0.045, 0))
        add(f'e{k}iris{t}', b, moved((V, F), to(look, c)), flat('#10141f'), cut=True, sharp=80, outline=False)
        g = (look + Vector((-0.30, 0.36, 0))).normalized()
        if not LIGHT:
            add(f'e{k}glint{t}', b, moved(ellipsoid(0.014, 0.006, 0.012, 5, 4), to(g, c + g * 0.0665)), flat('#ffffff'), cut=True, glow=True, outline=False)
        add(f'e{k}fin{t}', b, moved(fan(((0.035, 0.0), (0.035, 1.0)), 3, -0.75, 0.75, lambda s: 0.15, 0, 0.012), trs((sd * 0.205, -0.01, -0.03), (0, -sd * 0.55, 0))), web(0.3), cut=True, sharp=50, hull=0.4)
    V, F = [], []
    N, M = (8, 4) if LIGHT else (10, 5)
    for i in range(N):
        a = TAU * i / N
        o = Vector((math.cos(a), math.sin(a), 0))
        V += [Vector((0, -0.040, 0.212)) + o * (0.030 + math.cos(TAU * j / M) * 0.0165) + Vector((0, 0, math.sin(TAU * j / M) * 0.0165)) for j in range(M)]
    F = [(i * M + j, i * M + (j + 1) % M, ((i + 1) % N) * M + (j + 1) % M, ((i + 1) % N) * M + j) for i in range(N) for j in range(M)]
    add(f'e{k}lips', b, (V, F), coral, cut=True, sharp=80, outline=False)
    add(f'e{k}mouth', b, moved(ellipsoid(0.028, 0.006, 0.028, 8, 4), trs((0, -0.040, 0.216), (math.pi / 2, 0, 0))), flat('#2a0a10'), cut=True, outline=False)
    add(f'e{k}tail', b, moved(fan(((0.035, 0.0), (0.035, 1.0)), 4, -0.85, 0.85, lambda s: 0.17, 0, 0.012), trs((0, 0.01, -0.205))), web(0.32), cut=True, sharp=50, hull=0.4)

finish(P, BONES, 'PufferMatriarch', lambda b: b if b[:3] == 'esc' else 'body')
WHOLE = '^(' + '|'.join(CUT) + r')(\.\d+)?$'

# ── What is ever seen of it: all round her (she hangs in the air, and rolls) ─


def as_posed(swell=0.0, pucker=0.0, jet=0.0, flap=0.0, wag=0.0):
    M = {'root': Matrix.Identity(4), 'body': trs(s=(1 + 0.5 * swell,) * 3)}
    B = M['body']
    M['crown'] = B @ Matrix.Translation(AT['crown'])
    k = 1 - 0.35 * pucker + 0.6 * jet
    M['lips'] = B @ trs(AT['lips'] + Vector((0, 0, 0.12 * pucker)), (0, 0, 0), (k, k, 1 + 1.2 * pucker))
    M['finL'] = B @ trs(AT['finL'], (0, 0.3 + flap, 0))
    M['finR'] = B @ trs(AT['finR'], (0, -0.3 - flap, 0))
    M['tail'] = B @ trs(AT['tail'], (0, wag, 0))
    for i in range(len(SPINES)):
        M[f'sp{i}'] = B @ trs(AT[f'sp{i}'], (0, 0, 0), (1 + 0.35 * swell,) * 3)
    for q in range(3):
        M[f'esc{q}'] = Matrix.Translation(AT[f'esc{q}'] * 1.5)
    return {n: M[n] @ Matrix.Translation(-AT[n]) for n in M}


SEEN = [as_posed(), as_posed(1, 0, 0, 0.8, 0.35), as_posed(0, 1, 0, -0.5, -0.35), as_posed(0, 0, 1.2, 0.4)]
UNDER, LOW = -90.0, -9.0
