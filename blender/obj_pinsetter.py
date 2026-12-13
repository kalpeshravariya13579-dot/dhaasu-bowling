"""Object 7: animated pinsetter parts - sweep bar (with hazard-stripe face) and the setting deck
(10 pin cups underneath).  Origins sit at the bottom-centre so the engine can just move them."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *
from PIL import Image, ImageDraw, ImageFont

reset()
EDGE, LW = L["EDGE"], L["LW"]

# face graphic for the sweep: chevrons + name
W, H = 1024, 128
im = Image.new("RGB", (W, H), (28, 30, 34))
d = ImageDraw.Draw(im)
for x in range(-H, W + H, 48):
    d.polygon([(x, H), (x + 24, H), (x + 24 + H * 0.6, 0), (x + H * 0.6, 0)], fill=(255, 182, 39))
d.rectangle((W // 2 - 210, 14, W // 2 + 210, H - 14), fill=(28, 30, 34))
f = ImageFont.truetype("/home/claude/b3d/fonts/Oswald.ttf", 78)
t = "DHAASU"
d.text((W // 2 - d.textlength(t, font=f) / 2, 8), t, font=f, fill=(255, 238, 205))
im.save(f"{TEX}/sweep_face.jpg", quality=90)

alu = pbr("alu", color=(0.62, 0.63, 0.66, 1), metal=1.0, rough=0.38)
dark = pbr("machine_dark", color=(0.05, 0.05, 0.055, 1), metal=0.5, rough=0.5)
stripe = pbr("stripe_gold", color=(1.0, 0.62, 0.08, 1), rough=0.4)
face_mat = pbr("sweep_face", base=f"{TEX}/sweep_face.jpg", rough=0.45)

# ---------------- sweep bar: rounded aluminium extrusion 1.46 m x 0.16 m x 0.045 m
BWD = 2 * EDGE - 0.05
prof = []
r = 0.012
for k in range(5):  # rounded rectangle cross-section in (y, z)
    a = math.pi + math.pi / 2 * k / 4
    prof.append((-0.0225 + r + r * math.cos(a), 0.012 + r * math.sin(a) + r - 0.012 + 0.0))
bar = box("sweep_bar", -BWD / 2, BWD / 2, -0.0225, 0.0225, 0.0, 0.16)
bev = bar.modifiers.new("b", "BEVEL"); bev.width = 0.008; bev.segments = 3
bpy.context.view_layer.objects.active = bar; bpy.ops.object.modifier_apply(modifier="b")
assign(bar, alu)
face = plane("sweep_face", -BWD / 2 + 0.02, BWD / 2 - 0.02, 0, 0.001, z=0)
face.data.vertices.foreach_set("co", [c for v in face.data.vertices for c in (v.co.x, -0.0232, 0.018 + (0.124 if v.co.y > 0.0005 else 0.0))])
# re-wind so the face points at the bowler (-y)
for p in face.data.polygons:
    p.flip()
uvl = face.data.uv_layers[0]
for poly in face.data.polygons:
    for li in poly.loop_indices:
        co = face.data.vertices[face.data.loops[li].vertex_index].co
        uvl.data[li].uv = ((co.x + BWD / 2 - 0.02) / (BWD - 0.04), (co.z - 0.018) / 0.124)
assign(face, face_mat)
arms = []
for s in (-1, 1):
    arms.append(box("arm", s * (BWD / 2 - 0.05) - 0.018, s * (BWD / 2 - 0.05) + 0.018, -0.015, 0.015, 0.15, 1.05))
    arms.append(box("hinge", s * (BWD / 2 - 0.05) - 0.03, s * (BWD / 2 - 0.05) + 0.03, -0.03, 0.03, 0.13, 0.19))
arm_obj = assign(join(arms, "sweep_arms"), dark)
sweep = join([bar, face, arm_obj], "sweep")

# ---------------- setting deck: 1.25 m long table with 10 pin cups underneath
DW, DL, DH = 2 * LW + 0.06, 1.25, 0.26
cy = 1.5 * L["ROW"]  # centre of the triangle relative to the head pin
top = box("deck_body", -DW / 2, DW / 2, -DL / 2, DL / 2, 0.06, DH)
bev = top.modifiers.new("b", "BEVEL"); bev.width = 0.012; bev.segments = 2
bpy.context.view_layer.objects.active = top; bpy.ops.object.modifier_apply(modifier="b")
assign(top, alu)
skirt = box("deck_skirt", -DW / 2 + 0.01, DW / 2 - 0.01, -DL / 2 + 0.01, DL / 2 - 0.01, 0.0, 0.065)
assign(skirt, dark)
band = box("deck_band", -DW / 2 - 0.002, DW / 2 + 0.002, -DL / 2 - 0.002, -DL / 2 + 0.03, 0.14, 0.175)
assign(band, stripe)
cups = []
for x, y in L["SPOTS"]:
    c = lathe("cup", [(0.0, 0.0605), (0.066, 0.0605), (0.07, 0.0), (0.075, 0.0), (0.075, 0.064), (0.0, 0.064)], 20)
    c.location = (x, y - L["HEAD"] - cy, 0)
    cups.append(c)
cup_obj = assign(join(cups, "deck_cups"), dark)
deck = join([top, skirt, band, cup_obj], "deck")

for o in (sweep, deck):
    for p in o.data.polygons:
        p.use_smooth = False
print("pinsetter tris", stats([sweep, deck]))
save_blend("pinsetter")
export_glb([sweep, deck], f"{ASSETS}/pinsetter.glb", img="JPEG", q=88)

# preview: deck hovering over a full rack, sweep down in front
if not os.environ.get("NOPREV"):
    pins = import_glb(f"{ASSETS}/pin.glb")
    pin = [o for o in pins if o.name == "pin"][0]
    for o in pins:
        if o is not pin: bpy.data.objects.remove(o)
    for x, y in L["SPOTS"]:
        p = pin.copy(); link(p); p.location = (x, y - L["HEAD"] - cy, 0)
    bpy.data.objects.remove(pin)
    deck.location.z = 0.62
    sweep.location = (0, -0.62, 0.02)
    studio(target=(0, -0.1, 0.35), dist=2.9, elev=14, azim=-25, lens=45, size=(900, 650), samples=40)
    render(f"{PREV}/07_pinsetter.png")
