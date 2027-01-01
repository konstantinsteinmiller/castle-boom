"""The dragon's measures: bones, and the solids that melt into its body. Game space: x to its side, y up, z ahead; metres of the grown one."""
import numpy as np

# ─── Bones: name -> (parent, place). The right wing and leg (x > 0); the left ones mirror them.
SPINE = [
    ('body', None, (0, 0, 0)), ('hips', 'body', (0, 0.02, -0.75)), ('chest', 'body', (0, 0.02, 0.35)),
    ('neck1', 'chest', (0, 0.16, 1.15)), ('neck2', 'neck1', (0, 0.36, 1.70)), ('neck3', 'neck2', (0, 0.62, 2.22)), ('neck4', 'neck3', (0, 0.88, 2.72)),
    ('head', 'neck4', (0, 1.06, 3.20)), ('jaw', 'head', (0, 0.955, 3.30)),
    ('tail1', 'hips', (0, 0.0, -1.55)), ('tail2', 'tail1', (0, -0.02, -2.35)), ('tail3', 'tail2', (0, -0.03, -3.20)), ('tail4', 'tail3', (0, -0.03, -4.10)),
    ('tail5', 'tail4', (0, -0.02, -5.05)), ('tail6', 'tail5', (0, 0.0, -6.0)),
]
SIDE = [
    ('arm', 'chest', (0.42, 0.42, 0.62)), ('fore', 'arm', (1.62, 0.50, -0.02)), ('hand', 'fore', (3.55, 0.56, 1.02)),
    ('fA1', 'hand', (3.68, 0.57, 1.00)), ('fA2', 'fA1', (5.75, 0.58, 0.72)),
    ('fB1', 'hand', (3.68, 0.555, 0.92)), ('fB2', 'fB1', (5.35, 0.555, -0.42)),
    ('fC1', 'hand', (3.62, 0.54, 0.86)), ('fC2', 'fC1', (4.42, 0.525, -0.98)),
    ('fD1', 'hand', (3.54, 0.525, 0.84)), ('fD2', 'fD1', (3.36, 0.49, -1.05)),
    ('leg', 'hips', (0.40, -0.10, -0.92)), ('shin', 'leg', (0.62, -0.80, -0.42)), ('foot', 'shin', (0.62, -1.32, -1.02)), ('toes', 'foot', (0.62, -1.70, -0.74)),
]
# (The eye's place is the skull's own frame turned by its nod: see `EYE`.)
SIDE += [('eye', 'head', (0.1796, 1.1316, 3.6655)), ('lid', 'eye', (0.1796, 1.1316, 3.6655))]
TIPS = {'fA2': (7.55, 0.56, -0.25), 'fB2': (6.55, 0.52, -2.05), 'fC2': (4.92, 0.47, -2.85), 'fD2': (3.10, 0.42, -2.80),
        'tail6': (0, 0.05, -7.0), 'head': (0, 1.00, 4.36), 'jaw': (0, 0.72, 4.22), 'toes': (0.62, -1.82, -0.32)}
BONES = SPINE + [(n + s, (p + s if p in dict((b[0], 1) for b in SIDE) else p), (x * (1 if s == 'R' else -1), y, z)) for s in 'RL' for n, p, (x, y, z) in SIDE]
INDEX = {b[0]: k for k, b in enumerate(BONES)}
AT = {b[0]: np.array(b[2], float) for b in BONES}

def curve(pts, rs, per):
    """A smooth line through points, with a radius to each."""
    P = np.array([[*map(float, p), float(r)] for p, r in zip(pts, rs)]); Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for n in range(len(P) - 1):
        a, b, c, d = Q[n:n + 4]
        for t in np.arange(per) / per: out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.array(out + [P[-1]]); return out[:, :3], np.maximum(out[:, 3], 1e-4)

# ─── The solid: a field of distances on a grid (x >= 0), into which forms melt.
class Field:
    def __init__(self, lo, hi, h):
        self.h = h; self.lo = np.array(lo, float); self.n = np.ceil((np.array(hi) - self.lo) / h).astype(int) + 1
        self.f = np.full(self.n, 9.0, np.float32)
        self.ax = [self.lo[k] + h * np.arange(self.n[k]) for k in range(3)]

    def window(self, lo, hi, pad):
        a = np.clip(np.floor((np.array(lo) - pad - self.lo) / self.h).astype(int), 0, self.n - 1)
        b = np.clip(np.ceil((np.array(hi) + pad - self.lo) / self.h).astype(int) + 1, 1, self.n)
        return tuple(slice(a[k], max(a[k] + 1, b[k])) for k in range(3))

    def points(self, w):
        return np.meshgrid(*[self.ax[k][w[k]].astype(np.float32) for k in range(3)], indexing='ij', sparse=True)

    def melt(self, w, d, k, cut=False):
        a = self.f[w]
        if cut:
            d = -d
            t = np.clip(0.5 - 0.5 * (a - d) / k, 0, 1)
            self.f[w] = a * (1 - t) + d * t + k * t * (1 - t)
        else:
            t = np.clip(0.5 + 0.5 * (d - a) / k, 0, 1)
            self.f[w] = d * (1 - t) + a * t - k * t * (1 - t)

    def cone(self, a, b, ra, rb, k=0.1, flat=(1, 1, 1), cut=False):
        """A limb from a to b; `flat`: thinner or wider along the axes."""
        a, b = np.array(a, float), np.array(b, float); r = max(ra, rb); fl = np.array(flat, float)
        w = self.window(np.minimum(a, b) - r * fl, np.maximum(a, b) + r * fl, k * 1.5 + 0.06)
        x, y, z = self.points(w); d = b - a; l2 = float(d @ d) or 1e-9
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2, 0, 1)
        q = np.sqrt(((x - a[0] - t * d[0]) / fl[0]) ** 2 + ((y - a[1] - t * d[1]) / fl[1]) ** 2 + ((z - a[2] - t * d[2]) / fl[2]) ** 2)
        self.melt(w, ((q - (ra + (rb - ra) * t)) * fl.min() ** 0.5).astype(np.float32), k, cut)

    def ball(self, c, r, k=0.1, cut=False, turn=None):
        c, r = np.array(c, float), np.array(r, float) * np.ones(3)
        big = np.full(3, r.max()) if turn is not None else r
        w = self.window(c - big, c + big, k * 1.5 + 0.06)
        x, y, z = (v - c[n] for n, v in enumerate(self.points(w)))
        if turn is not None:
            m = np.array(turn)
            x, y, z = (m[0, n] * x + m[1, n] * y + m[2, n] * z for n in range(3))
        q = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        self.melt(w, ((q - 1) * r.min()).astype(np.float32), k, cut)

    def path(self, pts, rs, k=0.1, flat=(1, 1, 1), cut=False, bands=None):
        """One smooth limb through all the points. `bands`: (how deep, how long, below which side): rings pressed into it, as belly plates."""
        P, R = curve(pts, rs, 9); r = float(R.max()); fl = np.array(flat, float)
        w = self.window(P.min(0) - r * fl, P.max(0) + r * fl, k * 1.5 + 0.06); x, y, z = self.points(w)
        best = np.full(np.broadcast_shapes(x.shape, y.shape, z.shape), 9.0, np.float32); run = 0.0
        for n in range(len(P) - 1):
            a, d = P[n], P[n + 1] - P[n]; l2 = float(d @ d) or 1e-9
            t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2, 0, 1)
            q = np.sqrt(((x - a[0] - t * d[0]) / fl[0]) ** 2 + ((y - a[1] - t * d[1]) / fl[1]) ** 2 + ((z - a[2] - t * d[2]) / fl[2]) ** 2) - (R[n] + (R[n + 1] - R[n]) * t)
            if bands: u = (run + t * l2 ** 0.5) / bands[1]; q = q + bands[0] * (1 - np.abs(2 * (u - np.floor(u)) - 1) ** 0.5)
            best = np.minimum(best, q.astype(np.float32)); run += l2 ** 0.5
        self.melt(w, best * float(fl.min()) ** 0.5, k, cut)

    def at(self, p):
        """The field at points (x mirrored), and which way it grows."""
        def tri(q):
            u = (q - self.lo) / self.h; i = np.clip(np.floor(u).astype(int), 0, self.n - 2); f = np.clip(u - i, 0, 1); out = 0
            for a in (0, 1):
                for b in (0, 1):
                    for c in (0, 1):
                        out = out + self.f[i[:, 0] + a, i[:, 1] + b, i[:, 2] + c] * np.abs(1 - a - f[:, 0]) * np.abs(1 - b - f[:, 1]) * np.abs(1 - c - f[:, 2])
            return out
        s = np.where(p[:, :1] < 0, -1, 1); q = p * np.concatenate([s, np.ones((len(p), 2))], 1); e = self.h
        g = np.stack([tri(np.abs(q + np.eye(3)[k] * e) if k == 0 else q + np.eye(3)[k] * e) - tri(np.abs(q - np.eye(3)[k] * e) if k == 0 else q - np.eye(3)[k] * e) for k in range(3)], 1)
        g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-9; g[:, :1] *= s
        return tri(q), g

def rot(ax, a):
    c, s = np.cos(a), np.sin(a)
    return np.array({'x': [[1, 0, 0], [0, c, -s], [0, s, c]], 'y': [[c, 0, s], [0, 1, 0], [-s, 0, c]], 'z': [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[ax])

HEAD = AT['head']
#: The head is drawn along +z from its joint, a third larger than life, and nods a little.
BIG = 1.34
NOD = rot('x', 0.12)
OPEN = 0.30
HINGE = np.array([0, -0.10, 0.10])
def H(x, y, z): return NOD @ (np.array([x, y, z], float) * BIG) + HEAD
def J(x, y, z): return H(*(rot('x', OPEN) @ (np.array([x, y, z], float) - HINGE) + HINGE))
EYE = H(0.134, 0.094, 0.335); EYE_R = 0.058 * BIG
NECK = [(0, 0.06, 0.80), (0, 0.17, 1.22), (0, 0.36, 1.70), (0, 0.62, 2.22), (0, 0.88, 2.72), (0, 1.03, 3.10)]
TAIL = [(0, 0.05, -0.9), (0, 0.0, -1.75), (0, -0.02, -2.5), (0, -0.03, -3.3), (0, -0.03, -4.2), (0, -0.02, -5.1), (0, 0.0, -6.05), (0, 0.04, -6.88)]

UNDER = [(0, 0.86, 3.02), (0, 0.72, 2.70), (0, 0.43, 2.24), (0, 0.14, 1.74), (0, -0.14, 1.30), (0, -0.50, 0.86), (0, -0.55, 0.40), (0, -0.33, -0.2), (0, -0.25, -0.8), (0, -0.18, -1.5), (0, -0.16, -2.4), (0, -0.15, -3.3)]

def body_field(h=0.022):
    f = Field((0, -2.02, -7.15), (3.95, 1.85, 4.95), h)
    # The trunk: a deep keeled chest, a drawn-in belly, strong hips
    f.ball((0, -0.05, 0.48), (0.47, 0.58, 0.88), 0.2)
    f.ball((0, -0.30, 0.66), (0.24, 0.38, 0.62), 0.2)
    f.ball((0, 0.07, -0.30), (0.37, 0.39, 0.85), 0.3)
    f.ball((0, 0.05, -0.92), (0.40, 0.39, 0.60), 0.25)
    f.path([(0, 0.34, 0.95), (0, 0.38, 0.45), (0, 0.33, -0.3), (0, 0.29, -1.0)], [0.15, 0.17, 0.15, 0.14], 0.2)
    # Neck: an S with a strong nape; tail
    f.path(NECK, [0.46, 0.33, 0.245, 0.195, 0.165, 0.150], 0.16, (0.90, 1.08, 1))
    f.path([(0.085, p[1] + r * 0.62, p[2]) for p, r in zip(NECK[1:], [0.33, 0.245, 0.195, 0.165, 0.150])], [0.17, 0.125, 0.10, 0.085, 0.08], 0.08)
    f.path(TAIL, [0.40, 0.29, 0.225, 0.175, 0.132, 0.095, 0.062, 0.030], 0.2, (0.90, 1.08, 1))
    # Belly plates: one band behind the other from the throat to the vent
    f.path(UNDER, [0.075, 0.085, 0.10, 0.125, 0.155, 0.185, 0.18, 0.17, 0.15, 0.13, 0.095, 0.06], 0.045, (1.45, 0.72, 1), bands=(0.045, 0.19))
    # Shoulder blades, and the flight muscles from them to the keel
    f.path([(0.24, 0.34, 0.95), (0.33, 0.38, 0.62), (0.34, 0.33, 0.10), (0.26, 0.26, -0.35)], [0.10, 0.20, 0.15, 0.07], 0.12)
    f.path([(0.36, 0.26, 0.62), (0.36, -0.05, 0.66), (0.22, -0.36, 0.72)], [0.20, 0.22, 0.14], 0.12, (0.9, 1, 1.35))
    # Arm and forearm of the wing: muscle on a long bone
    a, e, w = AT['armR'], AT['foreR'], AT['handR']
    f.path([(0.20, 0.36, 0.58), a, a + (e - a) * 0.5, e, e + (w - e) * 0.5, w], [0.20, 0.205, 0.135, 0.105, 0.078, 0.066], 0.14)
    f.path([a + (-0.05, 0.05, 0.10), a + (e - a) * 0.40 + (0, 0.06, 0.09), a + (e - a) * 0.85 + (0, 0.03, 0.04)], [0.13, 0.115, 0.045], 0.06)
    f.path([a + (0, -0.07, -0.02), a + (e - a) * 0.45 + (0, -0.05, -0.08), e + (-0.12, -0.02, -0.04)], [0.13, 0.10, 0.045], 0.06)
    f.ball(e, (0.115, 0.10, 0.115), 0.05); f.path([e + (0.03, 0.02, 0.04), e + (w - e) * 0.28 + (-0.02, 0.03, 0.05), e + (w - e) * 0.7], [0.085, 0.092, 0.045], 0.05)
    f.ball(w, (0.12, 0.085, 0.10), 0.05)
    # Leg: a great thigh, a lean shin, a heel off the ground, three toes ahead and one behind
    h_, n, k, t = AT['legR'], AT['shinR'], AT['footR'], AT['toesR']
    f.path([h_ + (-0.12, 0.10, -0.02), h_ + (n - h_) * 0.35 + (0, 0, -0.04), n], [0.28, 0.265, 0.125], 0.14, (0.80, 1, 1.12))
    f.ball(n + (0, 0, 0.025), (0.105, 0.12, 0.12), 0.05); f.path([n, n + (k - n) * 0.35 + (0, 0, -0.06), k], [0.115, 0.118, 0.062], 0.06)
    f.ball(k, 0.080, 0.05); f.path([k, t], [0.070, 0.080], 0.05); f.ball(t, (0.115, 0.080, 0.11), 0.05)
    f.path([t, t + np.array((0, 0.0, -0.14)), t + np.array((0, -0.05, -0.25))], [0.070, 0.056, 0.042], 0.03)
    for x, z in TOES:
        m = t + np.array((x * 0.55, 0.01, z * 0.55)); q = t + np.array((x, -0.075, z))
        f.path([t, m, q], [0.066, 0.064, 0.046], 0.03); f.ball(m + (0, 0.012, 0), 0.066, 0.025)
    # ─── The head: a long wedge, wide behind the eyes, a narrow muzzle, a hooked nose
    b = lambda *r: np.array(r) * BIG
    f.ball(H(0, 0.040, 0.10), b(0.172, 0.150, 0.27), 0.07)
    f.ball(H(0.128, -0.045, 0.12), b(0.075, 0.125, 0.165), 0.06)
    f.path([H(0, 0.050, 0.26), H(0, 0.032, 0.55), H(0, 0.004, 0.80), H(0, -0.004, 1.00)], b(0.150, 0.108, 0.084, 0.070), 0.06, (1.18, 0.86, 1))
    f.path([H(0, 0.150, 0.18), H(0, 0.112, 0.50), H(0, 0.078, 0.94)], b(0.035, 0.024, 0.022), 0.04)
    f.path([H(0.150, -0.045, 0.16), H(0.128, -0.052, 0.42), H(0.092, -0.058, 0.72), H(0.080, -0.058, 0.94), H(0.022, -0.082, 1.075)], b(0.046, 0.038, 0.032, 0.034, 0.028), 0.03)
    f.ball(H(0, -0.012, 1.02), b(0.060, 0.056, 0.066), 0.05)
    f.ball(H(0.056, 0.048, 0.985), b(0.036, 0.036, 0.075), 0.035)
    f.ball(H(0.078, 0.060, 1.022), b(0.018, 0.015, 0.030), 0.012, cut=True)
    # The brow stands over the eye and runs back; the cheekbone under it
    f.ball(H(0.176, 0.092, 0.340), b(0.058, 0.052, 0.082), 0.02, cut=True)
    f.path([H(0.066, 0.085, 0.58), H(0.118, 0.132, 0.43), H(0.146, 0.152, 0.28), H(0.128, 0.146, 0.08), H(0.090, 0.118, -0.08)], b(0.020, 0.034, 0.044, 0.050, 0.044), 0.028)
    f.path([H(0.100, 0.010, 0.62), H(0.152, 0.018, 0.42), H(0.186, 0.026, 0.22), H(0.170, 0.010, 0.02)], b(0.014, 0.026, 0.036, 0.040), 0.025)
    # The jaw, open, hinged under the cheek; and the skin of the throat behind it
    f.path([J(0.130, -0.125, 0.04), J(0.118, -0.140, 0.36), J(0.080, -0.140, 0.70), J(0.052, -0.132, 0.92), J(0.0, -0.128, 1.00)], b(0.062, 0.040, 0.030, 0.030, 0.030), 0.03)
    f.path([J(0, -0.160, 0.12), J(0, -0.158, 0.50), J(0, -0.150, 0.93)], b(0.075, 0.046, 0.034), 0.04, (1.45, 0.60, 1))
    f.path([J(0, -0.150, 0.16), J(0, -0.145, 0.02), (0, 0.80, 2.92)], b(0.085, 0.088, 0.075), 0.06, (1.25, 0.9, 1))
    return f
TOES = ((-0.21, 0.36), (0.02, 0.46), (0.24, 0.33))

class Blow:
    """Blows parts up along the body while edges are laid or thinned, so they get more of them; `back` undoes it."""
    def __init__(self, knots, by):
        self.zs = np.linspace(-8.2, 5.2, 4000); self.s = np.interp(self.zs, knots, by); self.Z = np.concatenate([[0], np.cumsum((self.s[1:] + self.s[:-1]) / 2 * np.diff(self.zs))])
    def line(self, z): return np.interp(z, [-7, -1, 1, 1.7, 2.22, 2.72, 3.2, 4.5], [0, 0, 0.1, 0.36, 0.62, 0.88, 1.0, 0.85])
    def out(self, v): k = np.interp(v[:, 2], self.zs, self.s); return np.stack([v[:, 0] * k, (v[:, 1] - self.line(v[:, 2])) * k, np.interp(v[:, 2], self.zs, self.Z)], 1)
    def back(self, v): z = np.interp(v[:, 2], self.Z, self.zs); k = np.interp(z, self.zs, self.s); return np.stack([v[:, 0] / k, v[:, 1] / k + self.line(z), z], 1)
