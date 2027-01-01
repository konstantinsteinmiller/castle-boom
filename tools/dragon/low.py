"""The dragon the game draws, derived from the sculpted one: fewer edges to every part, the skin thinned, and all fine detail
(scales, plates, veins, the shade in the creases) baked from the high-poly one into one painting for all sizes.
   blender -b --factory-startup --python tools/dragon/low.py -- <high folder> <out folder>"""
import bpy, bmesh, sys, os, time, json, struct
import numpy as np
from mathutils.kdtree import KDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parts
from shape import *
SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]; os.makedirs(OUT, exist_ok=True); T0 = time.time(); SIZE = 1024
def say(*a): print('DRAGON', round(time.time() - T0, 1), *a, flush=True)
def B(p): p = np.asarray(p, float); return np.stack([p[:, 0], -p[:, 2], p[:, 1]], 1)
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
HIGH = {f[:-4]: dict(np.load(os.path.join(SRC, f))) for f in os.listdir(SRC) if f.endswith('.npz')}
field = Field((0, -2.02, -7.15), (3.95, 1.85, 4.95), 0.022); field.f = np.load(os.path.join(SRC, 'field.npy'))

def right(p):
    """The half at x >= 0 of a part made of two."""
    n = len(p['v']) // 2; m = len(p['f']) // 2; return {k: (x[:m] if k == 'f' else x[:n]) for k, x in p.items()}
def obj(name, v, f):
    me = bpy.data.meshes.new(name); me.from_pydata(B(v).tolist(), [], [[int(a) for a in (q[:3] if len(q) == 3 or q[2] == q[3] else q)] for q in f]); me.update()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
def only(*os_):
    bpy.ops.object.select_all(action='DESELECT')
    for o in os_: o.select_set(True)
    bpy.context.view_layer.objects.active = os_[0]
def co(o): a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); a = a.reshape(-1, 3); return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)
def tris(o): o.data.calc_loop_triangles(); return np.array([t.vertices[:] for t in o.data.loop_triangles]), np.array([t.loops[:] for t in o.data.loop_triangles])

def thin_skin(count):
    """Half the skin, cut down the middle, thinned; its other half mirrors it."""
    p = HIGH['skin']; o = obj('half', p['v'], p['f']); b = bmesh.new(); b.from_mesh(o.data)
    bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True, dist=1e-4); bmesh.ops.triangulate(b, faces=b.faces); b.to_mesh(o.data); b.free()
    # (More of what is left goes to the head)
    w = Blow([-7.8, -5.0, -1.5, 1.0, 2.6, 3.05, 4.9], [1.5, 1.2, 1.0, 1.0, 1.3, 2.5, 2.5]); o.data.vertices.foreach_set('co', B(w.out(co(o))).ravel())
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = count / 2 / len(o.data.polygons); only(o); bpy.ops.object.modifier_apply(modifier='d'); o.data.vertices.foreach_set('co', B(w.back(co(o))).ravel())
    v = co(o); v[np.abs(v[:, 0]) < 0.012, 0] = 0; f, _ = tris(o); bpy.data.objects.remove(o); return borrow(v, f, HIGH['skin'])
def borrow(v, f, p):
    """What the high surface knows at each corner: bones, glow."""
    kd = KDTree(len(p['v']))
    for n, a in enumerate(p['v']): kd.insert(a, n)
    kd.balance(); W = np.zeros((len(v), parts.NB)); k = np.zeros((len(v), 3))
    for n, a in enumerate(v):
        for _, j, d in kd.find_n(a, 5):
            w = 1 / (d + 0.004) ** 2; k[n] += p['k'][j] * w; np.add.at(W[n], p['i'][j], p['w'][j] * w)
        s = W[n].sum(); W[n] /= s; k[n] /= s
    # On the middle line both sides weigh alike
    mid = np.abs(v[:, 0]) < 1e-6; W[mid] = (W[mid] + W[mid][:, parts.MIRROR]) / 2; q = parts.part(v, np.c_[f, f[:, 2]], W, (1, 1, 1), k=k); return q
def lo_parts(q):
    e, l = parts.eyes(*q['eye']); r = right
    return {'skin': thin_skin(q['skin']), 'sail': r(parts.sail(*q['sail'], field)), 'fingers': r(parts.bones_of_wing(*q['fingers'])), 'horn': r(parts.horns(*q['horn'])), 'claw': r(parts.claws(*q['claw'])), 'tooth': r(parts.teeth(*q['tooth'])),
            'eye': r(e), 'lid': r(l), 'crest': parts.crest(*q['crest']), 'mouth': parts.tongue(*q['mouth'])}
WHOLE = ('crest', 'mouth')
FULL = dict(skin=3900, sail=(7, 5), fingers=(5, 2), horn=(6, 3), claw=(4, 2), tooth=(3, 1), eye=(10, 6), crest=(4, 1), mouth=(5, 2))
LEAN = dict(skin=1750, sail=(4, 4), fingers=(3, 1), horn=(4, 2), claw=(3, 1), tooth=(3, 1), eye=(8, 5), crest=(3, 1), mouth=(4, 1))

# ─── The painting's plan: laid out once, for the finer of the two ────────────
def plan(P):
    """Joins the parts, cuts and packs their skins into one square; the head gets more room."""
    os_ = {n: obj('L' + n, p['v'], p['f']) for n, p in P.items()}
    for o in os_.values(): o.data.uv_layers.new(name='uv')
    rest = [o for n, o in os_.items() if n != 'skin']; only(*rest); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(80), island_margin=0.002, area_weight=0.8, correct_aspect=True, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT'); charts(os_['skin'], P['skin'])
    only(*os_.values()); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    more = {'eye': 2.6, 'lid': 1.5, 'tooth': 0.9, 'mouth': 1.2, 'horn': 1.25, 'sail': 0.62, 'crest': 0.8, 'fingers': 0.8, 'claw': 1.0, 'skin': 1.0}
    for n, o in os_.items():
        uv = np.empty(len(o.data.loops) * 2); o.data.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * more[n]
        if n == 'skin':
            # Whole islands that lie on the head
            vi = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', vi); isl = islands(o, uv); on = ((P[n]['v'] - HEAD) @ NOD)[vi, 2] > 0
            for k in np.unique(isl): m = isl == k; uv[m] *= 2.0 if on[m].mean() > 0.6 else 1.0
        o.data.uv_layers[0].data.foreach_set('uv', uv.ravel())
    only(*os_.values()); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=0.004); bpy.ops.object.mode_set(mode='OBJECT')
    U = {}
    for n, o in os_.items(): u = np.empty(len(o.data.loops) * 2); o.data.uv_layers[0].data.foreach_get('uv', u); U[n] = u.reshape(-1, 2)
    a = np.concatenate(list(U.values())); lo, hi = a.min(0), a.max(0); say('layout', lo.round(3), hi.round(3)); k = 0.992 / (hi - lo).max()
    for n, o in os_.items(): o.data.uv_layers[0].data.foreach_set('uv', ((U[n] - lo) * k + 0.004).ravel())
    return os_
def charts(o, p):
    """The skin's cuts, where a tailor would put them: arm and leg off, each in two halves, the head's side, its roof, the mouth's inside, the body unrolled in lengths."""
    f, _ = tris(o); a = p['v'][f]; c = a.mean(1); n = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12; W = np.zeros((len(p['v']), parts.NB)); [np.add.at(W, (np.arange(len(W)), p['i'][:, j]), p['w'][:, j]) for j in range(4)]; W = W[f].mean(1)
    of = lambda *b: W[:, [INDEX[x] for x in b]].sum(1); q = (c - HEAD) @ NOD / BIG; m = n @ (NOD @ np.array([0, 1, 0])); k = np.where(c[:, 2] > 1.0, 0, np.where(c[:, 2] > -2.0, 1, 2)); arm = of('armR', 'foreR', 'handR') > 0.5; k[arm] = np.where(n[arm, 1] > 0, 3, 4)
    leg = of('legR', 'shinR') > 0.5; k[leg] = np.where(n[leg, 0] > -0.15, 5, 6); foot = of('footR', 'toesR') > 0.5; k[foot] = np.where(n[foot, 1] > -0.1, 7, 8); head = of('head', 'jaw') > 0.55; jaw = of('jaw') > 0.5
    k[head] = np.where(jaw[head], np.where(m[head] > 0.35, 11, 10), np.where((m[head] < -0.35) & (q[head, 2] > 0.02) & (np.abs(q[head, 0]) < 0.12), 12, 9))
    E = {}
    for x, t in enumerate(f):
        for j in range(3): E.setdefault((min(t[j], t[j - 1]), max(t[j], t[j - 1])), []).append(x)
    pair = np.array([x for x in E.values() if len(x) == 2])
    # (Stray faces join their neighbours; then what is still a small patch of its own does)
    for _ in range(6): v = np.zeros((len(f), 13)); np.add.at(v, (pair[:, 0], k[pair[:, 1]]), 1); np.add.at(v, (pair[:, 1], k[pair[:, 0]]), 1); v[np.arange(len(f)), k] += 1.1; k = v.argmax(1)
    for _ in range(4):
        par = np.arange(len(f))
        for _ in range(200):
            s = k[pair[:, 0]] == k[pair[:, 1]]; lo = np.minimum(par[pair[s, 0]], par[pair[s, 1]]); new = par.copy(); np.minimum.at(new, pair[s, 0], lo); np.minimum.at(new, pair[s, 1], lo)
            if (new == par).all(): break
            par = new
        size = np.bincount(par, minlength=len(f)); v = np.zeros((len(f), 13)); d = k[pair[:, 0]] != k[pair[:, 1]]; np.add.at(v, (par[pair[d, 0]], k[pair[d, 1]]), 1); np.add.at(v, (par[pair[d, 1]], k[pair[d, 0]]), 1); small = size[par] < 25; k[small] = v[par[small]].argmax(1)
    cut = {e for e, x in E.items() if len(x) == 2 and k[x[0]] != k[x[1]]}
    for e in o.data.edges: e.use_seam = tuple(sorted(e.vertices)) in cut
    only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', margin=0.002, iterations=30); bpy.ops.object.mode_set(mode='OBJECT'); say('charts', len(np.unique(par)))
def islands(o, uv):
    vi = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', vi); key = {}; par = list(range(len(uv)))
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for p in o.data.polygons:
        l = list(p.loop_indices)
        for a in l[1:]: par[find(a)] = find(l[0])
    for a in range(len(uv)):
        k = (vi[a], round(uv[a, 0], 5), round(uv[a, 1], 5))
        if k in key: par[find(a)] = find(key[k])
        else: key[k] = a
    return np.array([find(a) for a in range(len(uv))])

def paint_mat(name, p, bump):
    """The high one's look: its paint, with scales in the skin."""
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N, L = t.nodes, t.links; bs = next(n for n in N if n.type == 'BSDF_PRINCIPLED'); at = N.new('ShaderNodeVertexColor'); at.layer_name = 'col'
    if not bump: L.new(at.outputs['Color'], bs.inputs['Base Color']); return m
    geo = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1.25, 0.8, 1.25); L.new(geo.outputs['Object'], mp.inputs['Vector'])
    def cells(scale):
        a = N.new('ShaderNodeTexVoronoi'); a.feature = 'DISTANCE_TO_EDGE'; a.inputs['Scale'].default_value = scale; a.inputs['Randomness'].default_value = 0.72; L.new(mp.outputs[0], a.inputs['Vector'])
        r = N.new('ShaderNodeMapRange'); r.interpolation_type = 'SMOOTHSTEP'; r.inputs['From Max'].default_value = 0.30; L.new(a.outputs['Distance'], r.inputs['Value']); c = N.new('ShaderNodeTexVoronoi'); c.inputs['Scale'].default_value = scale; c.inputs['Randomness'].default_value = 0.72; L.new(mp.outputs[0], c.inputs['Vector']); return r.outputs[0], c.outputs['Color']
    h, tone = cells(9.5); mask = N.new('ShaderNodeSeparateColor'); mk = N.new('ShaderNodeVertexColor'); mk.layer_name = 'mask'; L.new(mk.outputs['Color'], mask.inputs[0])
    # Dark between the scales, every scale a touch off its neighbour
    sep = N.new('ShaderNodeSeparateColor'); L.new(tone, sep.inputs[0]); add = N.new('ShaderNodeMath'); add.operation = 'MULTIPLY_ADD'; add.inputs[1].default_value = 0.42; add.inputs[2].default_value = 0.86; L.new(sep.outputs[0], add.inputs[0])
    lo = N.new('ShaderNodeMapRange'); lo.inputs['To Min'].default_value = 0.42; L.new(h, lo.inputs['Value']); mul = N.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; L.new(lo.outputs[0], mul.inputs[0]); L.new(add.outputs[0], mul.inputs[1])
    mx = N.new('ShaderNodeMix'); mx.data_type = 'FLOAT'; mx.inputs[2].default_value = 1; L.new(mask.outputs[0], mx.inputs[0]); L.new(mul.outputs[0], mx.inputs[3])
    v = N.new('ShaderNodeVectorMath'); v.operation = 'SCALE'; L.new(at.outputs['Color'], v.inputs[0]); L.new(mx.outputs[0], v.inputs['Scale']); L.new(v.outputs[0], bs.inputs['Base Color'])
    hm = N.new('ShaderNodeMath'); hm.operation = 'MULTIPLY'; L.new(h, hm.inputs[0]); L.new(mask.outputs[0], hm.inputs[1]); b = N.new('ShaderNodeBump'); b.inputs['Strength'].default_value = 0.75; b.inputs['Distance'].default_value = 0.03; L.new(hm.outputs[0], b.inputs['Height']); L.new(b.outputs[0], bs.inputs['Normal']); return m

def bake(P, L):
    sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences; pr.compute_device_type = 'OPTIX'; pr.get_devices(); sc.cycles.device = 'GPU'; sc.cycles.use_denoising = False
    w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = 0.55
    H = {}
    for n in P:
        p = HIGH[n]; o = obj('H' + n, p['v'], p['f']); H[n] = o
        for name, c in (('col', p['c']), ('mask', np.repeat((p['m'] if 'm' in p else np.zeros(len(p['v'])))[:, None], 3, 1))): o.data.color_attributes.new(name, 'FLOAT_COLOR', 'POINT').data.foreach_set('color', np.c_[c, np.ones(len(c))].ravel())
        o.data.materials.append(paint_mat(n, p, n == 'skin'))
    for o in L.values(): o.hide_render = True
    out = {}; bk = sc.render.bake; bk.use_selected_to_active = True; bk.margin = 0; bk.use_clear = True; bk.use_pass_direct = bk.use_pass_indirect = False; bk.use_pass_color = True
    cover = np.zeros((SIZE, SIZE), bool); img = {k: np.zeros((SIZE, SIZE, 3), np.float32) for k in ('DIFFUSE', 'AO', 'NORMAL')}
    for n, o in L.items():
        o.hide_render = False; bk.cage_extrusion = 0.05 if n in ('skin', 'fingers') else 0.02; bk.max_ray_distance = 0.13 if n in ('skin', 'fingers') else 0.06
        m = bpy.data.materials.new('b'); m.use_nodes = True; node = m.node_tree.nodes.new('ShaderNodeTexImage'); m.node_tree.nodes.active = node; o.data.materials.clear(); o.data.materials.append(m)
        for kind, spp in (('DIFFUSE', 6), ('AO', 40), ('NORMAL', 4)):
            im = bpy.data.images.new(n + kind, SIZE, SIZE, float_buffer=True, alpha=True); im.colorspace_settings.name = 'Non-Color'; im.generated_color = (0, 0, 0, 0); node.image = im; sc.cycles.samples = spp
            only(o); H[n].select_set(True); bpy.context.view_layer.objects.active = o; bpy.ops.object.bake(type=kind)
            a = np.empty(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(SIZE, SIZE, 4); hit = a[..., 3] > 0.5 if kind == 'DIFFUSE' else mine; img[kind][hit] = a[..., :3][hit]; bpy.data.images.remove(im)
            if kind == 'DIFFUSE': mine = hit; cover |= hit; say(n, 'covers', round(float(hit.mean()), 3))
        o.hide_render = True
    # Every painting bleeds past its edge, so nothing shows a seam from afar
    for _ in range(10):
        for k in img: a = img[k]; s = np.zeros_like(a); c = np.zeros((SIZE, SIZE, 1), np.float32); [(s.__iadd__(np.roll(a * cover[..., None], d, (0, 1))), c.__iadd__(np.roll(cover[..., None].astype(np.float32), d, (0, 1)))) for d in ((0, 1), (0, -1), (1, 0), (-1, 0))]; new = (~cover) & (c[..., 0] > 0); a[new] = (s / np.maximum(c, 1))[new]
        cover |= new
    say('covered', round(float(cover.mean()), 3)); ao = img['AO'].mean(2, keepdims=True); col = img['DIFFUSE'] * (0.34 + 0.66 * np.clip(ao, 0, 1) ** 1.15) * (1 - 0.18 * (1 - ao) * np.array([0, 1, 1])); nrm = np.where(cover[..., None], img['NORMAL'], (0.5, 0.5, 1))
    srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, None) ** (1 / 2.4) - 0.055)
    col = np.where(cover[..., None], col, col[cover].mean(0)); rgb8 = lambda a: (np.clip(a, 0, 1)[::-1] * 255 + 0.5).astype(np.uint8); rgb8(srgb(col)).tofile(os.path.join(OUT, 'paint.rgb')); rgb8(nrm).tofile(os.path.join(OUT, 'normal.rgb'))

# ─── Out: one mesh, one skeleton ─────────────────────────────────────────────
def swell(v):
    """How far a breath moves the skin here: the ribs most, the throat a little."""
    return np.clip(np.exp(-((v[:, 2] - 0.25) / 0.75) ** 2) * (np.abs(v[:, 0]) < 0.62) + 0.45 * np.exp(-((v[:, 2] - 2.9) / 0.5) ** 2) * (v[:, 1] < 0.85), 0, 1)
def pack(P, L, file):
    V = {k: [] for k in ('p', 'n', 'uv', 'i', 'w', 'g', 'k')}; F = []; at = 0; report = {}
    for n, p in P.items():
        o = L[n]; f, l = tris(o); uv = np.empty(len(o.data.loops) * 2); o.data.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); a = p['v'][f]; c = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); keep = np.linalg.norm(c, axis=1) > 1e-10; f, l, c = f[keep], l[keep], c[keep]
        nm = np.zeros_like(p['v']); [np.add.at(nm, f[:, j], c) for j in range(3)]
        if n == 'skin': nm[np.abs(p['v'][:, 0]) < 1e-6, 0] = 0
        nm /= np.linalg.norm(nm, axis=1, keepdims=True) + 1e-12
        key = np.c_[f.ravel(), np.round(uv[l.ravel()] * 8192)].astype(int); u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); vi = u[:, 0]; T = inv.reshape(-1, 3)
        data = dict(p=p['v'][vi], n=nm[vi], uv=uv[l.ravel()][first], i=p['i'][vi], w=p['w'][vi], g=np.c_[p['g'][vi], p['s'][vi]], k=np.c_[p['k'][vi], swell(p['v'][vi]) if n == 'skin' else np.zeros(len(vi))])
        sides = [data] if n in WHOLE else [data, dict(data, p=data['p'] * (-1, 1, 1), n=data['n'] * (-1, 1, 1), g=data['g'] * (-1, 1, 1, 1), i=np.array(parts.MIRROR, np.uint8)[data['i']])]
        for s, d in enumerate(sides): F.append((T if s == 0 else T[:, ::-1]) + at); at += len(vi); [V[k].append(d[k]) for k in V]
        report[n] = len(T) * len(sides)
    V = {k: np.concatenate(a) for k, a in V.items()}; F = np.concatenate(F); w8 = np.round(V['w'] * 255).astype(int); w8[np.arange(len(w8)), w8.argmax(1)] += 255 - w8.sum(1)
    assert at < 65536
    i8 = lambda a: np.clip(np.round(a * 127), -127, 127).astype(np.int8)
    cols = [('POSITION', np.round(np.c_[V['p'] / 8, np.zeros(at)] * 32767).astype('<i2'), 5122, 'VEC4', True), ('NORMAL', np.c_[i8(V['n']), np.zeros((at, 1), np.int8)], 5120, 'VEC4', True), ('TEXCOORD_0', np.round(np.c_[V['uv'][:, 0], 1 - V['uv'][:, 1]] * 65535).astype('<u2'), 5123, 'VEC2', True), ('JOINTS_0', V['i'].astype(np.uint8), 5121, 'VEC4', False), ('WEIGHTS_0', w8.astype(np.uint8), 5121, 'VEC4', True),
            ('_GROW', np.round(np.clip(V['g'] / 2, -1, 1) * 32767).astype('<i2'), 5122, 'VEC4', True), ('_LOOK', np.round(np.clip(V['k'], 0, 1) * 255).astype(np.uint8), 5121, 'VEC4', True), ('index', F.ravel().astype('<u2'), 5123, 'SCALAR', False)]
    views, acc, blob = [], [], b''
    for n, a, t, ty, norm in cols: blob += b'\0' * (-len(blob) % 4); views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes)); acc.append(dict(bufferView=len(views) - 1, componentType=t, count=len(a), type=ty, **({'normalized': True} if norm else {}), **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if n == 'POSITION' else {}))); blob += a.tobytes()
    nodes = [dict(name=b, translation=[round(float(x), 5) for x in (AT[b] - (AT[p] if p else 0))], **({'children': c} if (c := [k for k, q in enumerate(BONES) if q[1] == b]) else {})) for b, p, _ in BONES]; nodes.append(dict(name='dragon', mesh=0, skin=0))
    g = dict(asset=dict(version='2.0', generator='tools/dragon'), scene=0, scenes=[dict(nodes=[0, len(nodes) - 1])], nodes=nodes, skins=[dict(joints=list(range(len(BONES))))], meshes=[dict(primitives=[dict(attributes={c[0]: n for n, c in enumerate(cols[:-1])}, indices=len(cols) - 1)])], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    j = json.dumps(g, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); blob += b'\0' * (-len(blob) % 4)
    open(os.path.join(OUT, file), 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob); say(file, sum(report.values()), 'triangles', at, 'corners', report)

A = lo_parts(FULL); LA = plan(A); say('planned')
bake(A, LA); pack(A, LA, 'dragon.glb')
# The lean one wears the same painting: each corner looks up its place on the finer one
def dress(P):
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    from mathutils.interpolate import poly_3d_calc
    out = {}
    for n, p in P.items():
        o = obj('M' + n, p['v'], p['f']); o.data.uv_layers.new(name='uv'); src = LA[n]; f, l = tris(src); v = co(src); uv = np.empty(len(src.data.loops) * 2); src.data.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); isl = islands(src, uv)[l[:, 0]]; c = co(o)
        trees = {}; whole = BVHTree.FromPolygons(v.tolist(), f.tolist()); a = v[f]; fn = np.cross(a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]); fn /= np.linalg.norm(fn, axis=1, keepdims=True) + 1e-12
        for q in o.data.polygons:
            ids = [o.data.loops[k].vertex_index for k in q.loop_indices]; mid = c[ids].mean(0); nn = np.cross(c[ids[1]] - c[ids[0]], c[ids[-1]] - c[ids[0]]); nn /= np.linalg.norm(nn) + 1e-12
            # (All corners of a face on one island, the one its middle lies on and that looks its way)
            near = [h[2] for h in whole.find_nearest_range(Vector(mid), 0.35)] or [whole.find_nearest(Vector(mid))[2]]; dist = np.linalg.norm(v[f[near]].mean(1) - mid, axis=1) + 0.25 * (1 - fn[near] @ nn); k = isl[near[int(dist.argmin())]]
            if k not in trees: m = np.where(isl == k)[0]; trees[k] = (BVHTree.FromPolygons(v.tolist(), f[m].tolist()), m)
            t, m = trees[k]
            for li, vi in zip(q.loop_indices, ids): hit = t.find_nearest(Vector(c[vi])); j = m[hit[2]]; w = np.array(poly_3d_calc([Vector(x) for x in v[f[j]]], hit[0])); o.data.uv_layers[0].data[li].uv = w @ uv[l[j]]
        out[n] = o
    return out
Bq = lo_parts(LEAN); pack(Bq, dress(Bq), 'dragon-lean.glb')
