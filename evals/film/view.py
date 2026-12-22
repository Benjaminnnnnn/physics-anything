"""Shows the rendered clips in Blender, nine to a page. Opens its own window; saves nothing.
   blender --factory-startup -P view.py -- CLIPS_DIR"""
import bpy, json, os, sys

d = sys.argv[sys.argv.index('--') + 1]
ids = [c['id'] for c in json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cases.json')))['cases'] if 'clip' not in c]
s = bpy.context.scene
s.render.resolution_x, s.render.resolution_y, s.render.fps = 1920, 1080, 30
s.view_settings.view_transform = 'Standard'
ed = s.sequence_editor_create(); PAGE = 90
seen = set()
for i in range(0, len(ids), 9): s.timeline_markers.new(f'page {i // 9 + 1}', frame=1 + i // 9 * PAGE)


def fill():
    for i, n in enumerate(ids):
        if n in seen or not os.path.exists(os.path.join(d, n + '.json')): continue   # the .json is written last, so the clip is complete
        seen.add(n); a, k = 1 + i // 9 * PAGE, i % 9; x, y = (k % 3 - 1) * 640, (1 - k // 3) * 360
        m = ed.strips.new_movie(n, os.path.join(d, n + '.webm'), channel=1 + k, frame_start=a, fit_method='ORIGINAL')
        m.transform.offset_x, m.transform.offset_y, m.blend_type = x, y, 'ALPHA_OVER'
        m.frame_final_duration = min(m.frame_final_duration, PAGE)
        t = ed.strips.new_effect(n + ' name', 'TEXT', channel=20 + k, frame_start=a, length=PAGE)
        t.text, t.font_size, t.location, t.color, t.use_box, t.box_color = n, 26, (0.5 + x / 1920, 0.5 + (y + 145) / 1080), (1, 1, 1, 1), True, (0, 0, 0, .7)
    return None if len(seen) == len(ids) else 5


fill()
s.frame_start, s.frame_end = 1, (len(ids) + 8) // 9 * PAGE


def show():
    w = bpy.context.window_manager.windows[0]; area = max(w.screen.areas, key=lambda a: a.width * a.height)
    w.workspace.sequencer_scene = s   # Blender 5: the preview shows this scene
    area.type = 'SEQUENCE_EDITOR'; area.spaces.active.view_type = 'PREVIEW'; area.spaces.active.show_overlays = False
    bpy.app.timers.register(play, first_interval=.5)


def play():
    w = bpy.context.window_manager.windows[0]; area = next(a for a in w.screen.areas if a.type == 'SEQUENCE_EDITOR')
    with bpy.context.temp_override(window=w, area=area, region=next(r for r in area.regions if r.type == 'PREVIEW')):
        bpy.ops.sequencer.view_all_preview()
        if not w.screen.is_animation_playing: bpy.ops.screen.animation_play()


bpy.context.preferences.view.show_splash = False
if not bpy.app.background:
    bpy.app.timers.register(fill, first_interval=5)
    bpy.app.timers.register(show, first_interval=1.5)
print('CLIPS', len(seen), 'of', len(ids))
