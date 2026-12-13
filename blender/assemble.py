"""Assemble every object into the full alley, export alley.glb, render the hero shot
and a 360 panorama used as the reflection map in the game."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *

reset()
objs = []
for g in ("lane", "gutters", "pit", "masking", "room"):
    objs += import_glb(f"{ASSETS}/{g}.glb")
objs += place_lanes([o for o in objs if o.get("per_lane")])
for o in objs:
    o.select_set(False)
static = [o for o in bpy.context.scene.objects if o.type == "MESH"]
print("alley objects", len(static), "tris", stats(static))
export_glb(static, f"{ASSETS}/alley.glb", img="JPEG", q=86)

# --------------------------------------------- lights roughly matching the game's
def light(kind, loc, energy, color=(1, 0.86, 0.68), size=0.3, aim=None, spot=None):
    ld = bpy.data.lights.new("l", kind); ld.energy = energy; ld.color = color
    if kind == "AREA": ld.size = size
    if kind == "POINT": ld.shadow_soft_size = size
    if kind == "SPOT": ld.spot_size = spot or math.radians(60); ld.spot_blend = 0.6; ld.shadow_soft_size = size
    lo = bpy.data.objects.new("l", ld); link(lo); lo.location = loc
    if aim: lo.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return lo
LP = L["LP"]
for x in (-LP / 2, LP / 2, -LP * 1.5 + 0.35, LP * 1.5 - 0.35):
    for y in (2.0, 7.0, 12.0):
        light("POINT", (x, y, 1.98), 60, size=0.05)
for lx in L["LANES"]:
    light("SPOT", (lx, L["MASK_Y"] + 0.12, 0.76), 420, (1, 0.95, 0.86), 0.25, aim=(lx, 18.7, 0), spot=math.radians(95))
    light("AREA", (lx, L["MASK_Y"] - 0.4, 2.9), 120, (1, 0.8, 0.6), 1.5, aim=(lx, L["MASK_Y"], 1.6))
for y in (-2, 4, 10, 15):
    light("AREA", (0, y, 2.85), 90, (1, 0.85, 0.7), 2.5, aim=(0, y, 0))

# props for the hero shot: racks on every lane and a ball on the approach
src = import_glb(f"{ASSETS}/pin.glb")
pin = [o for o in src if o.name == "pin"][0]
for o in src:
    if o is not pin: bpy.data.objects.remove(o)
for lx in L["LANES"]:
    for x, y in L["SPOTS"]:
        p = pin.copy(); link(p); p.location = (lx + x, y, 0)
bpy.data.objects.remove(pin)
bsrc = import_glb(f"{ASSETS}/ball.glb")
ball = bsrc[0]
ball.location = (0.12, 1.8, L["BALL_R"])
ball.rotation_euler = (0.4, 0.2, 2.6)

sc = bpy.context.scene
sc.cycles.use_denoising = True
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
w = bpy.data.worlds.new("w")
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.01, 0.005, 0.006, 1)
sc.world = w
sc.cycles.use_light_tree = True

def cam(loc, tgt, lens, name="cam"):
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.clip_end = 200
    c = bpy.data.objects.new(name, cd); link(c); c.location = loc
    c.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return c

if not os.environ.get("NOPREV"):
    sc.render.resolution_x, sc.render.resolution_y = 1600, 900
    sc.cycles.samples = int(os.environ.get("SAMPLES", 64))
    sc.camera = cam((0.0, -2.9, 1.10), (0, 18.9, 0.55), 36)
    render(f"{PREV}/08_alley_hero.png")
    sc.camera = cam((-1.0, 11.0, 0.55), (0.0, 18.4, 0.45), 30, "cam2")
    render(f"{PREV}/08_alley_pins.png")

# --------------------------------------------- reflection panorama from mid-lane at ball height
if not os.environ.get("NOENV"):
    ball.hide_render = True
    pc = bpy.data.cameras.new("pano"); pc.type = "PANO"
    try:
        pc.panorama_type = "EQUIRECTANGULAR"
    except Exception:
        sc.cycles.panorama_type = "EQUIRECTANGULAR"
    po = bpy.data.objects.new("pano", pc); link(po)
    po.location = (0, 12.0, 0.35)
    po.rotation_euler = (math.pi / 2, 0, -math.pi / 2)  # equirect centre looks down the lane (+y)
    sc.camera = po
    sc.render.resolution_x, sc.render.resolution_y = 1024, 512
    sc.cycles.samples = 48
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.image_settings.file_format = "HDR"
    sc.render.filepath = f"{ASSETS}/env.hdr"
    bpy.ops.render.render(write_still=True)
    print("env written")
