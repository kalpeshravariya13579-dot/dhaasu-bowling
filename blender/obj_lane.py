"""Object 3: the lane bed - approach, maple heads, pine mid-lane, synthetic pin deck,
and all USBC markings (foul line, approach dots, lane dots, arrows, range finders, pin spots)."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *

reset()
LW, EDGE, BW = L["LW"], L["EDGE"], 2 * L["LW"] / L["BOARDS"]
H0, H1, D0, D1 = L["HEADS_END"], L["DECK_Y0"], L["DECK_Y0"], L["DECK_END"]

def board_x(b):  # board 1 = rightmost (+x) for a right-hander
    return LW - (b - 0.5) * BW

# ------------------------------------------------ wood strips
mats = {}
for name in ("lane_heads", "lane_pine", "lane_deck", "lane_approach"):
    mats[name] = pbr(name, base=f"{TEX}/{name}.jpg", rough_img=f"{TEX}/{name}_orm.png")
heads = assign(plane("lane_heads", -LW, LW, 0.0, H0, v1=H0 / 2.44, ny=6), mats["lane_heads"])
pine = assign(plane("lane_pine", -LW, LW, H0, H1, v1=(H1 - H0) / 3.05, ny=16), mats["lane_pine"])
deck = assign(plane("lane_deck", -LW, LW, D0, D1, v1=(D1 - D0) / 1.757, ny=2), mats["lane_deck"])
# approach: one floor across every lane, boards keep the lane's board width
AX = L["WALL_X"]
approach = assign(plane("approach", -AX, AX, -L["APPROACH"] - 0.6, 0.0, u0=(-AX + LW) / (2 * LW), u1=(AX + LW) / (2 * LW),
                        v0=0, v1=(L["APPROACH"] + 0.6) / 2.44, nx=8, ny=4), mats["lane_approach"])

# ------------------------------------------------ markings (one decal mesh per lane)
verts, faces = [], []
Z = 0.0006
def poly(pts):
    i0 = len(verts)
    verts.extend([(x, y, Z) for x, y in pts])
    faces.append(tuple(range(i0, i0 + len(pts))))
def disc(cx, cy, r, n=18):
    poly([(cx + r * math.cos(2 * math.pi * k / n), cy + r * math.sin(2 * math.pi * k / n)) for k in range(n)])
def ring(cx, cy, r0, r1, n=28):
    i0 = len(verts)
    for k in range(n):
        a = 2 * math.pi * k / n
        verts.append((cx + r0 * math.cos(a), cy + r0 * math.sin(a), Z))
        verts.append((cx + r1 * math.cos(a), cy + r1 * math.sin(a), Z))
    for k in range(n):
        a, b = i0 + 2 * k, i0 + 2 * ((k + 1) % n)
        faces.append((a, b, b + 1, a + 1))
def rect(x0, x1, y0, y1):
    poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])

# lane dots at 7 ft
for b in (3, 5, 8, 11, 14, 26, 29, 32, 35, 37):
    disc(board_x(b), 7 * 0.3048, 0.0118)
# targeting arrows (chevron, centre arrow furthest)
for b in (5, 10, 15, 20, 25, 30, 35):
    y = 4.88 - abs(b - 20) / 5 * 0.32
    x = board_x(b)
    poly([(x - BW * 0.48, y - 0.155), (x + BW * 0.48, y - 0.155), (x + BW * 0.07, y - 0.01), (x, y), (x - BW * 0.07, y - 0.01)])
# range finders 34-40 ft
for b in (10, 30):
    rect(board_x(b) - 0.003, board_x(b) + 0.003, 34 * 0.3048, 40 * 0.3048)
# approach dots: 2-6" behind the foul line, at 12 ft and 15 ft
for y in (-0.10, -12 * 0.3048, -15 * 0.3048):
    for b in (3, 5, 8, 11, 14, 20, 26, 29, 32, 35, 37):
        disc(board_x(b), y, 0.0118 if y > -1 else 0.0135)
# pin spots
for x, y in L["SPOTS"]:
    ring(x, y, 0.0255, 0.0290)
marks = mesh_obj("lane_marks", verts, faces, smooth=False)
assign(marks, pbr("lane_mark", color=(0.13, 0.045, 0.02, 1), rough=0.12))
# foul line across lane + gutters (separate: darker, slightly wider)
fl = assign(plane("foul_line", -EDGE, EDGE, -0.0095, 0.0095, z=Z), pbr("foul_line", color=(0.04, 0.012, 0.016, 1), rough=0.3))

lane_objs = [heads, pine, deck, marks, fl]
per_lane(*lane_objs)
print("lane tris", stats(lane_objs + [approach]))
dump_layout()
save_blend("lane")
export_glb(lane_objs + [approach], f"{ASSETS}/lane.glb", img="JPEG", q=88)

# ------------------------------------------------ preview from the bowler's eye with a full rack
bpy.ops.import_scene.gltf(filepath=f"{ASSETS}/pin.glb")
pin_src = bpy.data.objects["pin"]
bpy.data.objects.remove(bpy.data.objects["pin_lod1"])
pin_src.rotation_euler = (0, 0, 0)
for k, (x, y) in enumerate(L["SPOTS"]):
    p = pin_src if k == 0 else pin_src.copy()
    if k:
        link(p)
    p.location = (x, y, 0)
sc = bpy.context.scene
sc.render.resolution_x, sc.render.resolution_y = 1280, 720
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Medium High Contrast"
w = bpy.data.worlds.new("w"); w.use_nodes = True
w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.006, 0.007, 1)
sc.world = w
cd = bpy.data.cameras.new("cam"); cd.lens = 50
cam = bpy.data.objects.new("cam", cd); link(cam)
cam.location = (0.0, -2.6, 1.05)
cam.rotation_euler = (Vector((0, 18.9, 0.22)) - cam.location).to_track_quat("-Z", "Y").to_euler()
sc.camera = cam
for y in (1.5, 6, 10.5, 15):
    ld = bpy.data.lights.new("lamp", "AREA"); ld.energy = 260; ld.size = 1.2; ld.color = (1, 0.86, 0.68)
    lo = bpy.data.objects.new("lamp", ld); link(lo); lo.location = (0, y, 2.9)
ld = bpy.data.lights.new("deck", "SPOT"); ld.energy = 900; ld.spot_size = math.radians(70); ld.color = (1, 0.95, 0.88)
lo = bpy.data.objects.new("deckspot", ld); link(lo); lo.location = (0, 16.6, 1.3)
lo.rotation_euler = (Vector((0, 18.7, 0)) - lo.location).to_track_quat("-Z", "Y").to_euler()
render(f"{PREV}/03_lane.png")
