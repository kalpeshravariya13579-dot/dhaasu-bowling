import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *
bpy.ops.wm.open_mainfile(filepath=f"{ROOT}/blend/zombie.blend")
sc = bpy.context.scene
rig = bpy.data.objects["zombie_rig"]
mode = sys.argv[-1] if len(sys.argv) > 1 else "lineup"

def solo(track):
    for t in rig.animation_data.nla_tracks:
        t.mute = t.name != track

def show_only(var):
    for o in bpy.data.objects:
        v = o.get("variant")
        if v:
            o.hide_render = v != var

if mode == "lineup":
    # three variants side by side, mid-walk
    solo("walk")
    for i, var in enumerate(("uncle", "babu", "dulha")):
        pass
    # duplicate rig per variant: simpler to render three times and stitch
    outs = []
    for i, (var, fr) in enumerate((("uncle", 8), ("babu", 18), ("dulha", 28))):
        show_only(var)
        sc.frame_set(fr)
        if i == 0:
            studio(target=(0, 0, 0.95), dist=3.4, elev=6, azim=-28, lens=50, size=(520, 820), samples=32, floor=True)
        p = f"{PREV}/z_{var}.png"
        render(p)
        outs.append(p)
else:
    show_only("uncle")
    first = True
    for act, frames in (("walk", (0, 10, 20, 30)), ("attack", (8, 14)), ("die", (22, 40))):
        solo(act)
        for fr in frames:
            sc.frame_set(fr)
            if first:
                studio(target=(0, 0, 0.85), dist=3.6, elev=8, azim=-60, lens=45, size=(380, 600), samples=16, floor=True)
                first = False
            render(f"{PREV}/za_{act}_{fr:02d}.png")
