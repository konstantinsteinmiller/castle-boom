"""Pictures of the pieces, to judge them by.  blender -b --python tools/dragon/look.py -- <folder> <out.png> [view ...] ; view: side front top head headfront quarter wing leg back"""
import bpy, sys, os, glob, math
import numpy as np
from mathutils import Vector
A = sys.argv[sys.argv.index('--') + 1:]; SRC, OUT, VIEWS = A[0], A[1], A[2:] or ['side', 'quarter', 'head', 'headfront']
WIRE = 'wire' in VIEWS; VIEWS = [v for v in VIEWS if v != 'wire']
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True
P = bpy.context.preferences.addons['cycles'].preferences; P.compute_device_type = 'OPTIX'; P.get_devices(); sc.cycles.device = 'GPU'
sc.view_settings.view_transform = 'Standard'
COL = {'skin': (.30, .055, .045), 'wing': (.42, .10, .05), 'horn': (.55, .42, .26), 'mouth': (.45, .09, .09), 'eye': (.95, .62, .05)}
def mat(name, col, vc):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 0.55; b.inputs['Base Color'].default_value = (*col, 1)
    if vc: a = t.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'col'; t.links.new(a.outputs['Color'], b.inputs['Base Color'])
    if WIRE:
        w = t.nodes.new('ShaderNodeWireframe'); w.use_pixel_size = True; w.inputs[0].default_value = 0.6
        mx = t.nodes.new('ShaderNodeMixRGB'); mx.inputs[1].default_value = (*col, 1) if not vc else (0.5, 0.5, 0.5, 1); mx.inputs[2].default_value = (0, 0, 0, 1)
        t.links.new(w.outputs[0], mx.inputs[0]); t.links.new(mx.outputs[0], b.inputs['Base Color'])
    return m
total = 0
for p in sorted(glob.glob(os.path.join(SRC, '*.npz'))):
    n = os.path.basename(p)[:-4]; d = np.load(p); v = d['v']; f = d['f']
    me = bpy.data.meshes.new(n); me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).tolist(), [], [[int(q[0]), int(q[1]), int(q[2])] if q[2] == q[-1] else [int(c) for c in q] for q in f]); me.update()
    if 'c' in d: a = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([d['c'], np.ones((len(v), 1))], 1).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); o = bpy.data.objects.new(n, me); sc.collection.objects.link(o)
    me.materials.append(mat(n, COL.get(n.split('-')[0], (.5, .5, .5)), 'c' in d)); total += sum(len(q.vertices) - 2 for q in me.polygons)
print('LOOK triangles', total)
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (.55, .68, .85, 1); bg.inputs[1].default_value = 0.8
s = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); s.data.energy = 3.4; s.data.angle = 0.1; s.rotation_euler = (math.radians(42), math.radians(-28), 0); sc.collection.objects.link(s)
c = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(c); sc.camera = c
V = {'side': ((14, 1.5, -1), (0, -.2, -1.2), 50), 'front': ((0, .6, 16), (0, 0, 0), 52), 'top': ((0, 16, -1.2), (0, 0, -1.3), 52), 'quarter': ((8, 4, 9), (.2, 0, -.6), 48), 'back': ((-7, 5, -11), (0, 0, -1), 50),
     'head': ((2.9, 1.7, 5.9), (0, .95, 3.85), 38), 'headfront': ((.5, 1.3, 7.2), (0, .9, 3.7), 34), 'headside': ((3.6, 1.1, 3.85), (0, .9, 3.85), 36), 'wing': ((5, 6, 4), (3.6, .4, -.6), 48), 'leg': ((3, -.6, .8), (.5, -1.1, -.8), 38), 'under': ((3, -6, 5), (0, 0, 0), 50)}
sc.render.resolution_x, sc.render.resolution_y = 900, 640; tiles = []
for k in VIEWS:
    e, a, fov = V[k]; g = lambda p: Vector((p[0], -p[2], p[1])); c.location = g(e); c.data.angle = math.radians(fov)
    c.rotation_euler = (g(a) - g(e)).to_track_quat('-Z', 'Y').to_euler() if k != 'top' else (0, 0, math.pi / 2)
    f = OUT + f'.{k}.png'; sc.render.filepath = f; bpy.ops.render.render(write_still=True); tiles.append(f)
