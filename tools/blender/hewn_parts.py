"""
What is hewn: blocks of stone, ice or steel with struck-off corners, clusters of
crystals, stud heads (the Icebreaker Brute, the Lodestone Golem).

Set LIGHT before building: blocks and spikes come plain then, for the light
version, as cut facets do not thin out well.
"""
import math
import random
from mathutils import Matrix, Vector
from sculpt_kit import loft, ring
from master_parts import RIDGE, crystal, merge, moved

LIGHT = False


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
