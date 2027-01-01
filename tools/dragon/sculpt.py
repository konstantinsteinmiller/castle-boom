"""Sculpts the dragon: the high-poly one (about 50,000 triangles, all quads), piece by piece.
   blender --background --factory-startup --python tools/dragon/sculpt.py -- <out folder> [--look]"""
import bpy, sys, os, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shape import *

ARGS = sys.argv[sys.argv.index('--') + 1:]; OUT = ARGS[0]; os.makedirs(OUT, exist_ok=True)
T0 = time.time()
def say(*a): print('DRAGON', round(time.time() - T0, 1), *a, flush=True)
def B(p): p = np.asarray(p, float); return np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
def G(p): return np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1)

def mesh(name, v, f):
    m = bpy.data.meshes.new(name); m.from_pydata(B(v).tolist(), [], [list(map(int, q)) for q in f]); m.update()
    o = bpy.data.objects.new(name, m); bpy.context.collection.objects.link(o); return o
def verts(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return G(a.reshape(-1, 3))
def faces(o): return [tuple(p.vertices) for p in o.data.polygons]
def only(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o

bpy.ops.wm.read_factory_settings(use_empty=True)

# ─── The body, one skin from nose to tail ────────────────────────────────────
def skin(count):
    import openvdb
    f = body_field(); say('field', f.f.shape)
    full = np.concatenate([f.f[:0:-1], f.f], 0)
    g = openvdb.FloatGrid(1.0); g.copyFromArray(np.clip(full, -1, 1)); p, q = g.convertToQuads(0.0)
    p = p * f.h + np.array([-(f.n[0] - 1) * f.h, f.lo[1], f.lo[2]])
    say('raw', len(p), len(q))
    # Finer where the eye goes: head, toes and wrists are blown up while the quads are laid, and drawn back after
    w = Blow([-7.2, -5.0, -1.5, 1.0, 2.6, 3.1, 4.9], [1.75, 1.35, 1.0, 1.0, 1.35, 1.9, 2.0]); out, back = w.out, w.back
    o = mesh('skin', out(p), q[:, ::-1]); only(o)
    # (One closed surface: where two forms only just touch, the grid leaves an edge with four sides)
    import bmesh
    b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.triangulate(b, faces=b.faces); bmesh.ops.dissolve_degenerate(b, dist=1e-4, edges=b.edges); bmesh.ops.recalc_face_normals(b, faces=b.faces)
    if b.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(b, faces=b.faces)
    say('crossed edges', sum(len(x.link_faces) != 2 for x in b.edges), 'against each other', sum(not x.is_contiguous for x in b.edges), 'shortest', min(x.calc_length() for x in b.edges), 'crossed corners', sum(not x.is_manifold for x in b.verts))
    b.to_mesh(o.data); b.free()
    first = o.data.copy()
    for seed in (3, 1, 7, 11, 5):
        o.data = first.copy(); only(o)
        bpy.ops.object.quadriflow_remesh(target_faces=count, use_mesh_symmetry=True, use_preserve_sharp=False, use_preserve_boundary=False, smooth_normals=False, seed=seed)
        b = bmesh.new(); b.from_mesh(o.data); holes = sum(len(x.link_faces) != 2 for x in b.edges); b.free(); say('seed', seed, 'open edges', holes)
        if not holes: break
    assert not holes, 'the skin has holes'
    v = back(verts(o)); say('quads', len(o.data.polygons))
    # Back onto the solid, evened out between
    e = np.empty(len(o.data.edges) * 2, int); o.data.edges.foreach_get('vertices', e); e = e.reshape(-1, 2); deg = np.bincount(e.ravel(), minlength=len(v))[:, None]
    for n in range(8):
        a = np.zeros_like(v); np.add.at(a, e[:, 0], v[e[:, 1]]); np.add.at(a, e[:, 1], v[e[:, 0]])
        v = v + (a / np.maximum(deg, 1) - v) * (0.45 if n < 6 else 0.15)
        for _ in range(2): d, g = f.at(v); v = v - g * np.clip(d, -0.05, 0.05)[:, None]
    return f, o, v

import parts
field, body, v = skin(int(os.environ.get('SKIN', 20000)))
qs = faces(body); bpy.data.objects.remove(body)
v[np.abs(v[:, 0]) < 0.004, 0] = 0
P = {'skin': parts.skin(v, np.array([q if len(q) == 4 else (*q, q[-1]) for q in qs]), field)}
P.update(parts.build(field))
for f in os.listdir(OUT):
    if f.endswith('.npz'): os.remove(os.path.join(OUT, f))
total = 0
for n, p in P.items():
    k = int(sum(2 - (q[2] == q[3]) for q in p['f'])); total += k; say(n, k); np.savez(os.path.join(OUT, n + '.npz'), **p)
say('triangles', total)
np.save(os.path.join(OUT, 'field.npy'), field.f)
