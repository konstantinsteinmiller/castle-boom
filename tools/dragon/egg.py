"""The egg: a shell of overlapping scales that breaks along them into shards, each a bone of its own; in the cast's format (`readFigure`).
   blender -b --factory-startup --python tools/dragon/egg.py -- <out.glb>"""
import bpy, sys, json, struct
import numpy as np
OUT = sys.argv[sys.argv.index('--') + 1]
R, C, H, W = 15, 14, 1.0, 0.36   # rows, columns, how tall, half as wide (metres)
rng = np.random.default_rng(5)
def on(r, c, k=1.0):
    a = np.pi * np.clip(r / R, 0, 1); y = (1 - np.cos(a)) / 2; w = W * np.sin(a) * (1 + 0.16 * np.cos(a)) ; t = 2 * np.pi * c / C + 0.20 * r / R * np.pi
    m = np.array([0, 0.46 * H, 0]); p = np.array([np.cos(t) * w, y * H, np.sin(t) * w]); return m + (p - m) * k
# ─── Shards: every scale belongs to the nearest of a few points
mids = []
for y, n, o in ((0.10, 1, 0), (0.38, 4, 0.3), (0.66, 4, 1.1), (0.93, 3, 0.2)):
    for k in range(n): t = 2 * np.pi * k / n + o; w = W * 2 * np.sqrt(max(0.02, y * (1 - y))); mids.append((np.cos(t) * w, y, np.sin(t) * w))
mids = np.array(mids); V, F, col, bone = [], [], [], []
DARK, MIDC, EDGE, PALE = np.array((.15, .010, .045)), np.array((.66, .040, .075)), np.array((1.0, .60, .13)), np.array((.62, .47, .30))
def face(ps, cs, b): n = len(V); V.extend(ps); col.extend(cs); bone.extend([b] * len(ps)); F.append(tuple(range(n, n + len(ps))))
for r in range(0, R - 1):
    for c in range(C):
        q = c + 0.5 * (r % 2); P = [on(r, q), on(r + 1, q + 0.5), on(r + 2, q), on(r + 1, q - 0.5)]; I = [on(r, q, 0.90), on(r + 1, q + 0.5, 0.90), on(r + 2, q, 0.90), on(r + 1, q - 0.5, 0.90)]
        mid = sum(P) / 4; b = int(np.linalg.norm(mids - mid, axis=1).argmin()); v = 0.8 + 0.4 * rng.random(); g = smooth = 0.55 + 0.65 * (mid[1] / H)
        # A scale: lies low at its foot, stands proud toward its tip, with a keel down its middle
        tip = on(r + 1.62, q, 1.068); keel = on(r + 0.95, q, 1.050); foot = P[0]; m, d, e = MIDC * v * g, DARK * v, EDGE * v * g
        for a, bb, cc, ca, cb, c3 in ((foot, P[1], keel, d, d, m), (foot, keel, P[3], d, m, d), (P[1], tip, keel, d, e, m), (keel, tip, P[3], m, e, d), (P[1], P[2], tip, d, d, e), (tip, P[2], P[3], e, d, d)):
            face((a, bb, cc), (ca, cb, c3), b)
        face((I[0], I[3], I[2], I[1]), [PALE * (0.45 + 0.25 * v)] * 4, b)
        for k in range(4): a, z = k, (k + 1) % 4; face((P[a], I[a], I[z], P[z]), [PALE * 0.9] * 4, b)
V, col, bone = np.array(V), np.array(col), np.array(bone)
# ─── Blender: corners that are one, faces the right way, and the shade in the creases
bpy.ops.wm.read_factory_settings(use_empty=True); me = bpy.data.meshes.new('egg'); me.from_pydata(np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1).tolist(), [], F); me.update(); o = bpy.data.objects.new('egg', me); bpy.context.collection.objects.link(o); bpy.context.view_layer.objects.active = o; o.select_set(True)
me.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER'); sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = 0.09; sc.render.bake.target = 'VERTEX_COLORS'; m = bpy.data.materials.new('m'); m.use_nodes = True; me.materials.append(m); bpy.ops.object.bake(type='AO')
ao = np.empty(len(me.loops) * 4, np.float32); me.color_attributes['ao'].data.foreach_get('color', ao); ao = ao.reshape(-1, 4)[:, 0]; vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); shade = np.ones(len(V)); shade[vi] = ao
me.calc_loop_triangles(); T = np.array([t.vertices[:] for t in me.loop_triangles]); a = V[T]; n = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); keep = np.linalg.norm(n, axis=1) > 1e-9; T, n = T[keep], n[keep]; mid = V[T].mean(1)
N = np.zeros_like(V)
for k in range(3): np.add.at(N, T[:, k], n)
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
# (Written the other way round, a face looks inward: outer faces must look out.)
out = ((mid - (0, 0.46, 0)) * n).sum(1); say = lambda *x: print('DRAGON egg', *x); first = out[: 6].sum()
if first < 0: T = T[:, ::-1]; N = -N
col = col * (0.30 + 0.70 * np.clip(shade, 0, 1))[:, None]
bones = [('root', -1, (0, 0, 0))] + [(f'shard{k}', 0, tuple(float(x) for x in (V[bone == k].min(0) + V[bone == k].max(0)) / 2)) for k in range(len(mids))]
z = len(V); J = np.zeros((z, 4), np.uint8); J[:, 0] = bone + 1; Wt = np.zeros((z, 4), np.uint8); Wt[:, 0] = 255
cols = [('POSITION', V.astype('<f4'), 5126, 'VEC3', False), ('NORMAL', np.c_[np.round(N * 127), np.zeros(z)].astype(np.int8), 5120, 'VEC4', True), ('COLOR_0', np.c_[np.round(np.clip(col, 0, 1) * 65535), np.full(z, 65535)].astype('<u2'), 5123, 'VEC4', True), ('JOINTS_0', J, 5121, 'VEC4', False), ('WEIGHTS_0', Wt, 5121, 'VEC4', True), ('index', T.ravel().astype('<u2'), 5123, 'SCALAR', False)]
views, acc, blob = [], [], b''
for name, a, t, ty, norm in cols: views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes)); acc.append(dict(bufferView=len(views) - 1, componentType=t, count=len(a), type=ty, **({'normalized': True} if norm else {}), **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if name == 'POSITION' else {}))); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4)
nodes = [dict(name=b, translation=list(p), **({'children': list(range(1, len(bones)))} if k == 0 else {})) for k, (b, _, p) in enumerate(bones)] + [dict(name='egg', mesh=0, skin=0)]
g = dict(asset=dict(version='2.0', generator='tools/dragon'), scene=0, scenes=[dict(nodes=[0, len(nodes) - 1])], nodes=nodes, skins=[dict(joints=list(range(len(bones))))], materials=[dict(name='shell')], meshes=[dict(primitives=[dict(attributes={c[0]: k for k, c in enumerate(cols[:-1])}, indices=len(cols) - 1, material=0)])], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
open(OUT, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob); say(len(T), 'triangles', z, 'corners', len(mids), 'shards')
