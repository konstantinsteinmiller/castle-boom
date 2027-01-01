"""Everything on the dragon that is no skin: wings, horns, spikes, teeth, claws, eyes; and which bones each corner follows.

A part: v, f (four corners; three: the last twice), i/w (four bones and how much of each), c (paint),
g (where the corner is, seen from its root: horns and spikes grow with age), s (how far the wind bellies it),
k (eye, fire's way 0..1 from the chest to the mouth, thin skin the sun shines through)."""
import numpy as np
from shape import *

NB = len(BONES)
MIRROR = [INDEX[b[0][:-1] + ('L' if b[0][-1] == 'R' else 'R')] if b[0][-1] in 'RL' and b[0][:-1] + 'L' in INDEX else n for n, b in enumerate(BONES)]
RED, DARK, BELLY, SAIL, HORN, TIP, GUM, TOOTH = [np.array(c, float) for c in ((.235, .034, .026), (.050, .017, .022), (.62, .33, .13), (.52, .125, .035), (.30, .20, .115), (.045, .032, .032), (.36, .055, .05), (.80, .70, .50))]

def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): t = np.asarray(t)[..., None]; return a * (1 - t) + b * t
def four(W):
    """The four strongest bones of every corner."""
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); return i.astype(np.uint8), w / w.sum(1, keepdims=True)
def one(n, bone): W = np.zeros((n, NB)); W[:, INDEX[bone]] = 1; return W
def part(v, f, W, c, g=None, s=None, k=None):
    n = len(v); i, w = four(W); c = np.broadcast_to(c, (n, 3)).astype(float)
    return dict(v=np.asarray(v, float), f=np.asarray(f, int), i=i, w=w, c=c, g=np.zeros((n, 3)) if g is None else g, s=np.zeros(n) if s is None else s, k=np.zeros((n, 3)) if k is None else k)
def flip(p):
    i = np.array(MIRROR, np.uint8)[p['i']]; m = np.array([-1, 1, 1]); return dict(p, v=p['v'] * m, g=p['g'] * m, i=i, f=p['f'][:, ::-1][:, [1, 2, 3, 0]] if False else np.stack([p['f'][:, 0], p['f'][:, 3], p['f'][:, 2], p['f'][:, 1]], 1))
def join(ps):
    out = {}; n = 0; fs = []
    for p in ps: fs.append(p['f'] + n); n += len(p['v'])
    for k in ps[0]: out[k] = np.concatenate(fs if k == 'f' else [p[k] for p in ps])
    # (Three corners: the doubled one stands last.)
    f = out['f']; m = f[:, 0] == f[:, 1]; f[m] = f[m][:, [1, 2, 3, 0]]; m = f[:, 0] == f[:, 3]; f[m] = f[m][:, [0, 1, 2, 2]]; m = f[:, 1] == f[:, 2]; f[m] = f[m][:, [3, 0, 1, 1]]
    return out
def both(p): return join([p, flip(p)])

def tube(pts, rs, sides, per=4, flat=1.0, up=(0, 1, 0), ridge=None, tip=True, seams=True):
    """A bent cone. `flat`: its width across `up`, of its height. `ridge(t)`: how much thicker it is there."""
    P, R = curve(pts, rs, per); n = len(P); T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); u = np.array(up, float); V = []
    t = np.linspace(0, 1, n)
    for k in range(n):
        u = u - T[k] * (u @ T[k]); u /= np.linalg.norm(u); s = np.cross(T[k], u); r = R[k] * (1 + (ridge(t[k]) if ridge else 0))
        if k == n - 1 and tip: V.append(P[k][None]); break
        a = np.arange(sides) / sides * 2 * np.pi; V.append(P[k] + r * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * s * flat))
    f = []
    for k in range(n - 1):
        for a in range(sides):
            b = (a + 1) % sides; p0, p1 = k * sides + a, k * sides + b
            if k == n - 2 and tip: e = (n - 1) * sides; f.append((p0, p1, e, e))
            else: f.append((p0, p1, p1 + sides, p0 + sides))
    v = np.concatenate(V); return v, np.array(f), np.minimum(np.arange(len(v)) // sides, n - 1) / (n - 1)

# ─── Whose bone a corner of the skin follows ─────────────────────────────────
def segs():
    out = []
    kids = {}
    for n, p, a in BONES: kids.setdefault(p, []).append(n)
    chain = {'hips': 'tail1', 'chest': 'neck1', 'body': 'chest', 'arm': 'fore', 'fore': 'hand', 'leg': 'shin', 'shin': 'foot', 'foot': 'toes'}
    for n, p, a in BONES:
        if n[:-1] in ('eye', 'lid') or n in ('body', 'jaw') or n[:1] == 'f' and n[1] in 'ABCD': continue
        side = n[-1] if n[-1] in 'RL' and n[:-1] in ('arm', 'fore', 'hand', 'leg', 'shin', 'foot', 'toes') else ''; b = n[:-1] if side else n
        if b in TIPS: e = np.array(TIPS[b], float) * ((-1 if side == 'L' else 1), 1, 1)
        elif b in chain: e = AT[chain[b] + side]
        elif b[:4] in ('neck', 'tail'): e = AT.get(b[:4] + str(int(b[4]) + 1), AT['head'])
        else: e = np.array(a) + 0.1
        out.append((n, np.array(a, float), np.array(e, float)))
    return out
FAT = {'hips': 0.40, 'chest': 0.50, 'leg': 0.24, 'arm': 0.16, 'shin': 0.10, 'fore': 0.08, 'hand': 0.08, 'foot': 0.06, 'toes': 0.08, 'head': 0.20, 'neck1': 0.28, 'neck2': 0.22, 'neck3': 0.18, 'neck4': 0.16}

def follow(v, f):
    W = np.zeros((len(v), NB)); D = []; names = []
    for n, a, b in segs():
        d = b - a; t = np.clip(((v - a) @ d) / (d @ d), 0, 1); q = np.linalg.norm(v - a - t[:, None] * d, axis=1)
        fat = FAT.get(n[:-1] if n[-1] in 'RL' else n, 0.12 if n[:4] == 'tail' else 0.1); D.append(q - fat); names.append(n)
    D = np.array(D).T; W[:, [INDEX[n] for n in names]] = np.exp(-(D - D.min(1, keepdims=True)) / 0.055)
    # The trunk is long: chest and hips share it evenly
    t = smooth(-0.95, 0.25, v[:, 2]); core = W[:, INDEX['chest']] + W[:, INDEX['hips']]; W[:, INDEX['chest']] = core * t; W[:, INDEX['hips']] = core * (1 - t)
    # The head is one bone and the jaw another; the line between runs from the mouth's corner to the throat
    q = (v - HEAD) @ NOD / BIG
    low = (v - HEAD) @ NOD / BIG - HINGE; ang = np.arctan2(-low[:, 1], low[:, 2])
    skull = smooth(-0.14, 0.04, q[:, 2]) * (np.abs(q[:, 0]) < 0.4) * (np.abs(q[:, 1]) < 0.8)
    keep = W * (1 - skull)[:, None]; W = keep; W[:, INDEX['head']] += skull
    jaw = smooth(0.02, 0.20, ang) * smooth(-0.10, 0.06, low[:, 2]) * skull
    W[:, INDEX['jaw']] = jaw; W *= ((1 - jaw) / np.maximum(W.sum(1) - jaw, 1e-9))[:, None] * (np.arange(NB) != INDEX['jaw']) + (np.arange(NB) == INDEX['jaw'])
    # Evened out over the skin, so a joint bends and never folds
    e = np.unique(np.sort(np.concatenate([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 3]], f[:, [3, 0]]]), 1), axis=0); deg = np.bincount(e.ravel(), minlength=len(v))[:, None]
    stiff = (skull * (1 - 4 * jaw * (1 - jaw)))[:, None]
    for _ in range(7): a = np.zeros_like(W); np.add.at(a, e[:, 0], W[e[:, 1]]); np.add.at(a, e[:, 1], W[e[:, 0]]); W = W + (a / deg - W) * 0.5 * (1 - 0.9 * stiff)
    return W

def noise(p, k):
    """Soft blotches."""
    o = 0
    for a, b, c, d in ((1, .7, .3, 0), (-.6, 1.1, .5, 2), (.4, -.8, 1.2, 4)): o = o + np.sin(k * (a * p[:, 0] + b * p[:, 1] + c * p[:, 2]) + d + 1.7 * np.sin(k * .53 * (c * p[:, 0] + a * p[:, 1] - b * p[:, 2]) + d))
    return o / 3

def skin(v, f, field):
    _, n = field.at(v); a = np.abs(v) * (1, 0, 0) + v * (0, 1, 1); W = follow(v, f)
    q = (v - HEAD) @ NOD / BIG; head = smooth(-0.1, 0.05, q[:, 2])
    line = np.interp(v[:, 2], [p[2] for p in TAIL[::-1]] + [p[2] for p in NECK], [p[1] for p in TAIL[::-1]] + [p[1] for p in NECK]); up = v[:, 1] - line
    c = mix(RED, DARK, smooth(0.05, 0.95, n[:, 1]) * 0.75)
    c = mix(c, DARK, 0.65 * smooth(0.1, 0.6, noise(a * (1, .5, 1), 5.5)) * smooth(-0.4, 0.5, n[:, 1]))
    c = mix(c, c * 1.75 + (.03, .008, .0), smooth(0.25, 0.8, noise(a + 5, 9)) * 0.55)
    # Belly plates: pale, their gaps dark
    limb = W[:, [INDEX[b + s] for b in ('arm', 'fore', 'hand', 'leg', 'shin', 'foot', 'toes') for s in 'RL']].sum(1)
    width = np.interp(v[:, 2], [-4.2, -2.4, -0.8, 0.6, 1.7, 3.0], [0.02, 0.10, 0.20, 0.25, 0.16, 0.10])
    belly = smooth(1.25, 0.8, np.abs(v[:, 0]) / width) * smooth(-0.05, -0.45, n[:, 1]) * (1 - limb) * smooth(-4.0, -2.4, v[:, 2]) * (1 - head)
    U, _ = curve(UNDER, [1] * len(UNDER), 9); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(U, axis=0), axis=1))]) / 0.19; o = np.argsort(U[:, 2]); g = np.interp(v[:, 2], U[o, 2], L[o]); g = np.abs(2 * (g - np.floor(g)) - 1)
    c = mix(c, mix(BELLY, RED * 1.3, smooth(0.62, 0.98, g) * 0.75), belly * 0.92)
    # Head: dark muzzle and brow, pale jaw; the mouth inside
    c = mix(c, DARK, head * (0.55 * smooth(0.55, 1.0, q[:, 2]) + 0.35 * smooth(0.1, 0.17, q[:, 1])))
    jaw = W[:, INDEX['jaw']]; c = mix(c, BELLY * 0.8, jaw * head * smooth(-0.1, -0.7, n[:, 1]) * 0.8)
    m = n @ (NOD @ np.array([0, 1, 0])); inside = head * (np.abs(q[:, 0]) < 0.105) * np.maximum(smooth(0.35, 0.75, m) * jaw, smooth(-0.35, -0.75, m) * (1 - jaw)) * smooth(-0.02, 0.10, q[:, 2]) * (q[:, 1] < 0.0) * smooth(0.99, 0.93, q[:, 2])
    c = mix(c, GUM, inside)
    # Feet and wrists darken toward the claws
    for b in ('toes', 'foot'):
        for s in 'RL': c = mix(c, DARK, W[:, INDEX[b + s]] * 0.6)
    way = np.interp(v[:, 2], [0.3, 3.0, 3.6], [0.0, 0.8, 1.0]); k = np.zeros((len(v), 3)); k[:, 1] = way * np.maximum(belly * smooth(0.2, 0.7, v[:, 2]), np.maximum(inside, 0.55 * smooth(0.6, 0.95, np.abs(n[:, 0])) * smooth(1.6, 2.4, v[:, 2]) * (1 - head)))
    return dict(part(v, f, W, c, k=k), m=(1 - belly) * (1 - inside))

# ─── Wings ───────────────────────────────────────────────────────────────────
FINGERS = {x: [AT['handR'], AT[f'f{x}1R'], AT[f'f{x}2R'], np.array(TIPS[f'f{x}2'])] for x in 'ABCD'}
def fline(x):
    P = FINGERS[x]; mid = (P[2] + P[3]) / 2 + np.array({'A': (0.05, 0.02, 0.13), 'B': (0.09, 0.02, 0.10), 'C': (0.08, 0.02, 0.02), 'D': (0.05, 0.02, 0.0)}[x]); return [P[1], (P[1] + P[2]) / 2 + (0.02, 0.05, 0.02), P[2], mid, P[3]]
def along(pts, u):
    """The place at a share of a line's length."""
    P, _ = curve(pts, [1] * len(pts), 12); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); u = np.asarray(u) * L[-1]; return np.stack([np.interp(u, L, P[:, k]) for k in range(3)], -1)
def fweights(x, u):
    P = FINGERS[x]; j = np.linalg.norm(P[2] - P[1]) / (np.linalg.norm(P[2] - P[1]) + np.linalg.norm(P[3] - P[2])); W = np.zeros((len(u), NB)); t = smooth(j - 0.07, j + 0.07, u)
    W[:, INDEX[f'f{x}1R']] = 1 - t; W[:, INDEX[f'f{x}2R']] = t; return W

def sail(NU, NV, field):
    out = []
    def put(X, W, s, uu, vv, thin=1.0):
        n, m = X.shape[:2]; idx = np.arange(n * m).reshape(n, m); f = np.stack([idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]], -1).reshape(-1, 4)
        X = X + np.array([0, 0.11, 0]) * s[..., None]; p = X.reshape(-1, 3)
        # Paint: ember orange, darker at bones and rim, with veins that fan out
        rim = np.maximum(smooth(0.90, 1.0, uu), np.maximum(smooth(0.12, 0.0, vv), smooth(0.88, 1.0, vv)) * 0.8).ravel(); vein = (np.abs(np.sin((vv * 5.0 + 0.35 * np.sin(uu * 7 + vv * 3)) * np.pi)) ** 0.35).ravel()
        c = mix(SAIL, RED * 1.2, 0.35 + 0.35 * np.clip(noise(p, 3.1), -1, 1)); c = mix(c, DARK, 0.62 * rim); c = mix(c, DARK * 1.4, 0.45 * (1 - vein)); c = mix(c, RED * 0.8, 0.5 * smooth(0.35, 0.0, uu.ravel()))
        k = np.zeros((n * m, 3)); k[:, 2] = thin * (1 - 0.6 * rim); out.append(part(p, f, W.reshape(-1, NB), c, s=s.ravel(), k=k))
    # Between the fingers: a deep curve cut into the edge from tip to tip
    for a, b, deep in (('A', 'B', 0.20), ('B', 'C', 0.20), ('C', 'D', 0.20)):
        u, t = np.meshgrid(np.linspace(0, 1, NU), np.linspace(0, 1, NV), indexing='ij'); uu = u * (1 - deep * np.sin(np.pi * t) ** 0.8)
        X = along(fline(a), uu) * (1 - t)[..., None] + along(fline(b), uu) * t[..., None]
        W = fweights(a, uu.ravel()) * (1 - t).ravel()[:, None] + fweights(b, uu.ravel()) * t.ravel()[:, None]
        put(X, W, np.sin(np.pi * t) * np.sin(np.pi * np.clip(uu * 0.85, 0, 1)) * (1 if a != 'A' else 0.8), u, t)
    # From the last finger to the flank, hung on the arm
    flank = [(0.46, 0.27, 0.44), (0.44, 0.14, -0.35), (0.42, 0.06, -1.0), (0.32, 0.02, -1.70)]
    N2 = int(NV * 2.0); u, t = np.meshgrid(np.linspace(0, 1, NU), np.linspace(0, 1, N2), indexing='ij')
    A, E, H_ = AT['armR'], AT['foreR'], AT['handR']; top = [H_ + (0, -0.01, -0.03), (H_ + E) / 2 + (0, 0, -0.02), E + (0.02, -0.01, -0.05), (E + A) / 2 + (0, 0, -0.06), np.array(flank[0])]
    dline = [H_ + (0, -0.01, -0.03)] + fline('D'); end0, end1 = np.array(TIPS['fD2']), np.array(flank[-1]); trail = [end0, end0 * 0.68 + end1 * 0.32 + (0, 0.05, 0.62), end0 * 0.32 + end1 * 0.68 + (0, 0.04, 0.66), end1]
    L, Rr, T, Bt = along(dline, u[:, 0]), along(flank, u[:, 0]), along(top, t[0]), along(trail, t[0])
    X = L[:, None] * (1 - t)[..., None] + Rr[:, None] * t[..., None] + T[None] * (1 - u)[..., None] + Bt[None] * u[..., None] - (T[0] * ((1 - u) * (1 - t))[..., None] + T[-1] * ((1 - u) * t)[..., None] + Bt[0] * (u * (1 - t))[..., None] + Bt[-1] * (u * t)[..., None])
    # (Its root lies in the flank, a finger deep)
    r = X[:, -1]; d, g = field.at(r); X[:, -1] = r - g * (d + 0.035)[:, None]
    WD = fweights('D', u.ravel()); WB = np.zeros((u.size, NB)); z = smooth(-0.95, 0.25, X[:, -1, 2]); zz = np.repeat(z, N2); q = smooth(-1.4, -1.9, np.repeat(X[:, -1, 2], N2)); WB[:, INDEX['chest']] = zz; WB[:, INDEX['hips']] = (1 - zz) * (1 - q); WB[:, INDEX['tail1']] = (1 - zz) * q
    WA = np.zeros((u.size, NB)); arm = np.repeat(T[None], NU, 0).reshape(-1, 3); e = smooth(E[0] + 0.22, E[0] - 0.22, arm[:, 0]); sh = smooth(0.85, 0.50, arm[:, 0]); WA[:, INDEX['foreR']] = 1 - e; WA[:, INDEX['armR']] = e * (1 - sh); WA[:, INDEX['chest']] = e * sh
    h = ((1 - u) ** 2.2).ravel()[:, None]; s2 = smooth(0, 1, t).ravel()[:, None]; W = WA * h + (WD * (1 - s2) + WB * s2) * (1 - h)
    put(X, W, np.sin(np.pi * t) ** 0.8 * np.sin(np.pi * np.clip(u * 0.80, 0, 1)) * 1.5, u, t)
    # The little sail before the elbow
    front = [H_ + (-0.02, 0, 0.02), np.array((2.55, 0.52, 0.98)), np.array((1.45, 0.46, 0.92)), np.array((0.34, 0.34, 1.02))]; NF = max(3, NU // 3)
    u, t = np.meshgrid(np.linspace(0, 1, NF), np.linspace(0, 1, N2), indexing='ij'); bone = [H_, (H_ + E) / 2, E, (E + A) / 2, A + (-0.02, 0, 0)]; X = along(bone, t[0])[None] * (1 - u)[..., None] + along(front, t[0])[None] * u[..., None]
    x = X[..., 0].ravel(); e = smooth(E[0] + 0.5 * u.ravel() + 0.2, E[0] - 0.5 * u.ravel() - 0.2, x); sh = smooth(0.9, 0.42, x); W = np.zeros((u.size, NB)); W[:, INDEX['foreR']] = 1 - e; W[:, INDEX['armR']] = e * (1 - sh); W[:, INDEX['chest']] = e * sh
    put(X, W, np.sin(np.pi * t) * np.sin(np.pi * u * 0.5) * 0.25, u, t, 0.7)
    return both(join(out))

def bones_of_wing(sides, per):
    out = []
    for x in 'ABCD':
        pts = [FINGERS[x][0]] + fline(x); r0 = {'A': .058, 'B': .050, 'C': .046, 'D': .046}[x]
        v, f, t = tube(pts, [r0 * 1.0, r0, r0 * 0.60, r0 * 0.82, r0 * 0.42, 0.010], sides, per)
        L = np.linalg.norm(np.diff(curve(pts, [1] * len(pts), per)[0], axis=0), axis=1); s = np.concatenate([[0], np.cumsum(L)]); s0 = s[per]; u = np.clip((s - s0) / (s[-1] - s0), 0, 1)
        W = fweights(x, np.interp(t, np.linspace(0, 1, len(u)), u)); out.append(part(v, f, W, mix(mix(RED, DARK, 0.35) * np.ones((len(v), 1)), DARK, t)))
    return both(join(out))

# ─── What is hard: it sits in the skin, and grows with the years ─────────────
def spike(root, pts, rs, bone, sides, per, flat=1.0, up=(0, 1, 0), ridge=None, c0=HORN, c1=TIP, grow=True, cp=1.0):
    v, f, t = tube(pts, rs, sides, per, flat, up, ridge); return part(v, f, one(len(v), bone), mix(np.broadcast_to(c0, (len(v), 3)), c1, t ** cp), g=v - np.array(root, float) if grow else None)

def horns(sides, per):
    out = []; rings = lambda t: 0.09 * np.abs(np.sin(t * 34)) * (1 - t) ** 0.7
    a = H(0.105, 0.120, 0.00); out.append(spike(a, [a - (0.0, 0.05, -0.08), a + (0.05, 0.10, -0.16), a + (0.15, 0.22, -0.46), a + (0.21, 0.30, -0.82), a + (0.17, 0.45, -1.14)], [0.092, 0.084, 0.064, 0.040, 0.004], 'head', sides, per, ridge=rings))
    a = H(0.155, 0.020, 0.00); out.append(spike(a, [a - (0.05, 0, -0.05), a + (0.05, 0.0, -0.12), a + (0.16, 0.0, -0.34), a + (0.20, 0.06, -0.56)], [0.062, 0.054, 0.034, 0.003], 'head', sides, per, ridge=rings))
    for (x, y, z), l, b in (((0.142, -0.150, 0.10), 0.30, 'jaw'), ((0.128, -0.150, 0.34), 0.19, 'jaw')):
        a = J(x, y, z) ; out.append(spike(a, [a + (-0.03, 0.03, 0.02), a + (0.04, -0.02, -0.4 * l), a + (0.09, -0.02, -l)], [0.042, 0.032, 0.003], b, max(4, sides - 3), max(1, per - 1)))
    a = H(0.150, 0.165, 0.17); out.append(spike(a, [a - (0.02, 0.04, 0), a + (0.03, 0.05, -0.07), a + (0.05, 0.10, -0.20)], [0.046, 0.036, 0.003], 'head', max(4, sides - 3), max(1, per - 1)))
    return both(join(out))

def crest(sides, per):
    """Blades down the back, tall on the nape and shoulders, small on the tail; and the leaf at its end."""
    out = []; back = [(0, 1.19, 3.02), (0, 1.06, 2.72), (0, 0.84, 2.22), (0, 0.63, 1.70), (0, 0.52, 1.20), (0, 0.53, 0.5), (0, 0.46, -0.3), (0, 0.42, -1.0), (0, 0.29, -1.75), (0, 0.22, -2.5), (0, 0.15, -3.3), (0, 0.11, -4.2), (0, 0.08, -5.1), (0, 0.06, -6.0)]
    N = 30; q = np.linspace(0, 1, N) ** 0.94
    for k, u in enumerate(q):
        p = along(back, u); t = along(back, min(1, u + 0.01)) - along(back, max(0, u - 0.01)); t /= np.linalg.norm(t); n = np.array([0, -t[2], t[1]]); n = n if n[1] > 0 else -n
        h = np.interp(u, [0, .10, .30, .52, .75, 1], [0.15, 0.25, 0.29, 0.22, 0.15, 0.07]) * (1 if k % 2 == 0 else 0.78); b = h * 0.52
        z = p[2]; names = ['neck4', 'neck3', 'neck2', 'neck1']; 
        i = 'neck4' if z > 2.72 else 'neck3' if z > 2.22 else 'neck2' if z > 1.7 else 'neck1' if z > 1.15 else 'chest' if z > -0.35 else 'hips' if z > -1.55 else 'tail1' if z > -2.35 else 'tail2' if z > -3.2 else 'tail3' if z > -4.1 else 'tail4' if z > -5.05 else 'tail5'
        v, f, s = tube([p - n * 0.07, p + n * h * 0.30 + t * h * 0.14, p + n * h * 0.72 + t * h * 0.55, p + n * h + t * h * 1.05], [b, b * 0.80, b * 0.42, 0.003], sides, per, 0.30, up=t)
        out.append(part(v, f, one(len(v), i), mix(np.broadcast_to(HORN * 0.8, (len(v), 3)), TIP, s ** 0.8), g=v - p))
    pts = [(0, 0.03, -6.55), (0, 0.04, -6.80), (0, 0.05, -7.05), (0, 0.05, -7.35), (0, 0.04, -7.72)]
    v, f, s = tube(pts, [0.036, 0.10, 0.215, 0.15, 0.004], sides + 2, per + 1, 0.12, up=(1, 0, 0)); out.append(part(v, f, one(len(v), 'tail6'), mix(np.broadcast_to(RED, (len(v), 3)), DARK, s), g=(v - np.array(pts[0])) * 0.6))
    return join(out)

def claws(sides, per):
    out = []; T = AT['toesR']
    for x, z in TOES + ((0.0, -0.24),):
        q = T + np.array((x, -0.075 if z > 0 else -0.05, z)); d = np.array((x * 0.55, 0, z)); d /= np.linalg.norm(d)
        out.append(spike(q, [q - d * 0.05, q + d * 0.05 + (0, 0.018, 0), q + d * 0.145 + (0, -0.02, 0), q + d * 0.20 + (0, -0.085, 0)], [0.044, 0.042, 0.026, 0.003], 'toesR', sides, per, c0=TIP * 2.6, grow=False))
    w = AT['handR']; out.append(spike(w, [w + (-0.02, 0, 0.0), w + (0.0, 0.06, 0.13), w + (0.02, 0.05, 0.27), w + (0.03, -0.05, 0.38)], [0.066, 0.054, 0.034, 0.003], 'handR', sides, per, c0=TIP * 2.6))
    return both(join(out))

def teeth(sides, per):
    out = []; q = lambda t, a, b: a + (b - a) * t
    for n, z in enumerate((1.005, 0.93, 0.85, 0.76, 0.67, 0.58, 0.49, 0.41)):
        x = np.interp(z, [0.16, 0.42, 0.72, 0.94, 1.02], [0.146, 0.124, 0.088, 0.076, 0.046]); l = (0.085, 0.125, 0.07, 0.06, 0.085, 0.055, 0.05, 0.042)[n]
        a = H(x, -0.070, z); out.append(spike(a, [a + (0, 0.02, 0), a + (0.006, -l * 0.5, 0.004), a + (0.0, -l * 1.15, -0.018)], [0.021, 0.017, 0.002], 'head', sides, per, c0=TOOTH * 0.8, c1=TOOTH, grow=False))
    for n, z in enumerate((0.96, 0.88, 0.79, 0.70, 0.61, 0.52, 0.43)):
        x = np.interp(z, [0.04, 0.36, 0.70, 0.92, 1.0], [0.130, 0.116, 0.078, 0.050, 0.018]); l = (0.075, 0.105, 0.055, 0.07, 0.05, 0.045, 0.04)[n]
        a = J(x, -0.108, z); u = NOD @ rot('x', OPEN) @ np.array([0, 1, 0]); out.append(spike(a, [a - u * 0.02, a + u * l * 0.5, a + u * l * 1.1 + (0, 0, -0.012)], [0.020, 0.016, 0.002], 'jaw', sides, per, c0=TOOTH * 0.8, c1=TOOTH, grow=False))
    return both(join(out))

def tongue(sides, per):
    v, f, t = tube([J(0, -0.135, 0.10), J(0, -0.112, 0.34), J(0, -0.098, 0.60), J(0, -0.118, 0.84)], [0.075, 0.080, 0.062, 0.006], sides, per, 0.34, up=(1, 0, 0)); return part(v, f, one(len(v), 'jaw'), GUM * 1.25, k=np.stack([t * 0, t * 0 + 0.9, t * 0], 1))

def eyes(m, n):
    """A ball whose first rings are the slit of the pupil; the lid is a shell over it that turns down."""
    side = np.array([0.93, 0.16, 0.33]); side /= np.linalg.norm(side); up = np.array([0, 1, 0]) - side * side[1]; up /= np.linalg.norm(up); fwd = np.cross(side, up); V, C = [], []
    for k in range(n + 1):
        a = np.pi * k / n
        for j in range(m):
            t = 2 * np.pi * j / m; slit = np.interp(a, [0, 0.42, 1.1], [0.20, 0.30, 1.0]); d = np.cos(a) * side + np.sin(a) * (np.sin(t) * up + np.cos(t) * fwd * slit); V.append(EYE + d / np.linalg.norm(d) * EYE_R)
            C.append((.004, .003, .004) if a < 0.45 else (1.0, .62, .05) if a < 0.75 else (.95, .26, .02) if a < 1.05 else (.18, .02, .01))
    f = [(k * m + j, k * m + (j + 1) % m, (k + 1) * m + (j + 1) % m, (k + 1) * m + j) for k in range(n) for j in range(m)]; k = np.zeros((len(V), 3)); k[:, 0] = 1
    ball = part(V, np.array(f)[:, ::-1], one(len(V), 'eyeR'), np.array(C), k=k)
    # The lid at rest: over the top, behind the brow
    R = EYE_R * 1.10; V = []; M, L = max(6, m // 2), max(4, n // 2)
    for i in range(L + 1):
        for j in range(M + 1):
            b = np.pi * j / M; a = np.radians(28 + 118 * i / L); d = np.cos(b) * fwd + np.sin(b) * (np.sin(a) * up + np.cos(a) * side); V.append(EYE + d * R)
    f = [(i * (M + 1) + j, i * (M + 1) + j + 1, (i + 1) * (M + 1) + j + 1, (i + 1) * (M + 1) + j) for i in range(L) for j in range(M)]; lid = part(V, np.array(f), one(len(V), 'lidR'), DARK * 1.6)
    return both(ball), both(lid)

def build(field):
    ball, lid = eyes(20, 14)
    return {'sail': sail(17, 13, field), 'fingers': bones_of_wing(10, 5), 'horn': horns(12, 6), 'crest': crest(8, 3), 'claw': claws(8, 3), 'tooth': teeth(6, 2), 'mouth': tongue(12, 5), 'eye': ball, 'lid': lid}
