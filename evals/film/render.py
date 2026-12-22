"""Renders the clips in cases.json with Blender and writes where the object truly was in every frame.
   blender -b --factory-startup -P render.py -- OUT_DIR [case ids...]"""
import bpy, json, math, os, random, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
out, ids = sys.argv[sys.argv.index('--') + 1], sys.argv[sys.argv.index('--') + 2:]
spec = json.load(open(os.path.join(here, 'cases.json')))
W, H, G, DROP = 640, 360, 16.0, 2.0   # G and DROP in scene units: a 1.2 m drop is 2 units


def motion(c, t):
    """x, z of the centre, tilt in radians, and stretch (sx, sz) at time t. The first 0.2 s is still."""
    t, m, s = max(0.0, t - 0.2), c['motion'], c['size']
    if m == 'bounce':
        r, t0 = s / 2, math.sqrt(2 * DROP / G)
        x = -0.4 + c.get('vx', 0) * t
        if t < t0: return x, r + DROP - G * t * t / 2, c.get('spin', 0) * t, 1, 1
        q, v, k = t - t0, G * t0, 0
        while True:
            v *= c['e'][min(k, len(c['e']) - 1)]; k += 1
            f = 2 * v / G
            if v < 0.25: return x, r, c.get('spin', 0) * t, 1, 1
            if q < f: return x, r + v * q - G * q * q / 2, c.get('spin', 0) * t, 1, 1
            q -= f
    if m in ('swing', 'bob', 'jelly'):
        w, z = 2 * math.pi * c['hz'], c['zeta']
        d = math.exp(-z * w * t) * math.cos(w * math.sqrt(1 - z * z) * t)
        if m == 'swing':
            a, L = math.radians(c['deg']) * d, 1.35
            return L * math.sin(a), 2.45 - L * math.cos(a), -a, 1, 1
        if m == 'bob': return 0, 1.3 + c['amp'] * d, 0, 1, 1
        sz = 1 - c['amp'] * d
        return 0, s * sz / 2, 0, 1 / math.sqrt(sz), sz
    if m == 'foam':
        sz = 1 - c['amp'] * math.exp(-t / c['tau'])
        return 0, s * sz / 2, 0, 1 / math.sqrt(sz), sz
    if m == 'slide':
        u = min(1, t / 0.9)
        return -c['dist'] / 2 + c['dist'] * (1 - (1 - u) ** 3), 1.2, 0, 1, 1
    return 0, 1.2, 0, 1, 1


def mat(name, color, tex=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = next(q for q in n if q.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = 0.6
    if tex:
        co, mp, ra = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeMapping'), n.new('ShaderNodeValToRGB')
        l.new(co.outputs['Object'], mp.inputs['Vector'])
        dark = [v * 0.35 for v in color]
        ra.color_ramp.elements[0].color = (*dark, 1); ra.color_ramp.elements[1].color = (*[min(1, v * 1.3 + 0.1) for v in color], 1)
        if tex == 'beach':
            t = n.new('ShaderNodeTexWave'); t.inputs['Scale'].default_value = 1.1; ra.color_ramp.interpolation = 'CONSTANT'; ra.color_ramp.elements[1].position = 0.5
            ra.color_ramp.elements[0].color = (0.85, 0.85, 0.8, 1)
        else:
            t = n.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value = 5
            if tex == 'brushed': mp.inputs['Scale'].default_value = (6, 6, 0.02)
        l.new(mp.outputs['Vector'], t.inputs['Vector']); l.new(t.outputs[0], ra.inputs['Fac']); l.new(ra.outputs['Color'], b.inputs['Base Color'])
    return m


def box(name, loc, dim, m, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o = bpy.context.object; o.name = name; o.scale = dim; o.data.materials.append(m)
    if bevel: q = o.modifiers.new('b', 'BEVEL'); q.width = bevel; q.segments = 4
    return o


def render(c):
    rnd = random.Random(c['id'])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'LINEAR'
    s = bpy.context.scene; r = s.render
    for e in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
        try: r.engine = e; break
        except TypeError: pass
    r.resolution_x, r.resolution_y, r.fps = W, H, c['fps']
    r.use_motion_blur, r.motion_blur_shutter = True, c['shutter']
    s.eevee.taa_render_samples = 8
    s.view_settings.view_transform = 'Standard'
    n = round(c['secs'] * c['fps']); s.frame_start, s.frame_end = 0, n - 1
    lit = c.get('light', 1)
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    next(q for q in s.world.node_tree.nodes if q.type == 'BACKGROUND').inputs[0].default_value = (0.5 * lit, 0.52 * lit, 0.55 * lit, 1)
    bpy.ops.object.light_add(type='AREA', location=(-2.5, -5, 5)); L = bpy.context.object; L.data.energy = 420 * lit; L.data.size = 2
    L.rotation_euler = (math.radians(48), 0, math.radians(-25))
    box('wall', (0, 1.6, 2), (14, 0.1, 8), mat('wall', (0.62, 0.6, 0.56), 'noise' if c['bg'] == 'clutter' else None))
    box('floor', (0, 0, -0.05), (14, 6, 0.1), mat('floor', (0.35, 0.27, 0.2)))
    if c['bg'] == 'clutter':
        for i in range(16):
            w, h = rnd.uniform(0.2, 0.7), rnd.uniform(0.3, 1.6)
            box(f'c{i}', (rnd.uniform(-2.7, 2.7), 1.2, rnd.choice([h / 2, rnd.uniform(1, 2.6)])), (w, 0.3, h), mat(f'c{i}', [rnd.uniform(0.05, 0.8) for _ in range(3)], rnd.choice([None, 'noise'])))
    m = mat('obj', c['color'], c.get('tex')); d = c['size']
    if c['obj'] == 'ball':
        bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=d / 2); o = bpy.context.object; o.data.materials.append(m); bpy.ops.object.shade_smooth()
    else: o = box('obj', (0, 0, 0), (d, d * 0.7, d), m, 0.06)
    base = o.scale.copy(); cord = None
    if c['motion'] == 'swing':
        cord = box('cord', (0, 0, 0), (0.02, 0.02, 1.35), mat('cord', (0.05, 0.05, 0.05)))
    bpy.ops.object.camera_add(location=(0, -10, 1.3), rotation=(math.pi / 2, 0, 0)); cam = bpy.context.object; cam.data.lens = 72; s.camera = cam
    ph = [rnd.uniform(0, 6.28) for _ in range(6)]
    for i in range(-4, n * 4 + 5):   # four keys a frame, so blur follows the real path
        f, t = i / 4, i / 4 / c['fps']; x, z, a, sx, sz = motion(c, t)
        o.location = (x, 0, z); o.rotation_euler = (0, math.radians(a) if c.get('spin') else a, 0); o.scale = (base[0] * sx, base[1] * sx, base[2] * sz)
        for p in ('location', 'rotation_euler', 'scale'): o.keyframe_insert(p, frame=f)
        if cord:
            q = -a; cord.location = (0.675 * math.sin(q), 0.02, 2.45 - 0.675 * math.cos(q)); cord.rotation_euler = (0, a, 0)
            cord.keyframe_insert('location', frame=f); cord.keyframe_insert('rotation_euler', frame=f)
        if c.get('shake'):
            k = c['shake']; cam.location = (k * (math.sin(2.1 * t + ph[0]) + 0.5 * math.sin(6.7 * t + ph[1]) + 0.2 * math.sin(17 * t + ph[4])), -10, 1.3 + k * (math.sin(1.7 * t + ph[2]) * 0.8 + 0.5 * math.sin(7.9 * t + ph[3]) + 0.2 * math.sin(19 * t + ph[5])))
            cam.keyframe_insert('location', frame=f)
        if c.get('flicker'): L.data.energy = 420 * (1 - c['flicker'] * (0.5 + 0.5 * math.sin(5 * t))); L.data.keyframe_insert('energy', frame=f)
    if c.get('hand'):
        a, b = c['hand']; h = box('hand', (4, -1, 1.2), (0.9, 0.3, 1.5), mat('skin', (0.75, 0.45, 0.32)), 0.12)
        for t, x in ((0, 4), (a, 4), (a + 0.25, 0.1), (b - 0.25, -0.1), (b, 4)): h.location.x = x; h.keyframe_insert('location', frame=t * c['fps'])
    truth = []
    for f in range(n):
        s.frame_set(f); x, z, a, sx, sz = motion(c, f / c['fps'])
        P = lambda x, y, z: (W / 2 + x * W / (5 + y / 2), H / 2 - (z - 1.3) * W / (5 + y / 2))   # the camera at rest, so shake is not part of the motion
        p, q = P(x, 0, z), P(x, -d * 0.35 if c['obj'] == 'block' else 0, z + d * sz / 2)
        truth.append([round(p[0], 2), round(p[1], 2), round(q[1], 2), round(sz, 4)])
    tmp = os.path.join(out, '_' + c['id']); os.makedirs(tmp, exist_ok=True); r.filepath = os.path.join(tmp, 'f'); bpy.ops.render.render(animation=True)
    vf = ['-vf', f"noise=alls={c['grain']}:allf=t"] if c.get('grain') else []
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-framerate', str(c['fps']), '-i', os.path.join(tmp, 'f%04d.png'), *vf, '-c:v', 'libvpx', '-g', '30', '-b:v', '1500k', '-pix_fmt', 'yuv420p', os.path.join(out, c['id'] + '.webm')], check=True)
    for q in os.listdir(tmp): os.remove(os.path.join(tmp, q))
    os.rmdir(tmp)
    json.dump({'w': W, 'h': H, 'fps': c['fps'], 'size': d * W / 5, 'truth': truth}, open(os.path.join(out, c['id'] + '.json'), 'w'))
    print('RENDERED', c['id'], flush=True)


os.makedirs(out, exist_ok=True)
for c in spec['cases']:
    if 'clip' not in c and (not ids or c['id'] in ids): render({**spec['defaults'], **c})
