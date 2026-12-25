"""
Packs a sculpted boss's scene for the game (runs inside Blender):

    SCENE = 'BlazeMaster'; OUT = r'<repo>/src/assets/models/blaze-master.bin'

    SKIP = 'rivet|chip'   # optional: pieces left out (a figure shown small)
    LITE = 0.3   # optional: the light version for weak devices, to
                 # <repo>/src/assets/models/lite/blaze-master.bin

    SCALE = 5    # optional: made this many times smaller than it is (the Grand
                 # Master Bot): the file holds its real size

    ORDER, THICK, SEEN, EXTRA   # optional: a model on another skeleton
                 # (scrap_pup.py leaves them behind): its bones, its line's
                 # width, and the poses it is seen in. With SEEN, a triangle no
                 # eye above UNDER degrees (-14) ever sees in any of them is dropped. EXTRA goes into the header as is.

Reads the scene's objects as they stand (hand edits included; the skeleton's
empties at rest), and writes three meshes in the rig's bind pose:
  toon   what the cel shader lights
  glow   the unlit parts (eyes, fire)
  hull   the cartoon outline: each outlined piece closed, smoothed, thinned out
Faces buried in another piece of the SAME bone are dropped: no pose shows them.
Read back by src/game/models/sculpted.ts. Little-endian:
  u32 header length, JSON header (padded to 4), then per mesh
  position i16×3+pad, normal i8×3+pad, colour u8×3 (sRGB) + bone u8,
  [hull: pull u8, padded to 4], index u16 (padded to 4)
"""
import bpy
import json
import math
import re
import struct
from mathutils import Vector
from mathutils.bvhtree import BVHTree

THICK = globals().get('THICK') or 0.016
UP = Vector((0.137, 0.871, 0.471)).normalized()


def g3(v):
    return Vector((v.x, v.z, -v.y))


def srgb(c):
    c = max(0.0, min(1.0, c))
    return c * 12.92 if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def deep_inside(tree, p, margin):
    """p is inside the closed mesh, at least `margin` under its skin."""
    near = tree.find_nearest(p)
    if near[0] is None or near[3] < margin:
        return False
    votes = 0
    for d in (UP, Vector((-UP.y, UP.z, UP.x)), Vector((UP.z, -UP.x, UP.y))):
        o, n = p.copy(), 0
        while n < 40:
            h = tree.ray_cast(o, d)
            if h[0] is None:
                break
            n += 1
            o = h[0] + d * 1e-5
        votes += n % 2
    return votes == 3


LITE = globals().get('LITE') or 0
FINE = globals().get('FINE')      # (what the light version keeps twice as much of: a model with no head bone)
LOOSE = globals().get('LOOSE') or ()      # (bones whose pieces come apart in the game: nothing of them but what glows is hidden for good)
WHOLE = globals().get('WHOLE')      # (what it keeps all of: pieces its script made simpler itself)
LITE_HULL = globals().get('LITE_HULL', 0.4)      # the least of a piece the light version's outline keeps


def lite_ratio(o):
    """How much of a piece the light version keeps: small pieces stay whole, the
    head (what the player looks at) keeps twice as much as the rest."""
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if WHOLE and re.search(WHOLE, o.name):
        return 1.0
    want = LITE * (2 if o['bone'] == 'head' or o['glow'] or (FINE and re.search(FINE, o.name)) else 1)
    return min(1.0, max(want, 28 / n))


sc = bpy.data.scenes[SCENE]  # noqa: F821
bpy.context.window.scene = sc
# Twice: a scene never shown before has no world matrices on the first pass
for _ in range(2):
    for o in sc.collection.all_objects:
        o.update_tag()
    bpy.context.view_layer.update()
    bpy.context.evaluated_depsgraph_get().update()
ORDER = globals().get('ORDER') or ['hips', 'spine', 'chest', 'head', 'shoulderL', 'elbowL', 'shoulderR', 'elbowR', 'hipL', 'kneeL', 'hipR', 'kneeR', 'footL', 'footR']
REST = {o.name.split(':')[1].split('.')[0]: g3(o.matrix_world.translation) for o in sc.collection.all_objects if o.type == 'EMPTY'}
objs = [o for o in sc.collection.all_objects if o.type == 'MESH' and 'bone' in o]
if globals().get('SKIP'):
    objs = [o for o in objs if not re.search(globals()['SKIP'], o.name)]
if LITE:
    for o in objs:
        m = o.modifiers.new('lite', 'DECIMATE')
        m.ratio = lite_ratio(o)
        o.modifiers.move(len(o.modifiers) - 1, 0)
    bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
raw = []
for o in objs:
    me = o.evaluated_get(dg).to_mesh()
    mw = o.matrix_world
    V = [g3(mw @ v.co) for v in me.vertices]
    N3 = mw.to_3x3().inverted().transposed()
    me.calc_loop_triangles()
    CN = [g3((N3 @ n.vector).normalized() if n.vector.length > 1e-6 else UP) for n in me.corner_normals]
    C = [tuple(srgb(x) for x in d.color[:3]) for d in me.color_attributes['Col'].data]
    T = [(tuple(t.vertices), tuple(t.loops)) for t in me.loop_triangles]
    ed = {}
    for t, _ in T:
        for i in range(3):
            k = tuple(sorted((t[i], t[(i + 1) % 3])))
            ed[k] = ed.get(k, 0) + 1
    closed = all(n == 2 for n in ed.values())
    raw.append(dict(o=o, V=V, CN=CN, C=C, T=T, closed=closed, tree=BVHTree.FromPolygons(V, [t for t, _ in T])))
    o.evaluated_get(dg).to_mesh_clear()
if LITE:
    for o in objs:
        o.modifiers.remove(o.modifiers['lite'])

sec = {k: dict(p=[], n=[], c=[], b=[], q=[], i=[], parts=[]) for k in ('toon', 'glow', 'hull')}
stats, cut = {}, 0
for r in raw:
    o = r['o']
    bone = ORDER.index(o['bone'])
    others = [] if o['bone'] in LOOSE and not o['glow'] else [q for q in raw if q is not r and q['closed'] and q['o']['bone'] == o['bone'] and not q['o']['glow']]

    def buried(V, margin):
        return [next((k for k, q in enumerate(others) if deep_inside(q['tree'], v, margin)), -1) for v in V]
    B = buried(r['V'], 0.003)
    # A face goes when all of it is under ONE other piece
    keep = [t for t in r['T'] if not (B[t[0][0]] >= 0 and all(deep_inside(others[B[t[0][0]]]['tree'], r['V'][i], 0.003) for i in t[0]))]
    cut += len(r['T']) - len(keep)
    s = sec['glow' if o['glow'] else 'toon']
    s['parts'].append([o.name, len(keep)])
    seen = {}
    for vs, ls in keep:
        for v, l in zip(vs, ls):
            n = r['CN'][l]
            k = (v, round(n.x * 60), round(n.y * 60), round(n.z * 60))
            if k not in seen:
                seen[k] = len(s['p'])
                s['p'].append(r['V'][v])
                s['n'].append(n)
                s['c'].append(r['C'][v])
                s['b'].append(bone)
            s['i'].append(seen[k])
    hn = 0
    if o['outline']:
        tmp = o.copy()
        tmp.data = o.data.copy()
        tmp.modifiers.clear()
        sc.collection.objects.link(tmp)
        if o['hull'] < 1 or LITE:
            m = tmp.modifiers.new('d', 'DECIMATE')
            m.ratio = (o['hull'] * 0.6 if o['hull'] < 1 else 1) * (max(LITE_HULL, lite_ratio(o)) if LITE else 1)
        bpy.context.view_layer.update()
        d2 = bpy.context.evaluated_depsgraph_get()
        me = tmp.evaluated_get(d2).to_mesh()
        mw = tmp.matrix_world
        V = [g3(mw @ v.co) for v in me.vertices]
        me.calc_loop_triangles()
        T = [tuple(t.vertices) for t in me.loop_triangles]
        # Smooth normals, weighted by corner angle: a hull with no split edge
        N = [Vector() for _ in V]
        for t in T:
            fn = (V[t[1]] - V[t[0]]).cross(V[t[2]] - V[t[0]])
            if fn.length < 1e-12:
                continue
            fn.normalize()
            for i in range(3):
                a, b = V[t[(i + 1) % 3]] - V[t[i]], V[t[(i + 2) % 3]] - V[t[i]]
                if a.length > 0 and b.length > 0:
                    N[t[i]] += fn * a.angle(b)
        N = [n.normalized() if n.length > 1e-9 else Vector((0, 1, 0)) for n in N]
        B = buried(V, 0.022)
        T = [t for t in T if not all(B[i] >= 0 for i in t)]
        tmp.evaluated_get(d2).to_mesh_clear()
        td = tmp.data
        bpy.data.objects.remove(tmp)
        bpy.data.meshes.remove(td)
        # Half the part's thickness at each vertex, straight in; a tip (thin all
        # round, long straight down) takes the thinnest of its neighbours
        H = []
        for v, n in zip(V, N):
            h = r['tree'].ray_cast(v - n * 0.0015, -n)
            H.append(h[3] / 2 if h[0] else 0.0)
        near = [[i] for i in range(len(V))]
        for t in T:
            for i in t:
                near[i] += t
        thin = [min(H[j] for j in js) for js in near]
        # A needle's point has no thickness, however wide its neighbours are
        for i, js in enumerate(near):
            if all((V[j] - V[i]).normalized().dot(-N[i]) > 0.8 for j in js if j != i and (V[j] - V[i]).length > 1e-6):
                thin[i] = 0.0
        s = sec['hull']
        used = {}
        for t in T:
            for v in t:
                if v not in used:
                    used[v] = len(s['p'])
                    half = thin[v]
                    s['p'].append(V[v] - N[v] * o['thin'])
                    s['n'].append(N[v])
                    s['b'].append(bone)
                    s['q'].append(max(0.0, min(0.7 * half, 1.4 * math.sqrt(half * THICK))))
                s['i'].append(used[v])
        hn = len(T)
    stats[o.name] = (len(keep), hn)

# ── Triangles nobody can ever see ───────────────────────────────────────────
SEEN = globals().get('SEEN')
GRID = 0.022     # m
UNDER = globals().get('UNDER', -14.0)
LOW = globals().get('LOW', 0.3)      # under this height (m) the floor it stands on hides every look from below


def unseen():
    """Drop what no pose shows from any side but far below: a lit triangle when
    every ray from it to an eye hits the model; an outline one (drawn from
    behind) when every ray that would show it does."""
    dirs, n = [], 220
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        if y >= math.sin(math.radians(UNDER)):
            a = i * math.pi * (3 - math.sqrt(5))
            dirs.append(Vector((math.cos(a) * math.sqrt(1 - y * y), y, math.sin(a) * math.sqrt(1 - y * y))))
    show = {k: bytearray(k != 'glow' and ORDER[s['b'][s['i'][t]]] in LOOSE for t in range(0, len(s['i']), 3)) for k, s in sec.items()}
    for pose in SEEN:
        M = [pose[b] for b in ORDER]
        at = {k: [M[b] @ p for p, b in zip(s['p'], s['b'])] for k, s in sec.items()}
        nr = {k: [(M[b].to_3x3() @ p).normalized() for p, b in zip(s['n'], s['b'])] for k, s in sec.items()}
        V, F = [], []
        for k in ('toon', 'glow'):
            b = len(V)
            V += at[k]
            F += [tuple(b + j for j in sec[k]['i'][i:i + 3]) for i in range(0, len(sec[k]['i']), 3)]
        tree = BVHTree.FromPolygons(V, F)
        for k, s in sec.items():
            for t in range(len(show[k])):
                if show[k][t]:
                    continue
                ids = s['i'][t * 3:t * 3 + 3]
                a, b, c = (at[k][i] for i in ids)
                fn = (b - a).cross(c - a)
                if fn.length < 1e-12:
                    continue
                fn.normalize()
                mid = (a + b + c) / 3
                if k == 'hull':
                    pts = [at[k][i] + nr[k][i] * THICK for i in ids] + [mid + sum((nr[k][i] for i in ids), Vector()) / 3 * THICK]
                    ds = [d for d in dirs if d.dot(fn) < 0.02]
                else:
                    pts = [p.lerp(mid, 0.12) + fn * 0.0006 for p in (a, b, c)] + [mid + fn * 0.0006]
                    ds = [d for d in dirs if d.dot(fn) > 0.03]
                show[k][t] = any(tree.ray_cast(p, d)[0] is None for p in pts for d in ds
                                 if d.y >= 0 or p.y > LOW)
                # A big one, covered in its corners and its middle, may still peek
                # out in between: looked at every GRID, or a hole shows there
                m = min(12, math.ceil(max((a - b).length, (b - c).length, (c - a).length) / GRID))
                if show[k][t] or k == 'hull' or m < 3:
                    continue
                show[k][t] = any(tree.ray_cast(q, d)[0] is None
                                 for q in ((a * (i + 1 / 3) + b * (j + 1 / 3) + c * (m - i - j - 2 / 3)) / m + fn * 0.0006 for i in range(m) for j in range(m - i))
                                 for d in ds[::3] if d.y >= 0 or q.y > LOW)
    for k, s in sec.items():
        gone = len(show[k]) - sum(show[k])
        # (each part's own count, in index order)
        o = 0
        for part in s['parts']:
            n0 = part[1]
            part[1] = sum(show[k][o:o + n0])
            o += n0
        gone_whole = [part[0] for part in s['parts'] if not part[1]]
        assert not gone_whole, f'never seen: moved, or not needed: {gone_whole}'
        idx = [j for t in range(len(show[k])) if show[k][t] for j in s['i'][t * 3:t * 3 + 3]]
        use = {}
        for j in idx:
            use.setdefault(j, len(use))
        for f in 'pncbq':
            if s[f]:
                s[f] = [s[f][j] for j in use]
        s['i'] = [use[j] for j in idx]
        print('never seen', k, gone, 'of', len(show[k]))
        if s['parts']:
            print('  ', sorted(((c, n) for n, c in s['parts']), reverse=True)[:60])


if SEEN:
    unseen()

BIG = globals().get('SCALE') or 1
R = max(max(abs(x) for x in p) for s in sec.values() for p in s['p'])
Q = max(sec['hull']['q'])
pad = lambda b: b + b'\0' * (-len(b) % 4)  # noqa: E731
i8 = lambda x: max(-127, min(127, round(x * 127)))  # noqa: E731
body, head = b'', dict(bones=[[b, *(round(x * BIG, 5) for x in REST[b])] for b in ORDER], scale=R * BIG / 32767, pull=Q * BIG / 255, outline=round(THICK * BIG, 5), extra=globals().get('EXTRA') or {}, meshes={})
for k, s in sec.items():
    n = len(s['p'])
    assert n < 65536
    head['meshes'][k] = dict(at=len(body), verts=n, tris=len(s['i']) // 3, parts=s['parts'])
    body += b''.join(struct.pack('<4h', *(round(x / R * 32767) for x in p), 0) for p in s['p'])
    body += b''.join(struct.pack('<4b', *(i8(x) for x in p), 0) for p in s['n'])
    C = s['c'] or [(0, 0, 0)] * n
    body += b''.join(struct.pack('<4B', *(round(x * 255) for x in c), b) for c, b in zip(C, s['b']))
    if k == 'hull':
        body += pad(bytes(round(q / Q * 255) for q in s['q']))
    body += pad(struct.pack(f'<{len(s["i"])}H', *s['i']))
H = json.dumps(head, separators=(',', ':')).encode()
H += b' ' * (-len(H) % 4)
open(OUT, 'wb').write(struct.pack('<I', len(H)) + H + body)  # noqa: F821
print({k: v['tris'] for k, v in head['meshes'].items()}, 'total', sum(v['tris'] for v in head['meshes'].values()), 'verts', {k: v['verts'] for k, v in head['meshes'].items()}, 'buried', cut, 'bytes', len(H) + len(body))
print('open pieces', [r['o'].name for r in raw if not r['closed']])
print(sorted(((sum(v), v, k) for k, v in stats.items()), reverse=True)[:34])
