"""
The Frost Master, sculpted after the reference painting (img.png, roadmap
#3d-10): an ice crown on a white band, a black mask with cut cyan eyes, a white
breastplate with an oval core, crystals on shoulders and forearms, and claws of
ice on both hands. Same skeleton as every Master, so every pose moves him.

Run inside Blender:
    exec(compile(open(r'<repo>/tools/blender/frost_master.py').read(), 'frost', 'exec'), {'KIT': r'<repo>/tools/blender'})

It builds the scene "FrostMaster" (and touches no other); `export_sculpt.py`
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


def add(name, bone, geo, paint, **k):
    p = Piece(name, bone, geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k)
    P.append(p)
    return p


def both(fn):
    for sd, t in ((-1, 'L'), (1, 'R')):
        fn(sd, t)


def sky(y0, y1, **k):
    return coat('#a6e0ff', '#56b4f6', '#2f78d2', y0, y1, edge='#dcf6ff', edge_k=0.5, **k)


def blue(y0, y1, **k):
    return coat('#4f98f2', '#2f6bd6', '#1d3f98', y0, y1, edge='#9fd0ff', edge_k=0.45, **k)


def white(y0, y1, **k):
    return coat('#ffffff', '#e6f0fb', '#9db6da', y0, y1, edge='#ffffff', edge_k=0.6, crease='#3c5a94', **k)


def dark(y0, y1, **k):
    return coat('#3f4c72', '#29324f', '#171d33', y0, y1, edge='#7486b4', **k)


ICE = ice()
PALE = ice(foot='#6cbcf0', deep='#76c6f4', light='#e2faff', tip='#f6ffff')
BLADE = ice(foot='#3a98e2', deep='#4fb0ee', light='#d6f7ff', tip='#f4ffff', root=0.25)


def shard(name, bone, base, up, length, width, paint=ICE, hull=0.5, **k):
    return add(name, bone, crystal(base, up, length, width, **k), paint, glow=True, sharp=20, hull=hull, thin=0.011)


# ── Head ────────────────────────────────────────────────────────────────────

# The brow of the opening dips to a point between the eyes: that is his scowl
HG = helmet_geo([(0, 0.004), (0.086, 0.050), (0.164, 0.086), (0.176, 0.020), (0.168, -0.056), (0.112, -0.090), (0.108, -0.150), (0.074, -0.192), (0.0, -0.200)])
SHELL, LIP, MASK = sky(-0.04, 0.36), rgb('#bfe9ff'), rgb('#10141f')


def shell(v, n, tag, ao, curv):
    # Under the mouth the mask runs on over the helmet's rim, down to the throat
    if abs(v.x) < 0.150 and v.y < 0.050 and v.z > 0.05:
        return MASK
    return mix(LIP, rgb('#4f9fe0'), max(0, 0.2 - v.y) * 3) if tag > 0.5 else SHELL(v, n, tag, ao, curv)


add('helmet', 'head', HG, shell, sharp=50)

V, F = ellipsoid(0.19, 0.192, 0.196, 20, 12)
FACE = add('face', 'head', ([v + HC + Vector((0, -0.012, 0.002)) for v in V], F), coat('#1c2338', '#10141f', '#0a0d16', 0.0, 0.36, edge='#34405f', edge_k=0.5), outline=False)
face = onto(FACE)


def head_parts(sd, t):
    # Eyes: discs of light, cut off by the brow
    e = [(0.036, 0.170), (0.038, 0.142, 's'), (0.056, 0.116, 's'), (0.088, 0.106, 's'), (0.122, 0.116, 's'), (0.142, 0.146, 's'), (0.143, 0.184, 's'), (0.137, 0.222)]
    c = Vector((sd * 0.092, 0.160))
    add(f'eye{t}', 'head', plate(curve([(sd * q[0], *q[1:]) for q in e], 0.018), face, h=0.012, depth=0.012, bevel=0.005, grid=0.022),
        lambda v, n, tag, ao, curv: ramp([(0, '#e6ffff'), (0.4, '#8ffbff'), (0.8, '#34eaf6'), (1, '#19c4e6')], (Vector((v.x, v.y)) - c).length / 0.066), glow=True, outline=False)
    # Jaw guards: they frame the mask from the ear down to the chin
    g = [(0.112, 0.100), (0.170, 0.130), (0.196, 0.116), (0.190, 0.050), (0.158, -0.012), (0.110, -0.020)]
    add(f'cheek{t}', 'head', plate(curve([(sd * x, y) for x, y in g], 0.034), helm_front, h=0.021, depth=0.02, bevel=0.009, grid=0.030), coat('#c2ecff', '#7cc8f8', '#4690dc', -0.02, 0.14, edge='#eaf9ff', edge_k=0.6), hull=0.5)
    # Ear discs: white, with an oval of light
    m = trs((sd * 0.214, 0.178, -0.012), (0, 0, -sd * math.pi / 2))
    add(f'ear{t}', 'head', lathe([(0.0, -0.02), (0.082, -0.02), (0.086, 0.018), (0.076, 0.034), (0.054, 0.036), (0.047, 0.027), (0.0, 0.027)], 16, 0.006), white(0.09, 0.27)).xf(m)
    add(f'earlight{t}', 'head', lathe([(0.0, 0.020), (0.036, 0.022), (0.034, 0.034), (0.020, 0.042), (0.0, 0.044)], 14, 0.005, sx=1.12, sz=0.72), lambda v, n, tag, ao, curv: ramp([(0, '#2fc4ee'), (1, '#a4fbff')], (v.y - 0.14) / 0.07), glow=True, outline=False).xf(m)


both(head_parts)

# The crown: a white band round the brow, spikes of ice standing in it
band = trs((0, 0.312, -0.006), (-0.06, 0, 0))
add('band', 'head', lathe([(0.196, -0.030), (0.226, -0.034), (0.242, -0.022), (0.246, 0.0), (0.240, 0.022), (0.224, 0.032), (0.196, 0.030)], 26, 0.006, n=2.2, cap=False), white(0.27, 0.35), sharp=50, hull=0.7, thin=0.004).xf(band)
V, F = ellipsoid(0.196, 0.120, 0.196, 24, 8)
add('skull', 'head', (V, F), white(0.24, 0.44), hull=0.4).xf(trs((0, 0.318, -0.012)))


def spike(name, deg, r, length, width, out, seed, paint=ICE, y=0.312, **k):
    """A spike `deg` round from the front, leaning `out` from upright."""
    a = math.radians(deg)
    d = Vector((math.sin(a), 0, math.cos(a)))
    shard(name, 'head', Vector((0, y, -0.006)) + d * r, d * out + Vector((0, 1, 0)), length, width, paint, side=(math.cos(a), 0, -math.sin(a)), seed=seed, **k)


# Tall ones, uneven as ice grows
for i, (deg, l, w, o) in enumerate([(0, 0.450, 0.056, 0.04), (-34, 0.310, 0.045, 0.20), (37, 0.330, 0.046, 0.22), (-72, 0.400, 0.052, 0.38), (75, 0.385, 0.052, 0.40),
                                    (-122, 0.290, 0.048, 0.40), (124, 0.300, 0.050, 0.40), (-160, 0.335, 0.050, 0.26), (163, 0.285, 0.048, 0.28)]):
    spike(f'spike{i}', deg, 0.196, l, w, o, i + 1, shoulder=0.34)
# Short ones, close together in front of them: the jagged foot of the crown
for i in range(14):
    deg = (i + 0.5) * 360 / 14
    spike(f'jag{i}', deg, 0.212, 0.140 + 0.060 * ((i * 7) % 5) / 4, 0.043, 0.20, 40 + i, PALE, shoulder=0.40, hull=0.45, foot=0.95, sides=4)

for q in P:
    q.xf(trs(s=(1.13, 1.13, 1.13)))

# ── Torso ───────────────────────────────────────────────────────────────────
add('neck', 'chest', lathe([(0.070, 0.185), (0.074, 0.212), (0.064, 0.222), (0.074, 0.232), (0.070, 0.262)], 13, 0.003, cap=False), dark(0.16, 0.26), outline=False)
T = [(-0.108, 0.104, 0.084, 0.0), (-0.098, 0.130, 0.106, 0.0), (-0.070, 0.154, 0.122, 0.004), (-0.030, 0.178, 0.136, 0.008), (0.020, 0.199, 0.148, 0.012),
     (0.070, 0.212, 0.156, 0.012), (0.115, 0.208, 0.152, 0.008), (0.152, 0.184, 0.136, 0.002), (0.178, 0.148, 0.114, 0.0), (0.192, 0.106, 0.090, 0.0)]
add('chest', 'chest', loft([ring(y, rx, rz, cz, 2.5, 24) for y, rx, rz, cz in T]), blue(-0.12, 0.19), sharp=60)
front = onto(Piece('fine', 'chest', *loft([ring(y, rx, rz, cz, 2.5, 96) for y, rx, rz, cz in spline(T)]), None), fallback=0.05)
add('collar', 'chest', lathe([(0.080, 0.160), (0.128, 0.172), (0.124, 0.198), (0.094, 0.212), (0.080, 0.200)], 24, 0.006, sz=0.88, cap=False), sky(0.15, 0.22))


def pec(sd, t):
    # The blue halves of the breastplate, hung round the white middle
    o = [(0.100, 0.150), (0.160, 0.120), (0.182, 0.060, 's'), (0.182, -0.020, 's'), (0.150, -0.080), (0.080, -0.062), (0.106, 0.010, 's'), (0.110, 0.070, 's')]
    add(f'pec{t}', 'chest', plate(curve([(sd * q[0], *q[1:]) for q in o], 0.03), front, h=0.018, depth=0.018, bevel=0.009, grid=0.04), sky(-0.08, 0.15), hull=0.5)


both(pec)
w = [(0, 0.158), (0.082, 0.156), (0.097, 0.070, 's'), (0.092, 0.0, 's'), (0.064, -0.074), (0.0, -0.094)]
add('plate', 'chest', plate(curve(w + [(-q[0], *q[1:]) for q in w[-2:0:-1]], 0.03), front, h=0.012, depth=0.016, bevel=0.006, grid=0.045), white(-0.10, 0.15), hull=0.5)
oval = lambda rx, ry: [Vector((math.cos(TAU * i / 22) * rx, 0.040 + math.sin(TAU * i / 22) * ry)) for i in range(22)]  # noqa: E731
over = lambda k: (lambda x, y: front(0, 0.040) + k - 0.9 * x * x)  # noqa: E731
add('corering', 'chest', plate(oval(0.050, 0.066), over(0.012), h=0.010, depth=0.03, bevel=0.006, grid=0.03), blue(-0.03, 0.11), outline=False)
add('core', 'chest', plate(oval(0.038, 0.053), over(0.020), h=0.006, depth=0.02, bevel=0.005, grid=0.02, dome=0.020), coat('#ffffff', '#eef8ff', '#a6cdf0', -0.02, 0.10), hull=0.6)


def pauldron(sd, t):
    # A white ball in a blue cup, crystals breaking out of its back and side
    at = trs((sd * 0.298, 0.100, -0.004), (0, 0, -sd * 0.42))
    add(f'pad{t}', 'chest', ellipsoid(0.106, 0.098, 0.110, 20, 12), white(0.0, 0.19)).xf(at)
    add(f'padcup{t}', 'chest', lathe([(0.084, -0.056), (0.110, -0.050), (0.119, -0.034), (0.118, -0.012), (0.106, -0.004), (0.090, -0.010)], 20, 0.006, cap=False), sky(0.0, 0.14), hull=0.5).xf(at)
    for i, (x, y, z, dx, dy, dz, l, wd) in enumerate([
            (0.052, 0.056, -0.034, 0.62, 1.0, -0.22, 0.285, 0.048), (0.016, 0.066, -0.052, 0.20, 1.0, -0.42, 0.215, 0.040), (0.082, 0.030, -0.030, 1.0, 0.62, -0.18, 0.205, 0.040),
            (0.070, 0.044, -0.070, 0.72, 0.8, -0.85, 0.185, 0.038), (0.078, 0.040, 0.026, 0.95, 0.85, 0.32, 0.130, 0.030)]):
        shard(f'padice{i}{t}', 'chest', (sd * (0.292 + x), 0.100 + y, z), (sd * dx, dy, dz), l, wd, side=(0, 0, 1), seed=60 + i + (10 if sd > 0 else 0), shoulder=0.4)


both(pauldron)

# His back: a cold pack, its vents lit, ice grown over it
back = trs((0, 0.050, -0.158), (0.10, 0, 0))
add('pack', 'chest', rbox(0.200, 0.185, 0.070, 0.022), white(-0.04, 0.14)).xf(back)
for i in range(3):
    add(f'slit{i}', 'chest', rbox(0.116 - 0.014 * i, 0.018, 0.02, 0.006, 1), lambda v, n, tag, ao, curv: ramp([(0, '#d8ffff'), (1, '#36d2f4')], abs(v.x) / 0.06), glow=True, outline=False).xf(back @ trs((0, 0.046 - 0.044 * i, -0.031)))
for i, (x, l, dx) in enumerate([(-0.066, 0.20, -0.34), (0.0, 0.17, 0.05), (0.068, 0.23, 0.30)]):
    shard(f'backice{i}', 'chest', (x, 0.112, -0.166), (dx, 1, -0.75), l, 0.036, side=(1, 0, 0), seed=90 + i, shoulder=0.4)

add('waist', 'spine', lathe([(0.0, -0.080), (0.100, -0.080), (0.106, -0.030), (0.094, -0.018), (0.108, -0.004), (0.110, 0.095), (0.0, 0.100)], 16, 0.004, sz=0.86), dark(-0.08, 0.1), sharp=60)
H = [(0.066, 0.132, 0.110), (0.044, 0.152, 0.124), (0.008, 0.158, 0.128), (-0.030, 0.142, 0.122), (-0.064, 0.100, 0.108), (-0.090, 0.060, 0.086), (-0.100, 0.030, 0.050)]
PELVIS = add('pelvis', 'hips', loft([ring(y, rx, rz, 0, 2.4, 24) for y, rx, rz in H]), blue(-0.1, 0.08), sharp=60)
add('beltline', 'hips', lathe([(0.118, 0.046), (0.150, 0.044), (0.158, 0.054), (0.154, 0.072), (0.140, 0.080), (0.118, 0.080)], 20, 0.005, sz=0.83, cap=False), sky(0.03, 0.08), hull=0.5)
add('codpiece', 'hips', plate(curve([(-0.060, 0.036), (0.060, 0.036), (0.070, 0.006), (0.026, -0.076), (-0.026, -0.076), (-0.070, 0.006)], 0.03), onto(PELVIS, fallback=0.07), h=0.012, depth=0.02, bevel=0.007, grid=0.04), sky(-0.10, 0.05), hull=0.5)

# ── Arms: a claw of ice on each ─────────────────────────────────────────────


def arm(sd, t):
    sh, el = f'shoulder{t}', f'elbow{t}'
    add(f'arm{t}', sh, lathe([(0.0, -0.02), (0.056, -0.03), (0.056, -0.088), (0.048, -0.096), (0.056, -0.104), (0.053, -0.215), (0.0, -0.225)], 13, 0.005), dark(-0.22, 0.0), hull=0.6)
    add(f'gauntlet{t}', el, lathe([(0.0, 0.046), (0.058, 0.046), (0.084, 0.030), (0.102, -0.010), (0.116, -0.070), (0.120, -0.130), (0.108, -0.160), (0.0, -0.170)], 18, 0.010), sky(-0.18, 0.05), sharp=45)
    add(f'elbowring{t}', el, lathe([(0.042, 0.060), (0.072, 0.058), (0.080, 0.048), (0.078, 0.030)], 18, 0.005, cap=False), blue(0.0, 0.06), hull=0.5)
    # The hand: a white mitt with a raised cuff
    add(f'cuff{t}', el, lathe([(0.100, -0.118), (0.128, -0.120), (0.142, -0.132), (0.144, -0.160), (0.132, -0.176), (0.100, -0.176)], 20, 0.006, cap=False), white(-0.18, -0.11), hull=0.9, thin=0.004)
    V, F = ellipsoid(0.114, 0.092, 0.106, 18, 10)
    add(f'hand{t}', el, (V, F), white(-0.32, -0.15)).xf(trs((0, -0.214, 0.004)))
    # Three long claws, hooked towards the PALM (behind the hanging hand: raised
    # to strike, the tips point forward and down, never up), and a thumb on the inside
    for i, (x, z, dx, l) in enumerate([(-0.074, -0.010, -0.26, 0.385), (0.004, -0.030, 0.02, 0.430), (0.078, -0.006, 0.28, 0.385)]):
        shard(f'claw{i}{t}', el, (x, -0.250, z), (dx, -1, -0.02), l, 0.048, BLADE, side=(-dx * 0.7, 0, -1), sides=4, shoulder=0.22, foot=0.82, cuts=(0.48, 0.75), bend=0.30, flat=0.72, seed=100 + i, lean=0.0)
        add(f'socket{i}{t}', el, ellipsoid(0.048, 0.034, 0.048, 12, 7), blue(-0.30, -0.22), hull=0.5).xf(trs((x * 0.96, -0.252, z), (0, 0, dx * 0.8)))
    shard(f'thumb{t}', el, (-sd * 0.092, -0.205, -0.036), (-sd * 0.75, -1, -0.35), 0.220, 0.036, BLADE, side=(sd * 0.3, 0, -1), sides=4, shoulder=0.25, foot=0.82, cuts=(0.6,), bend=0.16, flat=0.72, seed=104, lean=0.0)
    # Crystals along the outside of the forearm, swept back to the elbow
    for i, (y, z, l, wd, up) in enumerate([(-0.110, 0.020, 0.200, 0.038, 0.95), (-0.082, -0.046, 0.235, 0.042, 1.15), (-0.040, 0.006, 0.150, 0.032, 1.05), (-0.126, -0.062, 0.140, 0.032, 0.55)]):
        shard(f'armice{i}{t}', el, (sd * 0.090, y, z), (sd, up, z * 3), l, wd, side=(0, 0, 1), seed=120 + i + (10 if sd > 0 else 0), shoulder=0.42)


both(arm)

# ── Legs ────────────────────────────────────────────────────────────────────


def leg(sd, t):
    hip, knee = f'hip{t}', f'knee{t}'
    add(f'hipball{t}', hip, ellipsoid(0.076, 0.072, 0.076, 14, 8), dark(-0.07, 0.07), hull=0.5)
    add(f'thigh{t}', hip, lathe([(0.0, -0.01), (0.066, -0.02), (0.067, -0.085), (0.058, -0.094), (0.066, -0.103), (0.060, -0.235), (0.0, -0.24)], 13, 0.005), dark(-0.24, 0.0), hull=0.6)
    add(f'shin{t}', knee, lathe([(0.0, -0.010), (0.080, -0.010), (0.088, -0.040), (0.096, -0.110), (0.106, -0.180), (0.108, -0.235), (0.0, -0.240)], 16, 0.006, sz=1.03), blue(-0.24, 0.0), sharp=45)
    # Knee: a white cup, drawn up to a point in front
    add(f'kneering{t}', knee, lathe([(0.060, 0.022), (0.084, 0.024), (0.100, 0.012), (0.104, -0.010), (0.094, -0.028), (0.070, -0.030)], 16, 0.006, cap=False), white(-0.03, 0.03), hull=0.5)
    o = [(0, 0.106), (0.040, 0.060), (0.064, 0.012, 's'), (0.050, -0.040, 's'), (0.0, -0.058, 's'), (-0.050, -0.040, 's'), (-0.064, 0.012, 's'), (-0.040, 0.060)]
    add(f'kneecap{t}', knee, plate(curve(o, 0.03), lambda x, y: 0.098 - 4.2 * x * x + 0.05 * y, h=0.022, depth=0.036, bevel=0.010, grid=0.04, dome=0.006), white(-0.06, 0.10), hull=0.6)
    # Ankle: a thick white cuff, lower at the heel
    add(f'ankle{t}', knee, lathe([(0.090, -0.024), (0.116, -0.026), (0.128, -0.012), (0.128, 0.012), (0.116, 0.026), (0.090, 0.024)], 18, 0.007, cap=False), white(-0.23, -0.15), hull=0.5).xf(trs((0, -0.192, 0.004), (0.20, 0, 0), (1, 1, 1.02)))
    # The boot hangs on the ankle joint (drawn from the knee)
    foot, A = f'foot{t}', 0.225
    B = -0.309
    S = [(-0.112, 0.040, -0.262), (-0.100, 0.066, -0.238), (-0.066, 0.088, -0.205), (-0.010, 0.097, -0.176), (0.050, 0.102, -0.180), (0.096, 0.104, -0.190), (0.134, 0.101, -0.203),
         (0.170, 0.090, -0.220), (0.196, 0.070, -0.240), (0.212, 0.044, -0.260), (0.217, 0.018, -0.278)]
    add(f'boot{t}', foot, loft([foot_cut(z, rx, A + top, A + B) for z, rx, top in S]), blue(A - 0.32, A - 0.17), sharp=60)
    sole = [(0.052, -0.122, 's'), (0.110, -0.096, 's'), (0.112, 0.030, 's'), (0.114, 0.130, 's'), (0.086, 0.230, 's')]
    # (0.955: the two soles stand 4 mm apart, never through each other)
    sole = [(x * 0.955, z, s) for x, z, s in sole]
    o = curve([(x, z, 's') for x, z, _ in sole] + [(-x, z, 's') for x, z, _ in sole[::-1]], 0.052)
    V, F = plate(o, lambda x, y: 0.0, h=0.0, depth=0.034, bevel=0.006, grid=0)
    n, c0 = len(o), len(V)
    V.append(Vector((0, 0.05, -0.034)))
    F += [(c0, (i + 1) % n, i) for i in range(n)]
    add(f'sole{t}', foot, ([Vector((v.x, v.z - 0.301 + A, v.y)) for v in V], F), coat('#d4ecff', '#a4c8ec', '#6d93c8', A - 0.34, A - 0.30))


both(leg)

SC = finish(P, BONES, 'FrostMaster', lambda b: 'torso' if b in TORSO else b)
print('pieces', len(P), 'triangles', sum(sum(len(f) - 2 for f in p.faces) for p in P))
print(sorted(((sum(len(f) - 2 for f in p.faces), p.name) for p in P), reverse=True)[:14])
