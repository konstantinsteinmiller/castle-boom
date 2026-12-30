"""
Castle Boom's own cast: the player's gunner, the enemy's cannoneer, the fire mage and the king. Built from the shared parts
(parts.py, people.py, townsfolk.py) with their own helmets, plumes, moustaches and hair, on one skeleton
(art-3d/sculpt/ref/cast.json). Colours: art-3d/sculpt/palettes.json.
"""

def without(F, *names):
    F.pieces = [q for q in F.pieces if q['name'] not in names]
    return F

def morion(F):
    """An open helmet with an upturned brim, a raised comb and a band: the face is all seen."""
    hl = U(ball((0, 1.030, -0.014), (0.128, 0.124, 0.146)), cone((0, 1.02, -0.020), (0, 0.935, -0.026), 0.129, 0.131), k=0.02)
    face_ = poly2([(-0.100, 1.040), (0.100, 1.040), (0.112, 0.985), (0.100, 0.840), (-0.100, 0.840), (-0.112, 0.985)])
    g = lambda P: np.maximum(np.where(P[:, 2] > 0.0, -face_(P[:, :2]), -1.0), 0.915 - P[:, 1])
    F.add('helm', where(shell(hl, -0.016, 0.0), g, k=0.003), 1150, w_head, 'metal', h=0.0042, smooth=14, plane=0.052)
    # The brim: drawn out to a point in front and behind, its sides turned up.
    lift = lambda P: 0.030 * np.clip((np.abs(P[:, 0]) - 0.02) / 0.16, 0, 1) ** 1.5
    def brim(P):
        x, z = P[:, 0] / 0.182, np.where(P[:, 2] > -0.014, (P[:, 2] + 0.014) / 0.228, (P[:, 2] + 0.014) / 0.212)
        return np.maximum((np.sqrt(x * x + z * z) - 1) * 0.182, np.abs(P[:, 1] - 1.044 - lift(P)) - 0.0075)
    br = Field(brim, (-0.20, 1.00, -0.24), (0.20, 1.12, 0.23))
    F.add('brim', cut(br, ball((0, 1.030, -0.014), (0.112, 0.124, 0.130)), k=0.002), 520, bone('head'), 'metal', h=0.0040, smooth=24, tone=lambda p, n: 1.10 if n[1] > 0 else 0.80)
    F.add('helmBand', where(shell(hl, -0.004, 0.0095), lambda P: np.maximum(np.abs(P[:, 1] - 1.066) - 0.0105, -P[:, 1]), k=0.002), 200, bone('head'), 'trim', h=0.0036, smooth=22)
    comb = [(0.106, 1.098), (0.066, 1.160), (0.004, 1.186), (-0.062, 1.180), (-0.118, 1.140), (-0.146, 1.082), (-0.10, 1.07), (0.06, 1.07)]
    F.add('comb', plate(comb, (0, 0, 0), (0, 0, 1), (0, 1, 0), 0.0130, 0.005), 160, bone('head'), 'trim', h=0.0038, smooth=20)
    F.add('strap', chain([(0.108, 0.955, 0.010, 0.0080), (0.094, 0.890, 0.048, 0.0075), (0.050, 0.8475, 0.086, 0.0075), (0.0, 0.838, 0.094, 0.0075)], k=0.003), 90, bone('head'), 'leather', h=0.0030, mirror=True, smooth=24)

def plume(F, k=1.0):
    """A thick feather crest: broad locks from the comb, up and over to the back of the neck."""
    L = []
    for z0, y0, my, mz, ty, tz, w in ((0.085, 1.120, 1.235, 0.120, 1.250, 0.030, 0.034), (0.055, 1.150, 1.290, 0.075, 1.300, -0.040, 0.040), (0.015, 1.165, 1.325, 0.010, 1.300, -0.130, 0.044),
                                      (-0.030, 1.165, 1.315, -0.075, 1.240, -0.215, 0.046), (-0.070, 1.150, 1.265, -0.150, 1.140, -0.262, 0.044), (-0.105, 1.115, 1.180, -0.195, 1.030, -0.262, 0.038)):
        up = lambda y: 1.12 + (y - 1.12) * k
        L.append(lock((0, y0, z0), (0, up(my), mz), (0, up(ty), tz), w, 0.030, (1, 0, 0), end=0.10))
        for q in (1, -1): L.append(lock((q * 0.006, y0, z0), (q * 0.030, up(my) - 0.022, mz - 0.006), (q * 0.036, up(ty) - 0.030, tz + 0.004), w * 0.72, 0.022, (1, 0, 0), end=0.08))
    F.add('plume', U(*L, k=0.006), 900, lambda p: mix(bone('head'), bone('hairB'), 0.75 * ramp(-p[2] + (p[1] - 1.15) * 0.8, 0.05, 0.28)), 'headCol', h=0.0046, smooth=16,
          tone=lambda p, n: 0.80 + 0.38 * ramp(p[1], 1.10, 1.30))

def moustache_(F, big=1.0):
    M = [lock((q * 0.003, 0.916, 0.134), (q * 0.040 * big, 0.902, 0.134), (q * 0.088 * big, 0.930, 0.104), 0.019 * big, 0.016, (q * 0.3, 0.2, 1), end=0.05) for q in (1, -1)]
    F.add('moustache', U(*M, k=0.004), 170, bone('head'), 'hair', h=0.003, smooth=16, tone=lambda p, n: 1.06)

def tassel_skirt(F):
    """A short padded skirt under the breastplate, cut in broad strips."""
    split_skirt(F, 1.02, 0.292, gap=0.0, tris=640, trim_tris=320)

def _soldier(char, jaw, nose, belly):
    F = Figure(char)
    human_head(F, jaw=jaw, nose=nose, brow=BROW_BUSHY, ears=False, tris=1700)
    morion(F)
    cuirass(F, 1.06, 1.06 + belly); plate_sleeve(F)
    pauldron(F, 1.04, 'metal', 'trim', tris=560, lames=1); bracers(F, 'leather', 'trim', 300); hands(F, 'hand', 1.06, 700)
    belt(F, [(0.436, 0.188, 0.156 + belly * 0.05, 0.146), (0.470, 0.184, 0.152 + belly * 0.05, 0.143), (0.506, 0.184, 0.152 + belly * 0.05, 0.144)], frame_buckle(F, 0.058, 0.052, 'gold'), 280)
    split_skirt(F, 1.03, 0.286, tris=700, trim_tris=360)
    trousers(F, 'bottom', 280); boots(F, 'boot', 480); boot_cuffs(F, 'shin', 280)
    return F

def gunner():
    F = _soldier('cast:gunner', 1.02, 1.05, 0.0)
    plume(F, 1.12)
    cape(F, 'cape', 700, 420)
    return F

def cannoneer():
    F = _soldier('cast:cannoneer', 1.12, 1.35, 0.07)
    plume(F, 0.92); moustache_(F, 1.12)
    return F

def battle_mage():
    F = pyro(); F.char = 'cast:mage'
    without(F, 'hood', 'hoodTrim', 'hair', 'head', 'eye', 'iris', 'pupil', 'glint', 'lash', 'lid', 'brow', 'mouth')
    human_head(F, jaw=0.98, nose=0.86, brow=BROW_FEM, lip=LIP_FEM, fem=True)
    hair_ponytail(F)
    return F

def king():
    F = sovereign(); F.char = 'cast:king'
    skull = human_head(Figure('cast:king'))[1]
    beard(F, skull, 0.725, 0.080, 760)
    return F

def linstock(P, lod):
    """The gunner's firing stick: a short stave with an iron fork that holds the burning match."""
    n = lod_n(lod, 7, 5)
    solid(P, rod_rows([(-0.260, 0.014, 0, 0, 0.7), (-0.240, 0.021, 0, 0, 0.9), (0.050, 0.019, 0.002, 0, 1.05), (0.380, 0.018, 0, 0.002, 1.0), (0.400, 0.024, 0, 0, 0.9)], n))
    ring_z = lambda z, r, m: [(r * math.cos(2 * math.pi * k / m), r * math.sin(2 * math.pi * k / m), z) for k in range(m)]
    solid(P, [row(ring_z(z, r, n), WP, 'gold', sh, axis=(0, 0, z)) for z, r, sh in ((0.385, 0.027, 0.8), (0.420, 0.031, 1.1), (0.440, 0.022, 1.2))])
    for q in (1, -1): wedge(P, (q * 0.016, 0, 0.430), (q * 0.020, 0, 0.540), (q, 0, 0), 0.022, 0.014, WP, 'gold', 1.0, bulge=0.022, tipshade=1.3)
    P.loft([row(ring_z(z, r, 5), WP, 'glow', s, axis=(0, 0, z)) for z, r, s in ((0.470, 0.012, 0.9), (0.500, 0.026, 1.1), (0.530, 0.018, 1.3))], 'glow', start=('pole', (0, 0, 0.455), WP, 'glow', 0.8), end=('pole', (0, 0, 0.560), WP, 'glow', 1.4))

HELD['linstock'] = linstock
FIGURES.update({'cast:gunner': gunner, 'cast:cannoneer': cannoneer, 'cast:mage': battle_mage, 'cast:king': king})
HELD_FINE.update({'cast:gunner': 'linstock', 'cast:cannoneer': 'linstock', 'cast:mage': 'staff'})
_SOLDIER = {**_KHEAD, **_BODY, **_PLATED, **dict(head=(360, 75), helm=150, brim=90, helmBand=0, comb=24, strap=14, plume=230, moustache=30, skirt=100, skirtTrim='inlay', bracerRim=0, hood=60, drape=110)}
LOW['cast:gunner'] = _SOLDIER
LOW['cast:cannoneer'] = _SOLDIER
LOW['cast:mage'] = {**LOW['look:trainerPyro'], **dict(head=(360, 75), hair=230, tail=80, tie=14)}
LOW['cast:king'] = {**LOW['kit:trainerSovereign'], **dict(beard=130, moustache=26)}
SLEEVED.add('cast:mage')
