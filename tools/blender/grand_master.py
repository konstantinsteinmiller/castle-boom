"""
The Grand Master Bot, the last boss (roadmap #3d-grandmaster-bot), sculpted
after promotion/hero/grand-master-bot.jpeg: ten Masters locked into one giant.
Drill and Tide are its legs, the Scrapper its barrel with the Prism Cannon in
it, Volt and Magnet its shoulders, Blaze and Frost its arms, Neon its head, Gale
and Rotor its wings.

Written in the GIANT'S OWN frame and metres (src/game/sim/grandMaster.ts: it is
9 m tall and faces +z; L is x < 0), whatever the bone. The kit's tolerances suit
a figure of two metres: it is built at 1 / K, and `export_sculpt.py` (SCALE)
makes it large again. Skeleton: figureBones.ts GM_BONES.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/grand_master.py').read(), 'gm', 'exec'), {'KIT': r'<repo>/tools/blender'})
It builds the scene "GrandMaster" and leaves ORDER, THICK, EXTRA, SCALE and SEEN.
"""
import sys
import ast
import importlib
import math
import random
from types import SimpleNamespace
sys.path.insert(0, KIT) if KIT not in sys.path else None  # noqa: F821
import sculpt_kit
importlib.reload(sculpt_kit)
import master_parts
importlib.reload(master_parts)
from mathutils import noise  # noqa: E402
from sculpt_kit import *  # noqa: E402,F403
from master_parts import coat, merge, moved, foot_cut, box, crystal, ice, rivets, bow, tube, tube_on, hoop, spline, path  # noqa: E402


def borrow(script, *names):
    """A few functions and constants out of another figure's script, without building that figure."""
    tree = ast.parse(open(f'{KIT}/{script}.py', encoding='utf8').read())  # noqa: F821
    at = lambda n: [n.name] if isinstance(n, ast.FunctionDef) else [t.id for t in n.targets if isinstance(t, ast.Name)] if isinstance(n, ast.Assign) else []  # noqa: E731
    tree.body = [n for n in tree.body if any(q in names for q in at(n))]
    g = {**vars(sculpt_kit), **vars(master_parts), 'noise': noise, 'random': random}
    exec(compile(tree, script, 'exec'), g)
    return SimpleNamespace(**{n: g[n] for n in names})


DR = borrow('drill_master', 'drill', 'bit_paint')
TI = borrow('tide_master', 'lens', 'finpaint', 'coral', 'CORAL', 'branch')
VO = borrow('volt_master', 'BOLT', 'bolt', 'lit')
MA = borrow('magnet_master', 'bar')
NE = borrow('neon_master', 'PINK', 'VIOLET', 'lit')

K = SCALE = 5.0
THICK = 0.0115
FINE = 'helm|brow|jaw|iris|gem'
WHOLE = '^(bore|propblades)'  # (the light version keeps all of these)
UNDER, LOW = -58.0, 0.02      # Flux stands at its feet, and it flies
X = 1.6                       # its feet, either side

# ── Skeleton (figureBones.ts GM_BONES), in metres ───────────────────────────
JOINTS = {'footL': (-X, 0, 0), 'footR': (X, 0, 0), 'body': (0, 3.5, 0), 'armL': (-2.9, 6.3, 0), 'armR': (2.9, 6.3, 0), 'head': (0, 6.85, 0)}
SPAR = (0.42, 3.2, -0.2, 2.6)
HINGE = (1.5, 6.0, -2.15)
HIP = (1.32, 3.12, 0.0)


def on_spar(d):
    a, l, b, _ = SPAR
    p, q = min(d, l), max(0, d - l)
    return Vector((math.cos(a) * p + math.cos(b) * q, math.sin(a) * p + math.sin(b) * q, 0))


BONES = [('giant', None, (0, 0, 0))]
for n, p in JOINTS.items():
    BONES += [(f'{n}Part', 'giant', (0, 0, 0)), (n, f'{n}Part', p)]
BONES.append(('wings', 'bodyPart', (0, 0, 0)))
for s, t in ((-1, 'L'), (1, 'R')):
    BONES.append((f'wing{t}', 'wings', (s * HINGE[0], HINGE[1], HINGE[2])))
    BONES += [(f'feather{t}{k}', f'wing{t}', (s * on_spar(0.9 + 1.1 * k).x, on_spar(0.9 + 1.1 * k).y, 0)) for k in range(5)]
for s, t in ((-1, 'L'), (1, 'R')):
    BONES.append((f'thigh{t}', f'foot{t}Part', (s * HIP[0], HIP[1], HIP[2])))
SKELETON = len(BONES)
# Two that never stop: Gale's fan and Rotor's propeller, low on its back
FAN, PROP = Vector((-1.2, 4.42, -1.36)), Vector((1.2, 4.42, -1.42))
SPUN = [('fan', FAN, -4.0), ('prop', PROP, 5.0)]
ABS = {}
for n, q, p in BONES:
    ABS[n] = Vector(p) + (ABS[q] if q else Vector())
EXTRA = {'height': [9.0], 'light': [1.3, 1.28, 1.26], 'spin': [], 'arcs': [], 'fires': []}
for n, p, rate in SPUN:
    q = p - ABS['body']
    BONES.append((n, 'body', tuple(q)))
    ABS[n] = p
    EXTRA['spin'] += [[b[0] for b in BONES].index('body'), *(round(x, 4) for x in q), 0, 0, 1, rate]
ORDER = [b[0] for b in BONES]
P = []


def add(name, bone, geo, paint, **k):
    k.setdefault('sharp', 38)
    k.setdefault('hull', 0.75)
    k.setdefault('thin', 0.0028)
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for s, t in ((-1, 'L'), (1, 'R')):
        fn(s, t)


# ── Paint ───────────────────────────────────────────────────────────────────

SUN = Vector((-0.45, 0.62, 0.64)).normalized()


def sheen(base, light, k=0.6, at=0.74):
    W = rgb(light)

    def f(v, n, tag, ao, curv):
        return mix(base(v, n, tag, ao, curv), W, k * max(0, min(1, (n.dot(SUN) - at) * 4.5)) * ao)
    return f


def flat(c):
    q = rgb(c)
    return lambda v, n, tag, ao, curv: q


def worn(base, amount, scale=0.95, seed=1):
    """Rust eating through a coat, more of it in the corners."""
    R0, R1 = rgb('#a3501f'), rgb('#6d2f16')

    def f(v, n, tag, ao, curv):
        c = base(v, n, tag, ao, curv)
        q = v * scale + Vector((seed * 3.7, seed * 1.3, -seed * 2.1))
        k = noise.noise(q) + 0.6 * noise.noise(q * 2.6) + (1 - ao) * 0.45 - (0.72 - amount)
        return mix(c, mix(R0, R1, noise.noise(q * 1.7) + 0.4), min(1, k / 0.14) * 0.8) if k > 0 else c
    return f


def ochre(y0, y1, amount=0.36, seed=1):
    return worn(sheen(coat('#ffc63c', '#e8930f', '#8f480c', y0, y1, edge='#ffe890', edge_k=0.5, crease='#260f08', ao_k=0.85), '#ffeca0', 0.4), amount, 0.95, seed)


def steel(y0, y1, amount=0.0, seed=2):
    b = sheen(coat('#8d92a0', '#5d6373', '#2f3342', y0, y1, edge='#dfe4ee', edge_k=0.6, crease='#100e18'), '#f4f7ff', 0.4)
    return worn(b, amount, 1.1, seed) if amount else b


def iron(y0, y1):
    return coat('#6a6f82', '#454a5b', '#262a38', y0, y1, edge='#a2abc2', edge_k=0.5, crease='#0e0d16')


def umber(y0, y1, amount=0.2, seed=3):
    return worn(sheen(coat('#7c6a62', '#53443e', '#29201f', y0, y1, edge='#cbbcb2', edge_k=0.55, crease='#120c0c'), '#d8ccc4', 0.35), amount, 1.2, seed)


def brown(y0, y1):
    return worn(sheen(coat('#99623c', '#703f26', '#3a2015', y0, y1, edge='#dfae84', edge_k=0.55, crease='#1c0e08'), '#f0c49a', 0.35), 0.15, 1.2, 6)


def gold(y0, y1):
    return sheen(coat('#ffd45a', '#e2a02a', '#8e5312', y0, y1, edge='#fff5c4', edge_k=0.6, crease='#3e2008'), '#fffbe0', 0.65, 0.66)


def navy(y0, y1):
    return sheen(coat('#3f7ed0', '#1f549e', '#0f2c62', y0, y1, edge='#9fd0ff', edge_k=0.5, crease='#071432'), '#a8d8ff', 0.45)


def teal(y0, y1):
    return sheen(coat('#4fb9c6', '#2b8a9c', '#124a5a', y0, y1, edge='#bff4f4', edge_k=0.5, crease='#06222c'), '#d2fbff', 0.4)


def violet(y0, y1):
    return sheen(coat('#b06ce8', '#8442bd', '#46207a', y0, y1, edge='#e8c8ff', edge_k=0.6, crease='#1c0a3a'), '#f2dcff', 0.5)


def cobalt(y0, y1):
    return sheen(coat('#4c8cf4', '#2460c8', '#12327a', y0, y1, edge='#b4d8ff', edge_k=0.5, crease='#0a1a44'), '#c4e0ff', 0.45)


def red(y0, y1):
    return sheen(coat('#ff6040', '#db2f22', '#84121a', y0, y1, edge='#ffc09a', edge_k=0.5, crease='#360608'), '#ffc8a8', 0.45)


def frostblue(y0, y1):
    return sheen(coat('#5cb0ff', '#2a78e0', '#143f94', y0, y1, edge='#d4f0ff', edge_k=0.5, crease='#0a1f54'), '#d8f0ff', 0.5)


def rime(y0, y1):
    return sheen(coat('#ffffff', '#c6e8fb', '#7ab4e0', y0, y1, edge='#ffffff', edge_k=0.6, crease='#24508c'), '#ffffff', 0.6)


def night(y0, y1):
    """Neon's lacquer: near black, violet where it turns away, the street in it."""
    b = sheen(coat('#6a5a92', '#392f58', '#171226', y0, y1, edge='#c8b6f4', edge_k=0.6, crease='#07050e'), '#cdbcf6', 0.5, 0.78)
    A = rgb('#ff3fd2')
    return lambda v, n, tag, ao, curv: mix(b(v, n, tag, ao, curv), A, 0.16 * max(0, abs(n.x) - 0.6) * 2.5 * ao)


BLACK = coat('#4a4c5a', '#2c2e3a', '#15161e', -99, 99, edge='#7c8296', edge_k=0.4, crease='#08080c')
STUD = sheen(coat('#d8dce6', '#9aa0b0', '#565c6e', -99, 99, edge='#ffffff', edge_k=0.5), '#ffffff', 0.6, 0.5)
FIRE = [(0, '#fff3a0'), (0.35, '#ffc531'), (0.7, '#ff7a1c'), (1, '#d8330f')]


def ember(cx, cy, w, h):
    """A slit with a furnace behind it: hottest in its middle."""
    return lambda v, n, tag, ao, curv: ramp(FIRE, min(1, math.hypot((v.x - cx) / w, (v.y - cy) / h)))


# ── Shapes ──────────────────────────────────────────────────────────────────

def aim(a, b):
    """Stands what is made along +y on a, its top toward b."""
    a, b = Vector(a), Vector(b)
    return Matrix.Translation(a) @ Vector((0, 1, 0)).rotation_difference((b - a).normalized()).to_matrix().to_4x4()


def pin(name, bone, p, n, r, h, paint, slot=0.4, segs=14):
    """A joint's cap: a bevelled disc with a slot for the screwdriver."""
    m = aim(p, Vector(p) + Vector(n))
    add(name, bone, lathe([(0.0, -0.05), (r, -0.05), (r, h * 0.62), (r * 0.84, h), (r * 0.70, h), (r * 0.64, h * 0.72), (0.0, h * 0.72)], segs, 0), paint, sharp=40).xf(m)
    add(f'{name}slot', bone, rbox(r * 1.12, 0.05, r * 0.22, 0.01, 1), flat('#17171f'), outline=False).xf(m @ trs((0, h * 0.72, 0), (0, slot, 0)))


def studs(name, bone, spots, r=0.07, paint=STUD):
    add(name, bone, rivets(spots, r), paint, outline=False, sharp=80)


def slab(rows, segs=16, n=3.4):
    """rows (y, rx, rz, x middle, z middle), low to high."""
    return loft([ring(y, rx, rz, cz, n, segs, cx) for y, rx, rz, cx, cz in rows])


def surf(piece, fallback=0.0):
    return onto(piece, far=8.0, fallback=fallback)


def mirror(o):
    return list(o) + [(-q[0], *q[1:]) for q in o[::-1] if abs(q[0]) > 1e-6]


def shifted(o, dx, dy=0.0, s=1):
    return [(dx + s * q[0], dy + q[1], *q[2:]) for q in o]


def lay(name, bone, o, on, paint, h=0.10, depth=0.10, bevel=0.035, grid=0.42, seg=0.36, **k):
    return add(name, bone, plate(curve(o, seg), on, h=h, depth=depth, bevel=bevel, grid=grid), paint, **k)


# ── The legs ────────────────────────────────────────────────────────────────

def hip_ball(s, t):
    b = f'thigh{t}'
    add(f'hipball{t}', b, lathe([(0.0, -0.40), (0.36, -0.40), (0.42, -0.30), (0.36, -0.20), (0.44, -0.10), (0.44, 0.10), (0.36, 0.20), (0.42, 0.30), (0.36, 0.40), (0.0, 0.40)], 16, 0), iron(2.7, 3.6), hull=0.6).xf(aim((s * HIP[0], HIP[1], 0), (s * 9, HIP[1], 0)) )
    pin(f'hippin{t}', b, (s * (HIP[0] + 0.40), HIP[1], 0), (s, 0, 0), 0.32, 0.12, steel(2.8, 3.5))


both(hip_ball)


def knee(s, t, paint):
    b = f'foot{t}'
    x = s * X
    add(f'kneedrum{t}', b, lathe([(0.0, -0.66), (0.32, -0.66), (0.32, 0.66), (0.0, 0.66)], 14, 0), BLACK, outline=False).xf(aim((x, 2.30, -0.02), (x + 1, 2.30, -0.02)))
    for q in (-1, 1):
        pin(f'kneepin{t}{q}', b, (x + q * 0.62, 2.30, -0.02), (q, 0, 0), 0.34, 0.14, paint, 0.5 * q)
    # Two rods up its back
    for q in (-1, 1):
        add(f'rod{t}{q}', b, lathe([(0.0, 0.0), (0.085, 0.0), (0.085, 0.75), (0.145, 0.78), (0.145, 1.35), (0.0, 1.35)], 9, 0), steel(0.8, 2.2), hull=0.5).xf(aim((x + q * 0.40, 0.70, -0.74), (x + q * 0.36, 2.2, -0.56)))


both(lambda s, t: knee(s, t, steel(1.9, 2.7) if s < 0 else gold(1.9, 2.7)))

# L: the Drill Master's
TH = add('thighL', 'thighL', slab([(2.38, 0.40, 0.42, -1.57, 0.0), (2.50, 0.50, 0.50, -1.55, 0.02), (2.95, 0.52, 0.52, -1.44, 0.03), (3.16, 0.44, 0.46, -1.38, 0.02), (3.24, 0.30, 0.34, -1.36, 0.0)], 14), brown(2.3, 3.3), sharp=50)
f = surf(TH, 0.4)
lay('thighplateL', 'thighL', [(-1.93, 2.56), (-1.24, 2.56), (-1.10, 3.02), (-1.74, 3.08)], f, ochre(2.4, 3.2, 0.3, 4), h=0.08)
for i, x in enumerate((-1.86, -1.56, -1.26)):
    lay(f'thighbar{i}', 'thighL', [(x, 2.60 + 0.02 * i), (x + 0.17, 2.60 + 0.02 * i), (x + (0.36 if i < 2 else 0.17), 3.0), (x + (0.19 if i < 2 else 0.06), 3.0)], f, flat('#26232a'), h=0.105, depth=-0.06, bevel=0.01, grid=0, outline=False)

SL = add('shinL', 'footL', slab([(0.86, 0.60, 0.60, -X, -0.02), (1.05, 0.68, 0.68, -X, 0.02), (1.60, 0.62, 0.62, -X, 0.03), (2.00, 0.54, 0.54, -X, 0.02), (2.16, 0.42, 0.42, -X, 0.0)], 18), ochre(0.9, 2.2, 0.34, 2), sharp=50, hull=0.6)
f = surf(SL, 0.5)
for i, y in enumerate((1.16, 1.46, 1.76)):
    for q in (-1, 1):
        w = 0.60 - 0.03 * i
        lay(f'chevron{i}{"o" if q < 0 else "i"}', 'footL', shifted([(0.0, y - 0.14), (w, y + 0.12), (w, y + 0.27), (0.0, y + 0.02)], -X, 0, q), f, flat('#26232a'), h=0.030, depth=0.02, bevel=0.006, grid=0, seg=0.2, outline=False)
add('calfL', 'footL', rbox(0.98, 1.05, 0.40, 0.08, 1), brown(0.9, 2.1), hull=0.9).xf(trs((-X, 1.50, -0.56), (0.05, 0, 0)))
# The knee guard: a steel shield, a small drill out of it
o = [(0.0, 2.92), (0.40, 2.80), (0.60, 2.44), (0.50, 2.06), (0.0, 1.76)]
guard = lambda x0: (lambda x, y: 0.62 - 0.45 * (x - x0) ** 2 - 0.30 * (y - 2.32) ** 2)  # noqa: E731
GL = guard(-X)
lay('kneeguardL', 'footL', shifted(mirror(o), -X), GL, steel(1.9, 2.8, 0.15, 5), h=0.12, depth=0.24, bevel=0.05, grid=0.34)
studs('kneestudsL', 'footL', [((-X + x, y, GL(-X + x, y) + 0.12), (x, 0, 1)) for x, y in ((0.0, 2.76), (-0.42, 2.54), (0.42, 2.54), (-0.34, 2.08), (0.34, 2.08))], 0.065)
m = aim((-X, 2.38, 0.70), (-X, 2.50, 1.7))
add('kneecollarL', 'footL', lathe([(0.0, -0.06), (0.34, -0.06), (0.34, 0.08), (0.28, 0.12), (0.0, 0.12)], 14, 0), iron(2.0, 2.8)).xf(m)
add('kneedrill', 'footL', DR.drill(0.10, 0.82, 0.27, 0.01, 3.0, seg=12, depth=0.09), (lambda q: lambda v, n, tag, ao, curv: q(v, n, tag, ao, curv))(DR.bit_paint(0, 1)), sharp=32, hull=0.8).xf(m)
# A steel gaiter over the boot, wheels at its ankle
add('gaiterL', 'footL', lathe([(0.60, -0.20), (0.84, -0.22), (0.90, -0.13), (0.86, 0.10), (0.78, 0.16), (0.60, 0.16)], 20, 0, n=2.8, cap=False), steel(0.7, 1.3, 0.2, 7), hull=0.7).xf(trs((-X, 1.00, 0.02), (0.22, 0, 0)))
m = trs((-X, 1.00, 0.02), (0.22, 0, 0))
studs('gaiterstudsL', 'footL', [(m @ (Vector((math.sin(a), 0, math.cos(a))) * 0.885 / (abs(math.sin(a)) ** 2.8 + abs(math.cos(a)) ** 2.8) ** (1 / 2.8) + Vector((0, -0.02, 0))), m.to_3x3() @ Vector((math.sin(a), 0.1, math.cos(a)))) for a in (-1.2, -0.72, -0.24, 0.24, 0.72, 1.2)], 0.075)


def ankle(s, t, paint):
    for q in (-1, 1):
        pin(f'anklepin{t}{q}', f'foot{t}', (s * X + q * 0.72, 0.74, -0.22), (q, 0, 0), 0.32, 0.15, paint, 0.7 * q)


both(lambda s, t: ankle(s, t, steel(0.4, 1.1) if s < 0 else gold(0.4, 1.1)))


def boot(name, x, rows, bot=0.10, n=2.8, segs=16):
    return loft([[(x + p[0], p[1], p[2]) for p in foot_cut(z, rx, top, bot, 0, n, segs)] for z, rx, top in rows])


add('bootL', 'footL', boot('bootL', -X, [(-0.98, 0.42, 0.62), (-0.86, 0.60, 0.80), (-0.40, 0.70, 1.02), (0.20, 0.74, 1.10), (0.62, 0.72, 1.08), (0.86, 0.64, 1.02), (0.94, 0.52, 0.94)]), ochre(0.1, 1.1, 0.34, 8), sharp=50)
SOLE = [(0.62, -0.95), (0.82, -0.55), (0.84, 0.30), (0.78, 0.90), (0.50, 1.02)]
solo = lambda x0: loft([[(x0 + x, y, z) for x, z in SOLE + [(-a, b) for a, b in SOLE[::-1]]] for y in (0.0, 0.17)])  # noqa: E731
add('soleL', 'footL', solo(-X), umber(0.0, 0.4, 0.25, 9), sharp=30, hull=1)
add('heelL', 'footL', rbox(0.95, 0.44, 0.34, 0.06, 1), umber(0.0, 0.7, 0.3, 10), hull=1).xf(T0 := trs((-X, 0.36, -1.0)))
add('spurL', 'footL', crystal((-X, 0.36, -1.12), (0, -0.16, -1), 0.42, 0.17, sides=6, seed=2), steel(0.1, 0.6), sharp=20, hull=1)
TOE = Vector((-X, 0.63, 0.90))
m = aim(TOE, TOE + Vector((0, -0.13, 1.35)))
add('toecollar', 'footL', lathe([(0.0, -0.14), (0.55, -0.14), (0.62, -0.06), (0.62, 0.08), (0.53, 0.14), (0.0, 0.14)], 20, 0), ochre(0.0, 1.2, 0.3, 11)).xf(m)
bit = DR.bit_paint(0, 1)
add('toedrill', 'footL', DR.drill(0.10, 1.36, 0.53, 0.012, 4.4, seg=16, depth=0.17), bit, sharp=32, hull=0.85).xf(m)


def claw(name, x, z, turn):
    add(f'{name}block', 'footL', rbox(0.34, 0.42, 0.46, 0.06, 1), steel(0.0, 0.6, 0.2, 12), hull=1).xf(trs((x, 0.34, z), (0, turn, 0)))
    d = trs((x, 0.36, z), (0, turn, 0))
    V, F = loft([[d @ Vector((a, b + dy, c)) for a, b in ((0.15 * k, 0.16 * k), (-0.15 * k, 0.16 * k), (-0.17 * k, -0.12 * k), (0.17 * k, -0.12 * k))] for c, k, dy in ((0.16, 1.0, 0.0), (0.42, 0.86, 0.0), (0.64, 0.52, -0.11), (0.82, 0.06, -0.27))])
    add(name, 'footL', (V, F), steel(0.0, 0.55), sharp=24, hull=1)


claw('clawo', -X - 0.72, 0.66, -0.16)
claw('clawi', -X + 0.72, 0.66, 0.16)

# R: the Tide Master's
TH = add('thighR', 'thighR', slab([(2.38, 0.40, 0.42, 1.57, 0.0), (2.50, 0.50, 0.50, 1.55, 0.02), (2.95, 0.52, 0.52, 1.44, 0.03), (3.16, 0.44, 0.46, 1.38, 0.02), (3.24, 0.30, 0.34, 1.36, 0.0)], 14), navy(2.2, 3.3), sharp=50)
f = surf(TH, 0.4)
lay('thighplateR', 'thighR', [(1.24, 2.56), (1.93, 2.56), (1.74, 3.08), (1.10, 3.02)], f, teal(2.4, 3.2), h=0.08)
studs('thighstudsR', 'thighR', [((x, y, f(x, y) + 0.08), (0, 0, 1)) for x, y in ((1.34, 2.66), (1.80, 2.66), (1.68, 2.98), (1.24, 2.94))], 0.045, teal(2.4, 3.2))
SR = add('shinR', 'footR', slab([(0.80, 0.64, 0.64, X, -0.02), (1.05, 0.70, 0.70, X, 0.02), (1.60, 0.62, 0.62, X, 0.03), (2.00, 0.54, 0.54, X, 0.02), (2.16, 0.42, 0.42, X, 0.0)], 18), navy(0.8, 2.3), sharp=50, hull=0.6)
o = [(0.0, 3.06), (0.24, 2.78), (0.62, 2.62), (0.60, 2.14), (0.36, 1.84), (0.24, 1.62), (0.0, 1.32)]
GR = guard(X)
lay('kneeguardR', 'footR', shifted(mirror(o), X), GR, gold(1.6, 3.0), h=0.11, depth=0.24, bevel=0.04, grid=0.40)
o = [(0.0, 2.86), (0.20, 2.64), (0.48, 2.51), (0.46, 2.18), (0.26, 1.92), (0.0, 1.80)]
lay('kneegemR', 'footR', shifted(mirror(o), X), GR, navy(1.9, 2.9), h=0.17, depth=-0.06, bevel=0.035, grid=0.3, outline=False)
studs('kneestudR', 'footR', [((X, 1.70, GR(X, 1.7) + 0.13), (0, 0, 1))], 0.075, gold(1.6, 2.0))
# The gold crown over its boot
CR = [(0.58, -0.16), (0.84, -0.18), (0.88, -0.06), (0.84, 0.06), (0.74, 0.08), (0.58, 0.08)]
m = trs((X, 0.98, 0.02), (0.22, 0, 0))
add('gaiterR', 'footR', lathe(CR, 20, 0, n=2.6, cap=False), gold(0.7, 1.3), hull=0.7).xf(m)
C = []
for i, l in enumerate((0.20, 0.30, 0.44, 0.30, 0.20)):
    a = (i - 2) * 0.48
    d, w = Vector((math.sin(a), 0, math.cos(a))), Vector((math.cos(a), 0, -math.sin(a)))
    c = d * 0.80
    C.append(loft([[c + w * x * q + d * z + Vector((0, y, 0)) for x, z in ((0.17, -0.05), (0.17, 0.06), (-0.17, 0.06), (-0.17, -0.05))] for y, q in ((0.0, 1.0), (l, 0.06))]))
add('crown', 'footR', merge(C), gold(0.9, 1.5), sharp=24, hull=1).xf(m)
BR = add('bootR', 'footR', boot('bootR', X, [(-0.98, 0.42, 0.60), (-0.86, 0.60, 0.78), (-0.40, 0.72, 1.00), (0.25, 0.80, 1.12), (0.75, 0.80, 1.08), (1.10, 0.68, 0.92), (1.32, 0.46, 0.68), (1.40, 0.26, 0.46)], n=2.3, segs=18), navy(0.1, 1.2), sharp=60)
SOLE = [(0.60, -1.01), (0.84, -0.60), (0.92, 0.20), (0.90, 0.85), (0.70, 1.28), (0.34, 1.50)]
add('soleR', 'footR', solo(X), gold(-0.2, 0.3), sharp=30, hull=1)
SOLE = [(q[0] * 0.95, q[1] * 0.95 + 0.01) for q in SOLE]
add('soleupR', 'footR', [[(v[0], v[1] * 0.55 + 0.17, v[2]) for v in solo(X)[0]], solo(X)[1]], gold(0.0, 0.4), sharp=30, outline=False)
studs('solestudsR', 'footR', [((X + s * x, 0.10, z), (s * nx, 0, nz)) for s in (-1, 1) for x, z, nx, nz in ((0.90, 0.10, 1, 0), (0.91, 0.62, 1, 0.1), (0.80, 1.09, 0.9, 0.5), (0.52, 1.40, 0.5, 0.9))], 0.05, gold(0, 0.2))
add('heelR', 'footR', rbox(0.95, 0.44, 0.34, 0.06, 1), gold(0.0, 0.7), hull=1).xf(trs((X, 0.36, -1.0)))
# The porthole: a gold ring, a dome of glass
m = aim((X, 0.70, 1.06), (X, 0.93, 1.96))
add('porthole', 'footR', lathe([(0.0, -0.10), (0.44, -0.10), (0.48, 0.06), (0.47, 0.20), (0.40, 0.25), (0.33, 0.21), (0.32, 0.12), (0.0, 0.12)], 20, 0), gold(0.2, 1.3), sharp=45).xf(m)
V, F = ellipsoid(0.33, 0.17, 0.33, 16, 6)
add('glass', 'footR', (V, F), lambda v, n, tag, ao, curv: mix(ramp([(0, '#d8ffff'), (0.4, '#7fe8f8'), (1, '#1a86b8')], 0.62 - 0.6 * (n.y * 0.7 - n.x * 0.4)), rgb('#ffffff'), max(0, n.dot(SUN) - 0.90) * 9), glow=True, outline=False).xf(m @ trs((0, 0.14, 0)))
for q in (-1, 1):
    add(f'porthinge{q}', 'footR', rbox(0.26, 0.16, 0.17, 0.05, 1), gold(0.2, 1.3), hull=1).xf(m @ trs((q * 0.54, 0.05, 0)))
# A shark's fin on its outside, coral on the inside
FIN = [(0.0, 0.44, -0.46, 0.13), (0.22, 0.36, -0.50, 0.12), (0.46, 0.18, -0.62, 0.095), (0.62, 0.02, -0.60, 0.07), (0.80, -0.22, -0.72, 0.045), (0.96, -0.50, -0.88, 0.02)]
add('fin', 'footR', TI.lens(FIN, 8), TI.finpaint('#2a86c8', '#1f5c9e', '#123a72'), sharp=50, hull=0.9).xf(trs((X + 0.56, 1.42, -0.12), (0, 0, -1.25)))
rows = [TI.branch(*[Vector((-q[0], q[1], q[2])) for q in c[:3]], c[3]) for c in TI.CORAL[:4]]
rows = [(a, [q[::-1] for q in b], c) for a, b, c in rows]
add('coral', 'footR', merge(rows), TI.coral, hull=0.42).xf(trs((X - 0.62, 0.62, -0.02), (0, 0, 0.45), (4.3, 4.3, 4.3)))

# ── The barrel (the Scrapper's) ─────────────────────────────────────────────
B = [(3.98, 1.05, 0.88), (4.08, 1.38, 1.08), (4.36, 1.80, 1.28), (4.80, 2.08, 1.41), (5.30, 2.20, 1.46), (5.80, 2.16, 1.42), (6.24, 1.96, 1.30), (6.56, 1.62, 1.12), (6.74, 1.28, 0.94)]
SEAM = 5.36


def barrel():
    """The hull, a dark groove run round it (tag 1)."""
    fine = spline(B, 12)

    def at(y):
        for a, b in zip(fine, fine[1:]):
            if y <= b[0]:
                k = (y - a[0]) / max(1e-6, b[0] - a[0])
                return tuple(p + (q - p) * k for p, q in zip(a, b))
        return fine[-1]
    R, T = [], []
    for y in sorted([b[0] for b in B if abs(b[0] - SEAM) > 0.1] + [SEAM + d for d in (-0.035, 0.0, 0.035)]):
        _, rx, rz = at(y)
        deep = abs(y - SEAM) < 0.01
        R.append(ring(y, rx - 0.05 * deep, rz - 0.05 * deep, 0, 2.3, 30))
        T += [1.0 if deep else 0.0] * 30
    V, F = loft(R)
    return V, F, T + [0.0, 0.0]


HULL = ochre(4.0, 6.8, 0.38, 5)
add('barrel', 'body', barrel(), lambda v, n, tag, ao, curv: rgb('#3a1c10') if tag > 0.5 else HULL(v, n, 0, ao, curv), sharp=60, hull=0.6)
SKIN = Piece('skin', 'body', *loft([ring(y, rx, rz, 0, 2.3, 96) for y, rx, rz in spline(B, 5)]), None)
TREE = SKIN.bvh()
front = surf(SKIN, 0.6)


def skin(deg, y):
    a = math.radians(deg)
    d = Vector((math.sin(a), 0, math.cos(a)))
    p, n, *_ = TREE.ray_cast(Vector((0, y, 0)) + d * 8, -d)
    return p, n if n.dot(d) > 0 else -n


def round_it(outline, deg, **k):
    """A plate laid on the hull `deg` round from the front."""
    turn = Matrix.Rotation(math.radians(deg), 4, 'Y')
    inv = turn.inverted()
    d = turn @ Vector((0, 0, -1))

    def s_(x, y):
        h = TREE.ray_cast(turn @ Vector((x, y, 8)), d)[0]
        return (inv @ h).z if h else 0.9
    V, F = plate(outline, s_, **k)
    return [turn @ v for v in V], F


studs('hullstuds', 'body', [skin(s * d, y) for s in (-1, 1) for d, y in ((40, 5.20), (54, 5.20), (68, 5.20), (84, 5.20), (110, 5.20), (130, 5.20), (150, 5.20))], 0.06)


def flank(s, t):
    # Four slits in each flank, two plates' seam up the breast
    for i in range(3):
        x = s * (0.03 + (i - 1) * 0.22)
        o = [(x - s * 0.10, 4.42), (x - s * 0.01, 4.42), (x + s * 0.13, 4.86), (x + s * 0.04, 4.86)]
        add(f'slit{t}{i}', 'body', round_it(curve(o, 0.3), s * 52, h=0.02, depth=0.02, bevel=0.005, grid=0), flat('#2b1610'), outline=False)
    # The straps over its shoulders, a stack behind each
    x = s * 1.17
    rows = [(6.52, -0.62), (6.90, -0.42), (7.02, 0.0), (6.94, 0.44), (6.62, 0.80), (6.20, 1.02)]
    add(f'strap{t}', 'body', MA.bar([(x, y, z) for y, z in rows], (1, 0, 0), 0.30, 0.62, 0.05), steel(5.9, 7.1, 0.2, 13), sharp=35, hull=0.9)
    pin(f'strappin{t}', 'body', (x, 6.44, 1.03), (0, 0.45, 1), 0.17, 0.07, steel(6.2, 6.7), 0.6 * s, 10)
    # A hose from under the breast round to its back
    pts = [(s * 1.10, 4.40, 1.06), (s * 1.42, 4.20, 1.42), (s * 1.86, 3.98, 1.28), (s * 2.14, 4.00, 0.72), (s * 2.06, 4.22, 0.10), (s * 1.70, 4.46, -0.30)]
    fine = [Vector(q) for q in spline(pts, 3)]
    add(f'hose{t}', 'body', tube(fine, 0.185, 8, 0.05), lambda v, n, tag, ao, curv: mix(umber(3.8, 4.7)(v, n, tag, ao, curv), rgb('#1a1516'), 0.35 if curv < 0 else 0), hull=0.6, sharp=60)
    add(f'hosecup{t}', 'body', lathe([(0.0, -0.1), (0.30, -0.1), (0.30, 0.09), (0.22, 0.13), (0.0, 0.13)], 14, 0), steel(4.1, 4.7)).xf(aim((s * 1.06, 4.44, 1.02), (s * 1.38, 4.24, 1.42)))


both(flank)
# The ring its head turns in, the neck in it
add('collar', 'body', lathe([(0.86, 6.62), (1.34, 6.60), (1.40, 6.74), (1.30, 6.98), (1.14, 7.03), (0.96, 6.98), (0.90, 6.80), (0.86, 6.70)], 24, 0, sz=0.84, cap=False), ochre(6.5, 7.1, 0.3, 14), sharp=45, hull=0.7).xf(trs((0, 6.70, 0.02), (0.16, 0, 0)) @ trs((0, -6.76, 0)))
add('neck', 'body', lathe([(0.0, 6.5), (0.90, 6.5), (0.90, 6.72), (0.56, 6.74), (0.62, 6.86), (0.54, 6.94), (0.60, 7.04), (0.50, 7.10), (0.0, 7.10)], 16, 0, sz=0.84), BLACK, outline=False)

# The Prism Cannon: a steel iris with a gem for every Master (the lens in it is
# the game's own: it takes the colour of what comes next)
IR = trs((0, 5.1, 0), (math.pi / 2, 0, 0))
add('iris', 'body', lathe([(0.0, 1.10), (1.04, 1.10), (1.08, 1.52), (1.02, 1.62), (0.74, 1.70), (0.65, 1.64), (0.62, 1.46), (0.0, 1.44)], 32, 0), lambda v, n, tag, ao, curv: mix(steel(4.0, 6.2)(v, n, tag, ao, curv), rgb('#7a3a1a'), max(0, 1 - (math.hypot(v.x, v.y - 5.1) - 0.60) / 0.10) * 0.8), sharp=40, hull=0.7).xf(IR)
GEMS = ['#ff4030', '#4fc0ff', '#ffe23c', '#3a6cff', '#36e09a', '#b6ff3a', '#ffb02a', '#ff3fd0', '#ff8a2a', '#26c8ff']
G, H = [], []
for i, c in enumerate(GEMS):
    a = math.pi / 2 + TAU * i / 10
    d = Vector((math.cos(a), math.sin(a), 0))
    m = aim(Vector((0, 5.1, 1.56)) + d * 0.99, Vector((0, 5.1, 2.56)) + d * 1.10)
    H.append(moved(lathe([(0.0, -0.30), (0.17, -0.30), (0.19, 0.02), (0.15, 0.07), (0.0, 0.07)], 10, 0), m))
    V, F = ellipsoid(0.115, 0.085, 0.115, 8, 5)
    add(f'gem{i}', 'body', (V, F), (lambda c: lambda v, n, tag, ao, curv: mix(mix(rgb(c), rgb('#10101c'), max(0, -n.dot(SUN)) * 0.5), rgb('#ffffff'), max(0, n.dot(SUN) - 0.78) * 3.4))(c), glow=True, outline=False).xf(m @ trs((0, 0.07, 0)))
add('gemseats', 'body', merge(H), steel(4.0, 6.2), sharp=40, hull=0.7)

# The furnace under it, the waist, the belt
add('waist', 'body', lathe([(0.0, 3.44), (1.12, 3.44), (1.20, 3.54), (1.10, 3.64), (1.22, 3.74), (1.12, 3.84), (1.24, 3.95), (1.14, 4.06), (0.0, 4.10)], 22, 0, sz=0.80), BLACK, sharp=60, hull=0.5)
o = [(0.0, 4.20), (0.62, 4.16), (0.86, 3.96), (0.78, 3.50), (0.0, 3.46)]
belly = lambda x, y: 1.08 - 0.22 * x * x  # noqa: E731
lay('grille', 'body', mirror(o), belly, umber(3.4, 4.3, 0.25, 15), h=0.16, depth=0.34, bevel=0.06, grid=0.36)
for i in range(5):
    x = (i - 2) * 0.285
    h = 0.225 - 0.028 * abs(i - 2)
    lay(f'fire{i}', 'body', [(x - 0.085, 3.82 - h), (x + 0.085, 3.82 - h), (x + 0.085, 3.82 + h), (x - 0.085, 3.82 + h)], belly, ember(x, 3.80, 0.16, 0.34), h=0.185, depth=-0.10, bevel=0.012, grid=0, glow=True, outline=False)
add('belt', 'body', lathe([(1.0, 3.10), (1.46, 3.10), (1.54, 3.18), (1.54, 3.46), (1.44, 3.54), (1.0, 3.54)], 24, 0, sz=0.80, n=3.2, cap=False), ochre(3.0, 3.6, 0.3, 16), sharp=45, hull=0.8)
add('pelvis', 'body', slab([(2.42, 0.34, 0.42, 0, 0.05), (2.58, 0.52, 0.60, 0, 0.05), (2.86, 0.66, 0.82, 0, 0.04), (3.14, 0.92, 1.0, 0, 0.0), (3.30, 1.16, 1.02, 0, 0.0)], 18), ochre(2.4, 3.4, 0.4, 17), sharp=45, hull=0.7)
o = [(0.0, 3.62), (0.34, 3.62), (0.50, 3.46), (0.62, 3.40), (0.56, 3.0), (0.30, 2.54), (0.0, 2.50)]
lay('buckle', 'body', mirror(o), lambda x, y: 1.16 - 0.30 * x * x - 0.62 * max(0, 3.05 - y), ochre(2.4, 3.7, 0.36, 18), h=0.12, depth=0.36, bevel=0.05, grid=0.34)
studs('beltstuds', 'body', [((s * x, y, z), (s * nx, 0, 1)) for s in (-1, 1) for x, y, z, nx in ((0.40, 3.28, 1.24, 0.1), (0.98, 3.32, 1.14, 0.5), (1.34, 3.32, 0.86, 1.2))], 0.065)
both(lambda s, t: add(f'socket{t}', 'body', lathe([(0.0, -0.1), (0.36, -0.1), (0.36, 0.22), (0.24, 0.26), (0.0, 0.20)], 14, 0), BLACK, hull=0.6).xf(aim((s * 0.72, 3.02, 0), (s * 1.7, 3.10, 0))))


# ── The shoulders ───────────────────────────────────────────────────────────
def cap(name, s, paint, rim):
    """A shell over the arm's root: a dome cut off slantwise, closed underneath, a thick rim round its edge."""
    m = trs((s * 2.72, 6.10, 0), (0, 0, -s * 0.30))
    R = [(-0.02, 0.98, 1.04), (0.30, 1.00, 1.06), (0.62, 0.90, 0.98), (0.86, 0.68, 0.76), (1.0, 0.38, 0.44)]
    add(name, 'body', loft([ring(y, rx, rz, 0, 2.5, 20) for y, rx, rz in R]), paint, sharp=60, hull=0.7).xf(m)
    prof = [(0.86, -0.16), (1.10, -0.18), (1.16, -0.06), (1.14, 0.12), (1.04, 0.18), (0.90, 0.10)]
    add(f'{name}rim', 'body', lathe(prof, 22, 0, sz=1.06, n=2.5, cap=False), rim, sharp=40, hull=0.75).xf(m)
    # A second rim up over the top, toward the neck
    A = [(-s * 0.62, math.cos(a) * 0.99 - 0.02, math.sin(a) * 1.10) for a in (-1.52, -1.0, -0.5, 0.0, 0.5, 1.0, 1.52)]
    add(f'{name}arch', 'body', MA.bar(A, (1, 0, 0), 0.24, 0.34, 0.05), rim, sharp=35, hull=0.9).xf(m)
    return m


# L: Volt's
m = cap('voltcap', -1, sheen(coat('#ffe45a', '#ffc61c', '#c47a0c', 5.9, 7.2, edge='#fff8c4', edge_k=0.5, crease='#5a2c08'), '#fffbe0', 0.5), violet(5.8, 7.2))
studs('voltstuds', 'body', [(m @ Vector((math.sin(a) * 1.13, -0.02, math.cos(a) * 1.20)), m.to_3x3() @ Vector((math.sin(a), 0, math.cos(a)))) for a in (-2.4, -1.5, -0.75, 0.0, 0.7)], 0.07, violet(5.8, 6.4))
BP = lambda v, n, tag, ao, curv: VO.lit(v, n, tag, ao, curv)  # noqa: E731
for i, (x, y, z, l, w, r, tw) in enumerate([(-2.62, 6.88, 0.16, 1.95, 1.75, (-0.05, 0.15, 0.10), 1), (-3.20, 6.62, 0.42, 1.35, 1.35, (0.10, -0.25, 0.50), -1), (-2.96, 6.74, -0.52, 1.40, 1.35, (-0.35, 0.5, 0.26), 1)]):
    add(f'spike{i}', 'body', VO.bolt(l, w, 0.12, tw, 0.05), BP, sharp=20, hull=1.0, thin=0.006).xf(trs((x, y, z), r))
    tip = trs((x, y, z), r) @ Vector((tw * 0.3 * w, l * 0.98, 0)) - ABS['body']
    EXTRA['arcs'] += [ORDER.index('body'), *(round(q, 3) for q in tip), 0.08, -0.35, 0.8, 0.0, 0.8, 2]
add('emblem', 'body', VO.bolt(1.08, 1.05, 0.09, -1, 0.045), BP, sharp=20, hull=1.0, thin=0.006).xf(m @ trs((-0.05, 0.0, 1.14), (-0.20, 0, 0.12)))
# Its copper coil, under the rim outside
C = [(0.0, -0.66), (0.15, -0.66)]
for i in range(9):
    y = -0.60 + i * 0.133
    C += [(0.20, y - 0.045), (0.30, y), (0.20, y + 0.045)]
C += [(0.15, 0.62), (0.0, 0.62)]
add('coil', 'body', lathe(C, 12, 0, cap=False), lambda v, n, tag, ao, curv: mix(rgb('#6e2c10'), sheen(coat('#d9763a', '#a84c1c', '#5e240c', 5.3, 6.1), '#ffd2a0', 0.6)(v, n, tag, ao, curv), max(0, min(1, 0.55 + curv * 1.4))), sharp=70, hull=0.45).xf(aim((-3.80, 6.06, 0), (-3.80, 6.06, 1)))
for z in (-0.68, 0.68):
    add(f'coilend{"b" if z < 0 else "f"}', 'body', rbox(0.62, 0.52, 0.16, 0.06, 1), violet(5.6, 6.4), hull=1).xf(trs((-3.68, 6.10, z), (0, 0, 0.30)))

# R: Magnet's
m = cap('magcap', 1, cobalt(5.9, 7.2), steel(5.8, 7.2))
studs('magstuds', 'body', [(m @ Vector((math.sin(a) * 1.13, -0.02, math.cos(a) * 1.20)), m.to_3x3() @ Vector((math.sin(a), 0, math.cos(a)))) for a in (2.4, 1.5, 0.75, 0.0, -0.7)], 0.07)
for i, (x, y) in enumerate(((-0.12, 0.30), (-0.02, 0.62))):
    q = m @ Vector((x, y, 1.04 - 0.07 * i))
    add(f'boss{i}', 'body', lathe([(0.0, -0.1), (0.15, -0.1), (0.15, 0.03), (0.09, 0.10), (0.0, 0.12)], 12, 0), STUD, hull=0.7).xf(aim(q, q + m.to_3x3() @ Vector((0, 0.35 * i, 1))))
AR = [(-0.40, 0.0), (-0.40, 0.34)] + [(-0.40 * math.cos(math.pi * i / 10), 0.40 + 0.42 * math.sin(math.pi * i / 10)) for i in range(11)] + [(0.40, 0.34), (0.40, 0.0)]
M = trs((2.60, 7.00, 0.04), (0, 0.22, -0.06))
RD, BU = red(7.0, 8.3), sheen(coat('#7cc8ff', '#3f93ee', '#1c54b0', 7.0, 8.3, edge='#dcf2ff', edge_k=0.5, crease='#0c2460'), '#e4f6ff', 0.45)
half = len(AR) // 2
for name, a, paint in (('hornred', AR[:half + 1], RD), ('hornblue', AR[half:], BU)):
    add(name, 'body', MA.bar([(x, y, 0) for x, y in a], (0, 0, 1), *((0.32, 0.42) if name == 'hornred' else (0.30, 0.40)), 0.05), paint, sharp=35, hull=0.9).xf(M)
for x in (-0.40, 0.40):
    add(f'horntip{"L" if x < 0 else "R"}', 'body', rbox(0.37, 0.34, 0.47, 0.05, 1), STUD, hull=1).xf(M @ trs((x, 0.06, 0)))
b = m @ trs((1.10, 0.36, 0.20), (0.25, 0, -0.35))
add('barred', 'body', rbox(0.44, 0.34, 0.46, 0.06, 1), red(5.8, 6.8), hull=1).xf(b)
add('barsteel', 'body', rbox(0.46, 0.37, 0.20, 0.05, 1), STUD, hull=1).xf(b @ trs((0, 0, 0.32)))
add('barsteel2', 'body', rbox(0.46, 0.37, 0.20, 0.05, 1), STUD, hull=1).xf(b @ trs((0, 0, -0.32)))
both(lambda s, t: add(f'armsocket{t}', 'body', lathe([(0.0, -0.2), (0.66, -0.2), (0.66, 0.10), (0.46, 0.16), (0.44, 0.02), (0.0, 0.0)], 16, 0), BLACK, hull=0.6).xf(aim((s * 2.72, 5.98, 0), (s * 3.0, 4.9, 0))))


# ── Its back ────────────────────────────────────────────────────────────────
def behind(s, t):
    x = s * 1.12
    # A stack in its housing: the slats at the foot glow, the pipe's top burns
    add(f'housing{t}', 'body', rbox(0.72, 1.40, 0.62, 0.09, 1), umber(5.0, 6.5, 0.3, 20), hull=0.9).xf(trs((x, 5.86, -1.38), (0.06, 0, 0)))
    for i in range(3):
        add(f'slat{t}{i}', 'body', rbox(0.46, 0.075, 0.05, 0.015, 1), ember(x, 5.35, 0.32, 0.4), glow=True, outline=False).xf(trs((x, 5.28 + 0.125 * i, -1.715 + 0.008 * i)))
    pm = aim((x, 6.45, -1.24), (x, 7.95, -1.42))
    add(f'stack{t}', 'body', lathe([(0.0, 0.0), (0.27, 0.0), (0.27, 1.02), (0.25, 1.04), (0.25, 1.12), (0.31, 1.14), (0.31, 1.46), (0.27, 1.50), (0.21, 1.47), (0.20, 1.25), (0.0, 1.25)], 14, 0), umber(6.4, 8.1, 0.36, 21), sharp=45, hull=0.7).xf(pm)
    add(f'stackglow{t}', 'body', lathe([(0.24, 1.035), (0.278, 1.05), (0.278, 1.11), (0.24, 1.125)], 14, 0, cap=False), flat('#ff9a34'), glow=True, outline=False).xf(pm)
    add(f'stackfire{t}', 'body', lathe([(0.0, 1.30), (0.20, 1.30), (0.10, 1.40), (0.0, 1.43)], 10, 0, cap=False), lambda v, n, tag, ao, curv: ramp(FIRE, min(1, math.hypot(v.x - x, v.z + 1.4) / 0.24)), glow=True, outline=False).xf(pm)


both(behind)
# The spine: overlapping plates, light between them
for i in range(6):
    y = 6.32 - i * 0.50
    z = -(1.30 if i < 1 else 1.55 if i < 4 else 1.44 if i == 4 else 1.22)
    w = 0.40 - 0.02 * i
    S = [[(x * w, y + a, z + b) for x, a, b in ((-1, -0.20, 0.22), (-1.0, -0.24, 0.02), (-0.5, -0.34, -0.14), (0.5, -0.34, -0.14), (1.0, -0.24, 0.02), (1, -0.20, 0.22))],
         [(x * w, y + a, z + b) for x, a, b in ((-1, 0.20, 0.22), (-0.92, 0.18, 0.06), (-0.46, 0.14, -0.05), (0.46, 0.14, -0.05), (0.92, 0.18, 0.06), (1, 0.20, 0.22))]]
    add(f'spine{i}', 'body', loft(S), umber(y - 0.4, y + 0.3, 0.2, 22 + i), sharp=28, hull=1)
    if i < 5:
        add(f'spinelight{i}', 'body', rbox(0.34, 0.07, 0.10, 0.02, 1), flat('#ff9a34'), glow=True, outline=False).xf(trs((0, y - 0.27, z + (0.02 if i else -0.13))))

# Gale's fan in its ring, Rotor's propeller
fm = trs(tuple(FAN), (-math.pi / 2, 0, 0))
mint = sheen(coat('#5ce8ae', '#23b57e', '#0d6a4c', 3.6, 5.2, edge='#ccffe8', edge_k=0.6, crease='#04301f'), '#e4fff4', 0.5)
lime = sheen(coat('#c8f860', '#8fd926', '#4a8210', 3.4, 5.4, edge='#f2ffc0', edge_k=0.6, crease='#1c3406'), '#fbffe0', 0.5)
add('fanring', 'body', lathe([(0.50, -0.30), (0.66, -0.30), (0.72, -0.18), (0.72, 0.20), (0.64, 0.28), (0.52, 0.24), (0.50, 0.0)], 22, 0, cap=False), mint, sharp=45, hull=0.7).xf(fm)
P[-1].hub = FAN
add('fanwell', 'body', lathe([(0.0, -0.28), (0.52, -0.28), (0.52, -0.16), (0.0, -0.16)], 16, 0), flat('#141820'), outline=False).xf(fm)


def vanes(at, n, r0, r1, w, pitch, thick):
    """Blades round z at `at`."""
    out = []
    for i in range(n):
        m = Matrix.Translation(at) @ Matrix.Rotation(TAU * i / n, 4, 'Z')
        rows = []
        for r, q in ((r0, 0.55), (r0 + (r1 - r0) * 0.55, 1.0), (r1 * 0.96, 0.92), (r1, 0.5)):
            c, s_ = math.cos(pitch) * w * q, math.sin(pitch) * w * q
            rows.append([m @ Vector((a, r, b)) for a, b in ((c, s_), (0, thick), (-c, -s_), (0, -thick))])
        out.append(loft(rows))
    return merge(out)


add('fanblades', 'fan', vanes(FAN + Vector((0, 0, -0.04)), 7, 0.10, 0.47, 0.13, 0.6, 0.02), steel(3.9, 4.9), sharp=30, hull=0.8)
add('fanhub', 'fan', lathe([(0.0, -0.05), (0.15, -0.05), (0.15, 0.10), (0.08, 0.17), (0.0, 0.18)], 10, 0), mint, hull=0.7).xf(fm)
add('propmount', 'body', lathe([(0.0, -0.36), (0.42, -0.36), (0.42, -0.10), (0.32, 0.0), (0.12, 0.02), (0.12, 0.10), (0.0, 0.10)], 14, 0), umber(4.0, 4.9), hull=0.7).xf(trs(tuple(PROP), (-math.pi / 2, 0, 0)))
add('propblades', 'prop', vanes(PROP + Vector((0, 0, -0.16)), 5, 0.12, 0.92, 0.17, 0.5, 0.03), lime, sharp=30, hull=0.9)
add('prophub', 'prop', lathe([(0.0, 0.06), (0.17, 0.06), (0.17, 0.24), (0.09, 0.32), (0.0, 0.34)], 10, 0), lime, hull=0.7).xf(trs(tuple(PROP), (-math.pi / 2, 0, 0)))


# ── The head (the Neon Master's) ────────────────────────────────────────────
H = [(6.90, 0.40, 0.46, 0.10), (7.02, 0.56, 0.62, 0.08), (7.25, 0.70, 0.74, 0.04), (7.55, 0.80, 0.82, 0.0), (7.90, 0.82, 0.84, -0.02), (8.15, 0.74, 0.77, -0.04), (8.36, 0.54, 0.56, -0.06), (8.47, 0.28, 0.30, -0.06)]
add('helm', 'head', loft([ring(y, rx, rz, cz, 2.5, 26) for y, rx, rz, cz in H]), night(6.9, 8.5), sharp=60)
HS = Piece('hs', 'head', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(H, 5)]), None)
face = surf(HS, 0.4)
HT = HS.bvh()


def on_head(az, y):
    d = Vector((math.sin(az), 0, math.cos(az)))
    p, n, *_ = HT.ray_cast(Vector((0, y, -0.02)) + d * 4, -d)
    return p, n if n.dot(d) > 0 else -n


# The visor's well: black, the eye floats in front of it
o = [(0.0, 7.42), (0.16, 7.36), (0.42, 7.52), (0.74, 7.62), (0.70, 7.94), (0.20, 7.78), (0.0, 7.72)]
lay('visor', 'head', mirror(o), face, coat('#241a38', '#120c1e', '#07050c', 7.3, 8.0, edge_k=0.0), h=0.03, depth=0.03, bevel=0.01, grid=0, seg=0.22, outline=False)


def features(s, t):
    # The brow: a heavy wedge, down to the nose
    b = [(0.0, 7.70), (0.22, 7.77), (0.74, 7.98), (0.80, 8.16), (0.40, 8.14), (0.0, 7.98)]
    lay(f'brow{t}', 'head', [(s * x, y) for x, y in b], lambda x, y: face(x, y) + 0.02, night(7.5, 8.3), h=0.20, depth=0.12, bevel=0.05, grid=0.3, seg=0.24, sharp=30, hull=0.9)
    # Cheeks, a slit of light in each
    c = [(0.30, 7.50), (0.76, 7.58), (0.76, 7.20), (0.54, 6.98), (0.36, 7.02)]
    lay(f'cheek{t}', 'head', [(s * x, y) for x, y in c], face, night(6.9, 7.8), h=0.10, depth=0.08, bevel=0.04, grid=0.3, seg=0.24, sharp=30, hull=0.8)
    c = [(0.50, 7.36), (0.585, 7.39), (0.545, 7.10), (0.475, 7.12)]
    lay(f'cheeklight{t}', 'head', [(s * x, y) for x, y in c], face, flat('#ff6fe4'), h=0.118, depth=-0.06, bevel=0.01, grid=0, glow=True, outline=False)
    # Ears: a drum, a ring of light
    e = aim((s * 0.80, 7.62, -0.05), (s * 1.8, 7.62, -0.05))
    add(f'ear{t}', 'head', lathe([(0.0, -0.1), (0.36, -0.1), (0.38, 0.10), (0.30, 0.20), (0.0, 0.20)], 16, 0), night(7.2, 8.0), hull=0.8).xf(e)
    V, F, T = hoop(0.19, 0.045, 14, 5)
    add(f'earlight{t}', 'head', ([v + Vector((0, 0.215, 0)) for v in V], F, T), NE.lit(NE.PINK), glow=True, outline=False).xf(e)
    # A bull's horn: out, then up to a point; light along it
    pts = [(s * 0.62, 7.98, -0.12), (s * 0.94, 8.06, -0.16), (s * 1.16, 8.26, -0.18), (s * 1.24, 8.54, -0.16), (s * 1.22, 8.92, -0.08)]
    fine = [Vector(q) for q in spline(pts, 2)]
    R = []
    for i, p in enumerate(fine):
        d = (fine[min(i + 1, len(fine) - 1)] - fine[max(i - 1, 0)]).normalized()
        u = Vector((0, 0, 1))
        w = d.cross(u).normalized()
        k = i / (len(fine) - 1)
        r = 0.27 * (1 - k) ** 0.75 + 0.006
        R.append([p + w * math.cos(TAU * j / 8) * r + u * math.sin(TAU * j / 8) * r * 0.95 for j in range(8)])
    add(f'horn{t}', 'head', loft(R), night(7.8, 9.0), sharp=40, hull=0.9)
    line = []
    for i in range(2, len(fine) - 1):
        k = i / (len(fine) - 1)
        r = 0.27 * (1 - k) ** 0.75 + 0.006
        line.append((fine[i] + Vector((0, 0, r * 0.95)), (0, 0, 1)))
    add(f'hornlight{t}', 'head', tube_on(line, 0.036, 0.022), NE.lit(NE.PINK), glow=True, outline=False)
    # Circuits over the skull
    for i, L in enumerate(([(0.30, 8.12), (0.30, 8.30), (0.24, 8.42)], [(0.95, 8.12), (0.95, 8.26), (0.6, 8.40)], [(1.9, 7.45), (1.9, 7.80), (2.35, 7.98), (2.35, 8.28)], [(2.8, 7.20), (2.8, 7.62), (2.55, 7.74)])):
        add(f'circuit{t}{i}', 'head', tube_on(path(lambda a, y: on_head(s * a, y), L, 0.34), 0.036, 0.024), NE.lit(NE.PINK), glow=True, outline=False)


both(features)
# The jaw: a steel skull's teeth
o = [(0.0, 7.40), (0.17, 7.40), (0.36, 7.18), (0.31, 6.98), (0.22, 6.86), (0.0, 6.84)]
jaw = lambda x, y: 0.80 - 0.28 * abs(x) - 0.30 * max(0, 7.1 - y)  # noqa: E731
lay('jaw', 'head', mirror(o), jaw, steel(6.8, 7.5), h=0.14, depth=0.30, bevel=0.045, grid=0.26, seg=0.22, sharp=30, hull=0.9)
for i in range(4):
    x = (i - 1.5) * 0.125
    lay(f'tooth{i}', 'head', [(x - 0.030, 7.03), (x + 0.030, 7.03), (x + 0.030, 7.29 - 0.05 * abs(i - 1.5)), (x - 0.030, 7.29 - 0.05 * abs(i - 1.5))], jaw, flat('#120e18'), h=0.155, depth=-0.08, bevel=0.006, grid=0, outline=False)
# A band from the brow back over the skull
R = []
for i in range(9):
    a = 0.42 + (2.7 - 0.42) * i / 8
    w = 0.19 + 0.05 * math.sin(math.pi * i / 8)
    row = []
    d = Vector((0, math.sin(a), math.cos(a)))
    p = HT.ray_cast(Vector((0, 7.72, -0.02)) + d * 4, -d)[0]
    for x, g in ((-w, -0.08), (-w, 0.05), (-w * 0.66, 0.12), (w * 0.66, 0.12), (w, 0.05), (w, -0.08)):
        row.append(p + d * g + Vector((x, 0, 0)))
    R.append(row)
add('band', 'head', loft(R), night(7.8, 8.7), sharp=40, hull=0.8)
q = lambda x, y: (HT.ray_cast(Vector((x, y, 8)), Vector((0, 0, -1)))[0] or Vector((0, 0, 0.7))).z  # noqa: E731
V0 = [((s * 0.15, 8.20, q(s * 0.15, 8.20) + 0.135), (0, 0.5, 1)) for s in (-1, 1)]
add('sigil', 'head', tube_on([V0[0], ((0, 8.09, q(0, 8.09) + 0.155), (0, 0.5, 1)), V0[1]], 0.034, 0.026), NE.lit(NE.PINK), glow=True, outline=False)
# The crown of light
HA = trs((0, 9.02, -0.04), (0.12, 0, 0))
add('halo', 'head', hoop(0.94, 0.075, 32, 6), NE.lit(NE.PINK), glow=True, outline=False).xf(HA)
S = []
for i in range(8):
    a = TAU * i / 8
    out = Vector((math.sin(a), 0, math.cos(a)))
    l = 0.52 if i % 2 == 0 else 0.36
    d = (out * 0.8 + Vector((0, 0.65, 0))).normalized()
    w = Vector((math.cos(a), 0, -math.sin(a)))
    u = d.cross(w)
    c = out * 0.96
    V, F = loft([[c + d * l * h + w * math.cos(TAU * j / 4) * r * 1.3 + u * math.sin(TAU * j / 4) * r * 0.6 for j in range(4)] for h, r in ((0, 0.10), (0.25, 0.075), (1.0, 0.003))])
    S.append((V, F, [0.1] * 4 + [0.5] * 4 + [1.0] * 4 + [0, 1]))
add('spikes', 'head', merge(S), NE.lit(NE.VIOLET), glow=True, outline=False).xf(HA)


# ── The arms ────────────────────────────────────────────────────────────────
def upper(s, t):
    b = f'arm{t}'
    sh, el = Vector((s * 2.92, 6.16, 0)), Vector((s * 3.40, 4.78, -0.72))
    add(f'armball{t}', b, ellipsoid(0.50, 0.50, 0.50, 14, 8), BLACK, hull=0.6).xf(trs(tuple(sh)))
    m = aim(sh, el)
    L = (el - sh).length
    add(f'upperarm{t}', b, slab([(0.20, 0.30, 0.30, 0, 0), (0.36, 0.40, 0.38, 0, 0), (L - 0.45, 0.36, 0.36, 0, 0), (L - 0.18, 0.26, 0.28, 0, 0)], 12), umber(4.6, 6.4, 0.2, 30 + s), sharp=45).xf(m)
    a, c = Vector((s * 2.94, 5.92, 0.44)), Vector((s * 3.36, 4.86, -0.16))
    p = aim(a, c)
    q = (c - a).length
    add(f'pistoncase{t}', b, lathe([(0.0, -0.02), (0.16, -0.02), (0.21, 0.05), (0.21, 0.38), (0.16, 0.44), (0.0, 0.44)], 12, 0), steel(5.2, 6.1), hull=0.7).xf(p)
    add(f'pistonrod{t}', b, lathe([(0.0, 0.40), (0.11, 0.40), (0.11, q), (0.0, q)], 8, 0), STUD, hull=0.7).xf(p)
    add(f'elbow{t}', b, lathe([(0.0, -0.56), (0.36, -0.56), (0.36, 0.56), (0.0, 0.56)], 14, 0), umber(4.3, 5.2, 0.15, 32), hull=0.7).xf(aim(el, el + Vector((1, 0, 0))))
    for k in (-1, 1):
        pin(f'elbowpin{t}{k}', b, el + Vector((k * 0.54, 0, 0)), (k, 0, 0), 0.34, 0.13, steel(4.4, 5.2), 0.4 * k)
    return aim((s * 3.40, 4.72, -0.62), (s * 3.40, 4.20, 1.66))


EL = 2.34      # from its cuff to its muzzle
AX = Vector((0, -0.52, 2.28)).normalized()

# L: Blaze's cannon
m = upper(-1, 'L')
N = m.to_3x3()
side = lambda a: Vector((math.sin(a), 0, math.cos(a)))      # noqa: E731  (0: underneath, π: on top)
add('cuffL', 'armL', lathe([(0.0, 0.0), (0.62, 0.0), (0.84, 0.06), (0.88, 0.16), (0.88, 0.40), (0.80, 0.48), (0.0, 0.48)], 24, 0), gold(3.6, 5.6), sharp=45).xf(m)
C = []
for i in range(7):
    a = TAU * i / 7
    d, w = side(a), side(a + math.pi / 2)
    C.append(loft([[d * r + w * x * k + Vector((0, y, 0)) for r, x in ((0.70, 0.27), (0.87, 0.27), (0.87, -0.27), (0.70, -0.27))] for y, k in ((0.42, 1.0), (0.78, 0.05))]))
add('cuffteeth', 'armL', merge(C), gold(3.6, 5.4), sharp=24, outline=False).xf(m)
add('barrelL', 'armL', lathe([(0.0, 0.40), (0.76, 0.40), (0.79, 0.80), (0.76, 1.20), (0.0, 1.20)], 22, 0), red(3.5, 5.3), sharp=50, hull=0.6).xf(m)
add('bandL', 'armL', lathe([(0.60, 1.08), (0.86, 1.08), (0.92, 1.15), (0.92, 1.36), (0.86, 1.43), (0.60, 1.43)], 24, 0, cap=False), gold(3.4, 5.2), sharp=45, hull=0.8).xf(m)
studs('bandstuds', 'armL', [(m @ (side(a) * 0.92 + Vector((0, 1.255, 0))), N @ side(a)) for a in (TAU * i / 9 for i in range(9))], 0.075, gold(3.4, 5.0))
add('muzzleL', 'armL', lathe([(0.60, 1.38), (0.72, 1.38), (0.76, 1.98), (0.90, 2.04), (0.94, 2.14), (0.92, 2.32), (0.80, 2.38), (0.66, 2.32), (0.60, 1.94)], 24, 0, cap=False), lambda v, n, tag, ao, curv: brown(3.2, 5.0)(v, n, tag, ao, curv), sharp=45, hull=0.7).xf(m)
P[-1].hub = m @ Vector((0, 1.85, 0))
add('bore', 'armL', lathe([(0.0, 1.98), (0.62, 1.96), (0.62, 1.80), (0.0, 1.80)], 18, 0), (lambda c: lambda v, n, tag, ao, curv: ramp(FIRE, min(1, (v - c).length / 0.72)))(m @ Vector((0, 1.98, 0))), glow=True, outline=False).xf(m)
for i in range(6):
    a = TAU * (i + 0.5) / 6
    g = crystal((0, 0, 0), (0, 1, 0), 0.46, 0.13, sides=4, seed=i, shoulder=0.42, foot=0.05, flat=0.6)
    add(f'shard{i}', 'armL', g, lambda v, n, tag, ao, curv: ramp([(0, '#ff5a14'), (0.5, '#ff9a2c'), (1, '#ffe07a')], (tag - int(tag + 0.004)) * 0.7 + 0.3 * int(tag + 0.004) / 99), glow=True, outline=True, hull=1).xf(m @ Matrix.Translation(side(a) * 0.76 + Vector((0, 1.50, 0))) @ Matrix.Rotation(a, 4, 'Y'))
FL = [[(0, '#ffd23a'), (0.3, '#ff9a22'), (0.65, '#f85a18'), (1, '#e03412')], [(0, '#fff4b0'), (0.45, '#ffdc54'), (0.8, '#ffb42c'), (1, '#ff8a20')]]
for i, (y, a, l, w, k, ph) in enumerate([(0.92, math.pi + 0.95, 1.75, 0.36, 0, 0.0), (0.62, math.pi + 1.30, 1.15, 0.27, 0, 1.2), (1.06, math.pi + 0.45, 1.05, 0.25, 0, 2.2), (0.98, math.pi + 1.10, 1.05, 0.22, 1, 0.4), (0.78, math.pi + 0.80, 0.80, 0.18, 1, 1.8), (1.30, math.pi + 1.55, 0.95, 0.22, 0, 0.6), (1.22, math.pi - 1.3, 0.62, 0.18, 0, 2.9)]):
    root = m @ (side(a) * 0.74 + Vector((0, y, 0)))
    up = (N @ side(a) * 0.62 + Vector((0, 1, -0.22))).normalized()
    add(f'flame{i}', 'armL', tongue(root, up, (0, 0, 1), l, w, 0.16, ph, 0.55, 7, 7), (lambda st: lambda v, n, tag, ao, curv: ramp(st, tag))(FL[k]), glow=True, outline=k == 0, hull=0.7, thin=0.008)
mz = m @ Vector((0, 2.0, 0)) - ABS['armL']
EXTRA['fires'] += [ORDER.index('armL'), *(round(q, 3) for q in mz), 0.42, *(round(q, 3) for q in AX), 1.35, 60]

# R: Frost's claws
m = upper(1, 'R')
N = m.to_3x3()
add('cuffR', 'armR', lathe([(0.0, 0.0), (0.62, 0.0), (0.84, 0.06), (0.88, 0.16), (0.88, 0.40), (0.80, 0.48), (0.0, 0.48)], 24, 0), rime(3.6, 5.6), sharp=45).xf(m)
add('barrelR', 'armR', lathe([(0.0, 0.40), (0.76, 0.40), (0.79, 0.80), (0.76, 1.20), (0.0, 1.20)], 22, 0), frostblue(3.5, 5.3), sharp=50, hull=0.6).xf(m)
add('bandR', 'armR', lathe([(0.0, 1.08), (0.86, 1.08), (0.92, 1.15), (0.92, 1.38), (0.82, 1.46), (0.0, 1.46)], 24, 0), rime(3.4, 5.2), sharp=45, hull=0.8).xf(m)
C = []
for y0, d_, r0 in ((0.42, 1, 0.86), (1.14, -1, 0.90)):
    for i in range(9):
        a = TAU * (i + (0.5 if d_ < 0 else 0)) / 9
        d, w = side(a), side(a + math.pi / 2)
        l = 0.30 + 0.14 * ((i * 7) % 3) / 2
        C.append(loft([[d * r + w * x * k + Vector((0, y, 0)) for r, x in ((r0 - 0.16, 0.20), (r0, 0.17), (r0, -0.17), (r0 - 0.16, -0.20))] for y, k in ((y0, 1.0), (y0 + d_ * l, 0.06))]))
add('icicles', 'armR', merge(C), rime(3.5, 5.3), sharp=24, outline=False).xf(m)
ICE = ice()
for i, (y, a, l, w, lean) in enumerate([(0.66, math.pi - 0.95, 1.72, 0.31, 0.0), (1.02, math.pi - 0.62, 1.25, 0.25, 0.25), (0.34, math.pi - 0.70, 1.15, 0.24, -0.25), (0.74, math.pi - 1.42, 1.25, 0.25, 0.1), (1.18, math.pi - 1.15, 0.92, 0.20, 0.35), (0.40, math.pi - 1.75, 0.85, 0.20, -0.2), (0.80, math.pi - 0.15, 0.72, 0.18, 0.0)]):
    root = m @ (side(a) * 0.62 + Vector((0, y, 0)))
    up = N @ (side(a) + Vector((0, lean, 0))) + Vector((0, 0.35, 0))
    add(f'ice{i}', 'armR', crystal(root, up, l, w, sides=6, seed=30 + i, shoulder=0.55), ICE, glow=True, outline=True, hull=1, sharp=15)
# The hand: a dark palm, plates of ice on its back, three fingers and a thumb, each a claw
PALM = coat('#7a93c8', '#48609c', '#24346a', 3.2, 4.8, edge='#c4dcff', edge_k=0.5, crease='#0c1738')
hm = m @ trs((0, 1.46, 0))
add('palm', 'armR', slab([(-0.06, 0.60, 0.50, 0, 0), (0.12, 0.64, 0.50, 0, 0), (0.44, 0.62, 0.42, 0, -0.02), (0.60, 0.52, 0.32, 0, -0.04)], 14), PALM, sharp=45).xf(hm)
add('knuckle', 'armR', slab([(0.02, 0.56, 0.22, 0, 0), (0.30, 0.58, 0.24, 0, 0), (0.54, 0.44, 0.16, 0, 0)], 12), frostblue(3.6, 4.8), sharp=40, hull=0.9).xf(hm @ trs((0, 0, -0.40), (0.10, 0, 0)))
for i in range(3):
    add(f'knuckleice{i}', 'armR', crystal(hm @ Vector(((i - 1) * 0.36, 0.16, -0.52)), N @ Vector(((i - 1) * 0.25, 0.75, -1)), 0.40, 0.11, sides=5, seed=50 + i), ICE, glow=True, outline=True, hull=1, sharp=15)
for i, (x, z, l, sp) in enumerate([(-0.44, -0.10, 1.02, -0.16), (0.0, -0.16, 1.16, 0.0), (0.44, -0.10, 1.02, 0.16)]):
    a, b, c = Vector((x, 0.50, z)), Vector((x + sp * 0.5, 0.84, z - 0.10)), Vector((x + sp * 0.9, 1.10, z - 0.02))
    add(f'finger{i}', 'armR', merge([moved(rbox(0.29, 0.38, 0.30, 0.06, 1), aim(a, b) @ trs((0, 0.16, 0))), moved(rbox(0.25, 0.32, 0.26, 0.05, 1), aim(b, c) @ trs((0, 0.13, 0)))]), PALM, hull=0.9).xf(hm)
    add(f'claw{i}', 'armR', crystal(hm @ c, N @ Vector((sp * 0.4, 1, 0.12)), l, 0.17, side=N @ Vector((0, 0, 1)), sides=6, bend=0.42, seed=60 + i, shoulder=0.18, foot=0.85, cuts=(0.45, 0.72)), ICE, glow=True, outline=True, hull=1, sharp=15)
a, b = Vector((-0.40, 0.10, 0.34)), Vector((-0.52, 0.46, 0.52))
add('thumb', 'armR', moved(rbox(0.28, 0.46, 0.28, 0.06, 1), aim(a, b) @ trs((0, 0.20, 0))), PALM, hull=0.9).xf(hm)
add('clawthumb', 'armR', crystal(hm @ b, N @ Vector((-0.05, 1, 0.25)), 0.80, 0.15, side=N @ Vector((0.2, 0, 0.9)), sides=6, bend=0.30, seed=70, shoulder=0.18, foot=0.85, cuts=(0.45, 0.72)), ICE, glow=True, outline=True, hull=1, sharp=15)


# ── The wings ───────────────────────────────────────────────────────────────
def wing(s, t):
    b = f'wing{t}'
    h = Vector((s * HINGE[0], HINGE[1], HINGE[2]))
    at = lambda d: h + Vector((s * on_spar(d).x, on_spar(d).y, 0))  # noqa: E731
    own = mint if s < 0 else lime
    # The strut out of its back, the nozzle where a leg was
    add(f'strut{t}', 'wings', slab([(0.0, 0.26, 0.30, 0, 0), (0.55, 0.22, 0.26, 0, 0)], 10), umber(5.6, 6.4), hull=0.9).xf(aim((s * 1.50, 6.0, -1.52), h))
    add(f'nozzle{t}', 'wings', lathe([(0.0, 3.02), (0.40, 3.02), (0.34, 2.86), (0.50, 2.60), (0.52, 2.50), (0.44, 2.48), (0.36, 2.60), (0.0, 2.62)][::-1], 18, 0), steel(2.4, 3.1), sharp=45, hull=0.7).xf(trs((s * 0.90, 0, 0)))
    add(f'nozzlering{t}', 'wings', lathe([(0.45, 2.56), (0.545, 2.57), (0.555, 2.64), (0.47, 2.66)], 18, 0, cap=False), flat('#ffb04a'), glow=True, outline=False).xf(trs((s * 0.90, 0, 0)))

    def beam(p, q, w0, w1):
        m = aim(p, q)
        l = (q - p).length
        return moved(slab([(0.0, w0, 0.17, 0, 0), (l * 0.5, (w0 + w1) / 2 * 0.86, 0.15, 0, 0), (l, w1, 0.13, 0, 0)], 10, 4.0), m)
    add(f'spar{t}', b, beam(at(0.1), at(3.2), 0.27, 0.22), steel(-9, 9), sharp=40, hull=0.9)
    P[-1].paint = steel(h.y - 0.3, h.y + 1.6, 0.15, 40)
    add(f'spar2{t}', b, beam(at(3.2), at(5.8), 0.20, 0.12), steel(h.y + 0.3, h.y + 1.6, 0.15, 41), sharp=40, hull=0.9)
    pin(f'root{t}', b, h + Vector((0, 0, -0.10)), (0, 0, -1), 0.44, 0.18, umber(5.5, 6.5), 0.5)
    add(f'rootf{t}', b, lathe([(0.0, -0.12), (0.44, -0.12), (0.44, 0.16), (0.32, 0.22), (0.0, 0.22)], 16, 0), umber(5.5, 6.5), hull=0.7).xf(aim(h + Vector((0, 0, 0.02)), h + Vector((0, 0, 1))))
    for z in (-1, 1):
        pin(f'elbow{t}{"f" if z > 0 else "b"}', b, at(3.2) + Vector((0, 0, z * 0.10)), (0, 0, z), 0.33, 0.14, own if z > 0 else steel(6.6, 8), 0.4)
    # A hook over the elbow, a jet at the tip
    a = at(3.2)
    add(f'hook{t}', b, loft([[a + Vector((s * x, y, z)) for z, x, y in ((-w, x0, y0), (w, x0, y0), (w, x1, y1), (-w, x1, y1))] for w, x0, y0, x1, y1 in ((0.12, -0.22, 0.10, 0.22, 0.10), (0.11, -0.06, 0.46, 0.30, 0.40), (0.02, 0.42, 0.74, 0.46, 0.72))]), steel(7.2, 8.2), sharp=24, hull=1)
    e = at(5.8)
    add(f'tipjet{t}', b, lathe([(0.0, 0.16), (0.12, 0.16), (0.20, 0.04), (0.24, -0.26), (0.18, -0.30), (0.13, -0.20), (0.0, -0.18)][::-1], 12, 0), own, hull=0.8).xf(trs(tuple(e)))
    # The blades: a long knife each, its edge and tip in its Master's colour
    for k, l in enumerate((1.75, 2.35, 2.85, 2.65, 2.15)):
        fb = f'feather{t}{k}'
        fan = 0.10 + 0.16 * k
        r = Vector(at(0.9 + 1.1 * k))
        m = Matrix.Translation(r) @ trs((0, 0, -0.14 - 0.12 * k), (0.08 + 0.05 * k, 0, s * fan))
        W, TK = 0.27, 0.055
        # (x toward the body, y down its length)
        O = [(-0.16, 0.10), (0.16, 0.10), (W, -l * 0.30), (W * 1.05, -l * 0.62), (W * 0.62, -l * 0.86), (-W * 0.55, -l), (-W, -l * 0.80), (-W * 0.96, -l * 0.3)]
        O = [(s * x, y) for x, y in O]
        c = [Vector((s * x, y, 0)) for x, y in ((0.0, 0.10), (0.0, 0.10), (0.05, -l * 0.30), (0.06, -l * 0.62), (0.03, -l * 0.82), (-W * 0.42, -l * 0.94), (-0.05, -l * 0.78), (0.0, -l * 0.3))]
        n = len(O)
        V = [Vector((x, y, 0)) for x, y in O] + [q + Vector((0, 0, TK)) for q in c] + [q - Vector((0, 0, TK)) for q in c]
        F = []
        for i in range(n):
            j = (i + 1) % n
            F += [(i, j, n + j, n + i), (j, i, 2 * n + i, 2 * n + j)]
        tip = l
        white = coat('#ffffff', '#dfe9f2', '#98aebf', -9, 9, edge='#ffffff', edge_k=0.4, crease='#3c5468')
        dark = coat('#a4abb8', '#737a88', '#434956', -9, 9, edge='#e6ebf4', edge_k=0.5, crease='#14161e')

        def knife(v, nn, tag, ao, curv, r=r, m=m, l=l, inv=m.inverted(), body=white if s < 0 else dark, own=own):
            q = inv @ v
            k_ = -q.y / l
            c_ = body(v, nn, tag, ao, curv)
            return mix(c_, own(Vector((v.x, 4.9 if s < 0 else 5.0, v.z)), nn, tag, ao, curv), max(0, min(1, (k_ - 0.56) * 14)))
        add(f'blade{t}{k}', fb, (V, F), knife, sharp=12, hull=1, thin=0.004).xf(m)
        add(f'root{t}{k}b', fb, rbox(0.34, 0.40, 0.26, 0.05, 1), steel(r.y - 0.3, r.y + 0.3), hull=1).xf(Matrix.Translation(r) @ trs((0, -0.10, -0.10 - 0.12 * k * 0.5), (0, 0, s * fan)))


both(wing)

# ── To the kit's size, each piece in its bone's frame ───────────────────────
for q in P:
    at = ABS[q.bone]
    q.verts = [(v - at) / K for v in q.verts]
    if getattr(q, 'hub', None) is not None:
        q.hub = (q.hub - at) / K
    q.paint = (lambda f, at: lambda v, n, tag, ao, curv: f(v * K + at, n, tag, ao, curv))(q.paint, at)

GROUP = {'fan': 'body', 'prop': 'body', 'thighL': 'footL', 'thighR': 'footR'}
SC = finish(P, [(n, q, tuple(Vector(p) / K)) for n, q, p in BONES], 'GrandMaster', lambda b: GROUP.get(b, b))

# ── What is ever seen of it ─────────────────────────────────────────────────


def posed(gone=(), **r):
    """Each bone turned by its (x, y, z); the parts in `gone` are off."""
    M = {}
    for name, parent, p in BONES:
        q = trs(Vector(p) / K, r.get(name, (0, 0, 0)))
        if name in gone:
            q = Matrix.Translation((0, 400 + 40 * len(name) + ord(name[-5]), 0)) @ q
        M[name] = (M[parent] if parent else Matrix.Identity(4)) @ q
    return {n: M[n] @ Matrix.Translation(-ABS[n] / K) for n in M}


def flap(a, lag=0.0):
    return {'wingL': (0, 0, -a), 'wingR': (0, 0, a), **{f'feather{t}{k}': (0, 0, (-1 if t == 'L' else 1) * lag * (0.5 + 0.2 * k)) for t in 'LR' for k in range(5)}}


LEGS, ARMS = ('footLPart', 'footRPart'), ('armLPart', 'armRPart')
SEEN = [posed(('wings',)), posed(('wings',), head=(-0.2, 0.42, 0), armL=(0.28, 0, 0), armR=(-0.32, 0, 0)), posed(('wings', *ARMS), head=(0.18, -0.42, 0), footL=(0.25, 0, 0), footR=(0.25, 0, 0), thighL=(-0.57, 0, 0), thighR=(-0.57, 0, 0)),
        posed((*LEGS, *ARMS), **flap(0.12)), posed((*LEGS, *ARMS), head=(0, 0.4, 0), **flap(0.62, 0.2)), posed((*LEGS, *ARMS, 'headPart'), **flap(-0.40, -0.1)),
        # (the assembly: its feet alone, then the body on them)
        posed(('wings', *ARMS, 'headPart', 'bodyPart'))]
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
