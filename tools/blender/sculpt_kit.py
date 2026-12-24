"""
Modelling kit for the sculpted bosses (runs inside Blender, 4.x).

Everything is authored in the GAME's bone space (x across, y up, z forward,
the units of src/game/models/bosses.ts) and turned into Blender's z-up space
only when an object is made, so a number here is the same number in the game.

A Piece is one closed shell of one colour family on one bone. Colour borders
are piece borders: that keeps vertex paint crisp without a texture.
"""
import bpy
import bmesh
import math
import random
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

TAU = math.pi * 2


# ── Colour ──────────────────────────────────────────────────────────────────

def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lin(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mix(a, b, k):
    k = max(0.0, min(1.0, k))
    return tuple(p + (q - p) * k for p, q in zip(a, b))


def ramp(stops, t):
    """stops: [(t, '#hex')…] ascending."""
    if t <= stops[0][0]:
        return rgb(stops[0][1])
    for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
        if t <= t1:
            return mix(rgb(c0), rgb(c1), (t - t0) / max(1e-6, t1 - t0))
    return rgb(stops[-1][1])


# ── Pieces ──────────────────────────────────────────────────────────────────

class Piece:
    def __init__(self, name, bone, verts, faces, paint, glow=False, outline=True, sharp=38, tags=None, hull=0.45, thin=0.003):
        self.name, self.bone, self.verts, self.faces = name, bone, [Vector(v) for v in verts], faces
        self.paint, self.glow, self.outline, self.sharp = paint, glow, outline, sharp
        self.tags = tags      # per-vertex float (a flame's height, …)
        self.thin = thin      # the outline is drawn this much finer (m)
        self.hull = hull      # how much of its triangles the outline keeps

    def xf(self, m):
        self.verts = [m @ v for v in self.verts]
        return self

    def bvh(self):
        return BVHTree.FromPolygons(self.verts, self.faces)


def trs(p=(0, 0, 0), r=(0, 0, 0), s=(1, 1, 1)):
    """three.js order: scale, then XYZ euler (intrinsic), then move."""
    rx, ry, rz = (Matrix.Rotation(a, 4, ax) for a, ax in zip(r, 'XYZ'))
    return Matrix.Translation(p) @ rx @ ry @ rz @ Matrix.Diagonal((*s, 1))


def loft(rings, cap0=True, cap1=True):
    """Closed rings of equal length, skinned with quads; the ends fanned."""
    n = len(rings[0])
    V = [Vector(p) for r in rings for p in r]
    F = []
    for i in range(len(rings) - 1):
        for j in range(n):
            k = (j + 1) % n
            F.append((i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j))
    for on, at in ((cap0, 0), (cap1, len(rings) - 1)):
        if on:
            c = sum((Vector(p) for p in rings[at]), Vector()) / n
            V.append(c)
            for j in range(n):
                k = (j + 1) % n
                a, b = at * n + j, at * n + k
                F.append((len(V) - 1, b, a) if at == 0 else (len(V) - 1, a, b))
    return V, F


def sup(a, rx, rz, n=2.0):
    """A point of a superellipse (n = 2 an ellipse, higher = boxier)."""
    c, s = math.cos(a), math.sin(a)
    return (rx * math.copysign(abs(c) ** (2 / n), c), rz * math.copysign(abs(s) ** (2 / n), s))


def ring(y, rx, rz, cz=0.0, n=2.0, segs=24, cx=0.0):
    out = []
    for j in range(segs):
        x, z = sup(TAU * j / segs, rx, rz, n)
        out.append((cx + x, y, cz + z))
    return out


def round_poly(pts, r, seg=2, closed=False):
    """Round the inner corners of a polyline (a lathe profile's bevels)."""
    out = []
    n = len(pts)
    for i in range(n):
        p = Vector(pts[i])
        if not closed and i in (0, n - 1):
            out.append(tuple(p))
            continue
        a, b = Vector(pts[i - 1]), Vector(pts[(i + 1) % n])
        la, lb = (a - p).length, (b - p).length
        rr = min(r, la * 0.45, lb * 0.45)
        pa, pb = p + (a - p).normalized() * rr, p + (b - p).normalized() * rr
        for k in range(seg + 1):
            t = k / seg
            out.append(tuple((1 - t) ** 2 * pa + 2 * t * (1 - t) * p + t * t * pb))
    return out


def lathe(profile, segs=24, bevel=0.006, seg=1, sx=1.0, sz=1.0, n=2.0, cap=True):
    """profile [(radius, y)…] spun round y; its corners bevelled."""
    P = round_poly(profile, bevel, seg) if bevel else profile
    return loft([ring(y, max(r, 1e-4) * sx, max(r, 1e-4) * sz, 0, n, segs) for r, y in P], cap, cap)


def rbox(w, h, d, r, seg=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=0.5, affect='EDGES')
    bm.verts.index_update()
    V, F = [v.co.copy() for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return V, F


def ellipsoid(rx, ry, rz, segs=20, rings=12):
    R = [ring(-ry * math.cos(math.pi * i / rings), rx * math.sin(math.pi * i / rings), rz * math.sin(math.pi * i / rings), segs=segs) for i in range(1, rings)]
    V, F = loft(R)
    V[-2], V[-1] = Vector((0, -ry, 0)), Vector((0, ry, 0))
    return V, F


# ── Plates: a drawn outline, laid on a surface, with a bevelled rim ─────────

def area2(P):
    return sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))


def curve(ctrl, seg=0.03):
    """Outline from control points. (x, y) is a corner; (x, y, 's') a smooth
    point the outline bends through (a quadratic from edge middle to middle)."""
    n = len(ctrl)
    out = []
    for i in range(n):
        p = Vector(ctrl[i][:2])
        a, b = Vector(ctrl[i - 1][:2]), Vector(ctrl[(i + 1) % n][:2])
        if len(ctrl[i]) > 2:
            A = (a + p) / 2 if len(ctrl[i - 1]) > 2 else a
            B = (b + p) / 2 if len(ctrl[(i + 1) % n]) > 2 else b
            k = max(3, round(((p - A).length + (B - p).length) / seg))
            for j in range(k + 1):
                t = j / k
                out.append((1 - t) ** 2 * A + 2 * t * (1 - t) * p + t * t * B)
        else:
            out.append(p)
    # Drop doubles, then split long straight edges
    P = [q for i, q in enumerate(out) if (q - out[i - 1]).length > 1e-5]
    res = []
    for i, p in enumerate(P):
        q = P[(i + 1) % len(P)]
        k = max(1, math.ceil((q - p).length / seg))
        res += [p.lerp(q, j / k) for j in range(k)]
    if area2(res) < 0:
        res.reverse()
    return res


def inset(P, d):
    """The outline moved inward by d, less where the shape is narrower than that."""
    n = len(P)
    out = []
    for i in range(n):
        e0, e1 = (P[i] - P[i - 1]).normalized(), (P[(i + 1) % n] - P[i]).normalized()
        n0, n1 = Vector((-e0.y, e0.x)), Vector((-e1.y, e1.x))
        m = (n0 + n1)
        m = m.normalized() if m.length > 1e-6 else n0
        want = min(d / max(0.35, m.dot(n0)), d * 2.4)
        # Straight in, to the far side of the shape
        room = 9.0
        for j in range(n):
            if j == i or (j + 1) % n == i:
                continue
            a, b = P[j] - P[i], P[(j + 1) % n] - P[i]
            e = b - a
            den = m.x * e.y - m.y * e.x
            if abs(den) < 1e-9:
                continue
            t = (a.x * e.y - a.y * e.x) / den
            u = (a.x * m.y - a.y * m.x) / den
            if t > 1e-6 and -0.01 <= u <= 1.01:
                room = min(room, t)
        out.append(P[i] + m * min(want, room * 0.3))
    return out


def inside(p, P):
    c = False
    for i in range(len(P)):
        a, b = P[i], P[i - 1]
        if (a.y > p.y) != (b.y > p.y) and p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x:
            c = not c
    return c


def plate(outline, surf, h=0.012, depth=0.02, bevel=0.006, grid=0.04, dome=0.0, back=False):
    """Lay `outline` (2D) on surf(x, y) → z; `h` proud of it, walls down to
    `depth` under it. `dome` swells the middle."""
    P = outline
    I0, I1 = inset(P, bevel * 0.3), inset(P, bevel)
    pts = [Vector(p) for p in I1]
    xs, ys = [p.x for p in P], [p.y for p in P]
    if grid:
        x = min(xs) + grid / 2
        while x < max(xs):
            y = min(ys) + grid / 2
            while y < max(ys):
                q = Vector((x, y))
                if inside(q, I1) and min((q - p).length for p in I1) > grid * 0.45:
                    pts.append(q)
                y += grid
            x += grid
    m = len(I1)
    co, _, tri, *_ = delaunay_2d_cdt(pts, [(i, (i + 1) % m) for i in range(m)], [], 1, 1e-6)
    assert len(co) == len(pts), f'outline crosses itself ({len(co)} / {len(pts)})'
    half = max(1e-6, max(min((Vector(c) - p).length for p in P) for c in co))

    def lift(p):
        if not dome:
            return 0
        k = min(1, min((Vector(p) - q).length for q in P) / half)
        return dome * (1 - (1 - k) ** 2)
    n = len(P)
    V, F = [], []
    for pp, off in ((P, -depth), (P, h - bevel), (I0, h - bevel * 0.3)):
        V += [Vector((p.x, p.y, surf(p.x, p.y) + off)) for p in pp]
    base = len(V)
    V += [Vector((c.x, c.y, surf(c.x, c.y) + h + lift(c))) for c in co]
    for lo, hi in ((0, n), (n, 2 * n), (2 * n, base)):
        for j in range(n):
            k = (j + 1) % n
            F.append((lo + j, lo + k, hi + k, hi + j))
    F += [tuple(base + i for i in t) for t in tri]
    if back:
        # Seen from behind too: the same face again, on the underside
        b0 = len(V)
        co2, _, tri2, *_ = delaunay_2d_cdt([Vector(p) for p in P], [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-6)
        V += [Vector((c.x, c.y, surf(c.x, c.y) - depth)) for c in co2]
        F += [tuple(b0 + i for i in reversed(t)) for t in tri2]
    return V, F


def onto(piece, side='z', far=2.0, fallback=0.0):
    """surf(x, y) by dropping a ray on a piece from the front."""
    tree = piece.bvh()

    def f(x, y):
        hit = tree.ray_cast(Vector((x, y, far)), Vector((0, 0, -1)))[0]
        return hit.z if hit else fallback
    return f


# ── Flames ──────────────────────────────────────────────────────────────────

def tongue(base, up, side, length, width, bend=0.25, phase=0.0, flat=0.5, rings=7, segs=7, curl=0.0):
    """One lick of flame: a flattened, S-bent teardrop. → verts, faces, height tags."""
    up, side = Vector(up).normalized(), Vector(side)
    side = (side - up * side.dot(up)).normalized()
    out = up.cross(side)
    R, T = [], []
    for i in range(rings + 1):
        s = i / rings
        # Bulges low, then draws out to a point
        w = width * (0.78 + 0.9 * s) * (1 - s) ** 0.85 if s < 1 else 0
        w = max(w, width * 0.012)
        c = Vector(base) + up * length * s + side * length * (bend * math.sin(math.pi * 1.35 * s + phase) - bend * math.sin(phase) + curl * s * s)
        R.append([c + side * math.cos(TAU * j / segs) * w + out * math.sin(TAU * j / segs) * w * flat for j in range(segs)])
        T += [s] * segs
    V, F = loft(R)
    return V, F, T + [0.0, 1.0]


# ── Into Blender ────────────────────────────────────────────────────────────

def to_b(v):
    return Vector((v.x, -v.z, v.y))


def make_materials():
    mats = {}
    for name, glow in (('BM_toon', False), ('BM_glow', True)):
        m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        col = nt.nodes.new('ShaderNodeVertexColor')
        col.layer_name = 'Col'
        sh = nt.nodes.new('ShaderNodeEmission' if glow else 'ShaderNodeBsdfPrincipled')
        nt.links.new(col.outputs['Color'], sh.inputs[0])
        if not glow:
            sh.inputs['Roughness'].default_value = 0.45
        nt.links.new(sh.outputs[0], out.inputs[0])
        mats[glow] = m
    return mats


def occlusion(pieces, group_of, rays=40, reach=0.16):
    """Per-vertex ambient occlusion against the pieces of the same group."""
    rng = random.Random(7)
    dirs = []
    while len(dirs) < rays:
        v = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
        if 0.1 < v.length <= 1:
            dirs.append(v.normalized())
    groups = {}
    for p in pieces:
        if not p.glow:
            groups.setdefault(group_of(p.bone), []).append(p)
    out = {}
    for ps in groups.values():
        V, F = [], []
        for p in ps:
            o = p.offset
            b = len(V)
            V += [v + o for v in p.verts]
            F += [tuple(b + i for i in f) for f in p.faces]
        tree = BVHTree.FromPolygons(V, F)
        for p in ps:
            ao = []
            for v, nr in zip(p.verts, p.normals):
                hit = tot = 0.0
                o = v + p.offset + nr * 0.0035
                for d in dirs:
                    c = d.dot(nr)
                    if c < 0:
                        d, c = -d, -c
                    tot += c
                    q = tree.ray_cast(o, d, reach)
                    if q[0]:
                        hit += c * (1 - q[3] / reach) ** 0.6
                ao.append(1 - hit / max(1e-6, tot))
            out[p.name] = ao
    return out


def finish(pieces, bones, scene_name, group_of):
    """Clean every piece, paint it, and stand it on the skeleton in its own scene."""
    sc = bpy.data.scenes.get(scene_name)
    if sc:
        for o in list(sc.collection.all_objects):
            bpy.data.objects.remove(o, do_unlink=True)
        for c in list(sc.collection.children):
            bpy.data.collections.remove(c)
    else:
        sc = bpy.data.scenes.new(scene_name)
    for me in [m for m in bpy.data.meshes if m.users == 0]:
        bpy.data.meshes.remove(me)
    mats = make_materials()
    coll = bpy.data.collections.new(scene_name)
    sc.collection.children.link(coll)
    world, empties = {}, {}
    for name, parent, p in bones:
        world[name] = (world[parent] if parent else Vector()) + Vector(p)
        e = bpy.data.objects.new(f'bone:{name}', None)
        e.empty_display_size = 0.04
        e.location = to_b(Vector(p))
        e.parent = empties.get(parent)
        coll.objects.link(e)
        empties[name] = e
    meshes = {}
    for p in pieces:
        # Outward faces, no doubles; tags survive on a layer
        bm = bmesh.new()
        lay = bm.verts.layers.float.new('tag')
        vs = [bm.verts.new(v) for v in p.verts]
        for v, t in zip(vs, p.tags or [0.0] * len(vs)):
            v[lay] = t
        for f in p.faces:
            if len({*f}) > 2:
                try:
                    bm.faces.new([vs[i] for i in f])
                except ValueError:
                    pass
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-5)
        bmesh.ops.dissolve_degenerate(bm, edges=bm.edges[:], dist=1e-5)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        # Which side is out: by the volume over the bone's place, or (an open ring
        # far from it: `hub`) over a middle of its own
        hub = getattr(p, 'hub', None)
        vol = bm.calc_volume(signed=True) if hub is None else sum(f.calc_area() * f.normal.dot(f.calc_center_median() - hub) for f in bm.faces)
        if vol < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bm.normal_update()
        bm.verts.index_update()
        p.verts = [v.co.copy() for v in bm.verts]
        p.normals = [v.normal.copy() for v in bm.verts]
        p.faces = [tuple(v.index for v in f.verts) for f in bm.faces]
        p.tags = [v[lay] for v in bm.verts]
        # Convexity: +1 on a proud edge, −1 in a crease
        p.curv = []
        for v in bm.verts:
            k = sum(v.normal.dot((v.co - e.other_vert(v).co).normalized()) for e in v.link_edges) / max(1, len(v.link_edges))
            p.curv.append(max(-1, min(1, k * 2.2)))
        p.offset = world[p.bone]
        for v in bm.verts:
            v.co = to_b(v.co)
        me = bpy.data.meshes.new(p.name)
        bm.to_mesh(me)
        bm.free()
        meshes[p.name] = me
    ao = occlusion(pieces, group_of)
    for p in pieces:
        me = meshes[p.name]
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(p.sharp))
        a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        A = ao.get(p.name)
        for i, (v, nr) in enumerate(zip(p.verts, p.normals)):
            c = p.paint(v, nr, p.tags[i], A[i] if A else 1.0, p.curv[i])
            a.data[i].color = (*lin(c), 1)
        me.materials.append(mats[p.glow])
        o = bpy.data.objects.new(p.name, me)
        o['bone'], o['glow'], o['outline'], o['hull'], o['thin'] = p.bone, p.glow, p.outline, p.hull, p.thin
        o.parent = empties[p.bone]
        coll.objects.link(o)
        w = o.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
        w.keep_sharp = True
    return sc
