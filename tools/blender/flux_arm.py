"""
Flux's cannon as he sees it himself (roadmap #3d-flux-4): the one of flux.py,
rounder because it stands right in front of the eye, in the first-person view's
own place (src/game/models/hero.ts `buildArmGeometry`: slimmed to 0.8, lying
along -Z, its lip at z -0.345, the sight on top, the upper arm running back
toward the camera). The plasma in the bore is the game's (it swells with the
charge). One bone, never moved; the slots are named as in flux.py.

Run like the others; builds the scene "FluxArm". Exported without a SEEN list:
the weapon's hologram shows it from every side.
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
from master_parts import coat  # noqa: E402
from android_parts import *  # noqa: E402,F403

BONES = [('arm', None, (0, 0, 0))]
ORDER = ['arm']
THICK = 0.008
P = []
# (x, y, z) of the cannon -> the view: y runs back from the lip, +z is up
VIEW = Matrix.Translation((0, 0, -0.345)) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Diagonal((0.8, 1.05, 0.8, 1)) @ Matrix.Rotation(math.pi, 4, 'Y')
SEGS = 32


def add(name, geo, paint, m=VIEW, **k):
    k.setdefault('thin', 0.0012)
    p = Piece(name, 'arm', geo[0], geo[1], paint, tags=geo[2] if len(geo) > 2 else None, **k).xf(m)
    P.append(p)
    return p


def pearl():
    # (light from above: the paint's own shade runs from its belly to its top)
    return coat('#f7f6f3', '#f4f3f0', '#d9d8dc', -0.13, 0.10, edge='#ffffff', edge_k=0.0, crease='#5c5f78', ao_k=0.42)


def suit(y0, y1):
    return coat('#4a505e', '#3a3f4b', '#282c37', y0, y1, edge='#6a7286', edge_k=0.35, crease='#12141c', ao_k=0.6)


deep = flat('#252932')
black = gloss(coat('#23272f', '#161a22', '#0d1016', -0.14, 0.14, edge='#3a4250', edge_k=0.4, crease='#050608'), '#7f8698', 0.35, 0.84)


def gun(prof, segs=SEGS, cap=True):
    return lathe(prof, segs, 0, cap=cap)


def torus(R_, r, y, segs, n):
    ps = [(R_ + math.cos(TAU * i / n) * r, y + math.sin(TAU * i / n) * r) for i in range(n)]
    return lathe(ps + ps[:1], segs, 0, cap=False)


add('gunroot', gun([(0.0, 0.42), (0.068, 0.430), (0.040, 0.443), (0.0, 0.445)], 24), suit(-0.05, 0.05), outline=False, sharp=60)
add('buster:butt', gun([(0.06, 0.279), (0.1545, 0.279), (0.1535, 0.297), (0.150, 0.320), (0.145, 0.341), (0.138, 0.360), (0.129, 0.379), (0.118, 0.395), (0.106, 0.409), (0.092, 0.420), (0.078, 0.429), (0.062, 0.436), (0.0, 0.440)]), pearl(), sharp=60, hull=0.6)
add('gunband', gun([(0.10, 0.215), (0.157, 0.215), (0.161, 0.222), (0.1625, 0.236), (0.1625, 0.260), (0.160, 0.276), (0.155, 0.282), (0.10, 0.282)]), black, sharp=60, hull=0.6)
add('buster:barrel', gun([(0.09, 0.028), (0.1265, 0.030), (0.1305, 0.039), (0.134, 0.050), (0.1395, 0.067), (0.144, 0.085), (0.1485, 0.107), (0.152, 0.130), (0.1545, 0.155), (0.156, 0.180), (0.157, 0.218), (0.09, 0.218)]), pearl(), sharp=60, hull=0.6)
add('gunlip', gun([(0.076, 0.050), (0.076, 0.016), (0.079, 0.009), (0.084, 0.004), (0.092, 0.001), (0.100, 0.0), (0.108, 0.001), (0.116, 0.004), (0.121, 0.009), (0.124, 0.016), (0.1262, 0.032), (0.10, 0.050), (0.076, 0.050)], cap=False), black, sharp=60, hull=0.6)
add('core:gunring', torus(0.100, 0.0095, 0.002, SEGS, 6), flat('#ffa62a'), glow=True, outline=False)
add('gunbore', gun([(0.077, 0.014), (0.075, 0.030), (0.070, 0.050), (0.060, 0.066), (0.0, 0.070)], 28, cap=False), deep, outline=False)
P[-1].hub = VIEW @ Vector((0, 9.0, 0))
V, F = ellipsoid(1, 1, 1, 20, 10)
add('sight', ([Vector((v[0] * 0.036, v[1] * 0.052, v[2] * 0.016)) for v in V], F), black, VIEW @ Matrix.Translation((0, 0.165, 0.1515)), sharp=70, hull=0.6)
# The dark upper arm, back toward the camera
R = [(math.cos(a) * 0.07, s * (0.1 + math.sin(a) * 0.07)) for s, ks in ((-1, range(5, -1, -1)), (1, range(0, 6))) for a in (math.pi / 2 * k / 5 for k in ks)]
add('arm', lathe([(0.0 if r < 1e-4 else r, y) for r, y in R], 20, 0), suit(-0.05, 0.10), trs((0.02, 0.03, 0.26), (math.pi / 2 - 0.25, 0, 0)), sharp=70, hull=0.6)

finish(P, BONES, 'FluxArm', lambda b: 'arm')
SEEN = None
EXTRA = {}
