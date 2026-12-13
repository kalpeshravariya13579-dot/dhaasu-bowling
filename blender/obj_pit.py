"""Object 5: pin-deck surround - decorated kickbacks, tail plank, pit floor, hanging pit curtain, dark hood."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *
from PIL import Image, ImageDraw, ImageFilter

reset()
EDGE, LP = L["EDGE"], L["LP"]
KY0, KY1 = L["KICK_Y0"], L["PIT_BACK"]
ZF, ZT = L["PIT_FLOOR"], 0.98  # kickbacks run from the pit floor up into the hood

# ------------------------------------------------ kickback art: teal panel, gold border, rangoli mandala
W, H = 1024, 448
img = Image.new("RGB", (W, H))
px = img.load()
for y in range(H):
    for x in range(W):
        t = y / H
        px[x, y] = (int(8 + 6 * t), int(52 - 20 * t), int(46 - 16 * t))
d = ImageDraw.Draw(img, "RGBA")
GOLD, GOLD2, MAG, ORG = (240, 186, 80), (255, 222, 140), (214, 40, 110), (255, 130, 40)
def u_of(y): return (y - KY0) / (KY1 - KY0) * W
def v_of(z): return (1 - (z - ZF) / (ZT - ZF)) * H
# double border just above the lane line and at the top
for z, w in ((0.012, 5), (0.035, 2), (0.80, 4), (0.775, 2)):
    d.line([(0, v_of(z)), (W, v_of(z))], fill=GOLD, width=w)
# mandala centred in the part the bowler sees
cx, cy = u_of(18.15), v_of(0.40)
R = (v_of(0.06) - v_of(0.74)) / 2
for ring_r, n, col, ln in ((R * 0.98, 24, GOLD, 0.16), (R * 0.78, 16, MAG, 0.22), (R * 0.55, 12, ORG, 0.28), (R * 0.33, 8, GOLD2, 0.35)):
    for k in range(n):
        a = 2 * math.pi * k / n
        a2 = a + math.pi / n
        tip = (cx + math.cos(a) * ring_r, cy + math.sin(a) * ring_r)
        l = (cx + math.cos(a - math.pi / n * 0.9) * ring_r * (1 - ln), cy + math.sin(a - math.pi / n * 0.9) * ring_r * (1 - ln))
        r_ = (cx + math.cos(a + math.pi / n * 0.9) * ring_r * (1 - ln), cy + math.sin(a + math.pi / n * 0.9) * ring_r * (1 - ln))
        c0 = (cx + math.cos(a) * ring_r * (1 - ln * 1.6), cy + math.sin(a) * ring_r * (1 - ln * 1.6))
        d.polygon([c0, l, tip, r_], fill=col + (235,), outline=(40, 10, 10, 160))
    d.ellipse((cx - ring_r * (1 - ln * 1.5), cy - ring_r * (1 - ln * 1.5), cx + ring_r * (1 - ln * 1.5), cy + ring_r * (1 - ln * 1.5)), outline=GOLD + (200,), width=2)
d.ellipse((cx - R * 0.12, cy - R * 0.12, cx + R * 0.12, cy + R * 0.12), fill=MAG + (255,), outline=GOLD2, width=3)
# dotted paisley vine along the panel
for k in range(40):
    x = u_of(18.75) + k * 14
    y = v_of(0.42) + math.sin(k * 0.55) * 22
    if x > W - 10: break
    d.ellipse((x - 4, y - 4, x + 4, y + 4), fill=GOLD + (220,))
    if k % 4 == 0:
        d.ellipse((x - 9, y - 22, x + 9, y - 6), fill=ORG + (210,))
img = img.filter(ImageFilter.GaussianBlur(0.5))
img.save(f"{TEX}/kickback.jpg", quality=88)

kick_mat = pbr("kickback", base=f"{TEX}/kickback.jpg", rough=0.45)
dark = pbr("pit_dark", color=(0.012, 0.010, 0.012, 1), rough=0.9)
rubber = pbr("pit_rubber", color=(0.03, 0.028, 0.03, 1), rough=0.6)

def kick_panel(s):
    """Inner face at x = s*(EDGE+0.004): a slab 3 cm thick, art on the inside face only."""
    xi = s * (EDGE + 0.004)
    xo = s * (EDGE + 0.034)
    verts = [(xi, KY0, ZF), (xi, KY1, ZF), (xi, KY1, ZT), (xi, KY0, ZT)]
    uvs = [[(0, 0), (1, 0), (1, 1), (0, 1)]]
    faces = [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)]
    if s > 0:
        uvs = [[(0, 1), (1, 1), (1, 0), (0, 0)]]
    inner = mesh_obj(f"kick_in{s}", verts, faces, uvs, smooth=False)
    assign(inner, kick_mat)
    shell = box(f"kick_shell{s}", xo if s < 0 else xi + 0.002, xi - 0.002 if s < 0 else xo, KY0, KY1, ZF, ZT)
    # nose of the kickback facing the bowler gets a brass edge
    nose = box(f"kick_nose{s}", min(xi, xo) - 0.002, max(xi, xo) + 0.002, KY0 - 0.012, KY0, 0.0, ZT)
    return inner, shell, nose

brass = pbr("brass", color=(0.78, 0.55, 0.24, 1), metal=1.0, rough=0.28)
inners, shells, noses = [], [], []
for s in (-1, 1):
    a, b, c = kick_panel(s)
    inners.append(a); shells.append(b); noses.append(c)
kick_art = assign(join(inners, "kickbacks"), kick_mat)
kick_shell = assign(join(shells, "kick_shell"), dark)
kick_nose = assign(join(noses, "kick_nose"), brass)

# pit: tail-plank drop, floor, curtain with folds, hood
tail = box("tail_drop", -EDGE, EDGE, L["DECK_END"], L["DECK_END"] + 0.03, ZF, -0.002)
floor = box("pit_floor", -EDGE - 0.004, EDGE + 0.004, L["DECK_END"], KY1, ZF - 0.04, ZF)
hood = box("pit_hood", -EDGE - 0.04, EDGE + 0.04, L["MASK_Y"] + 0.05, KY1, ZT, ZT + 0.03)
pit_parts = assign(join([tail, floor, hood], "pit"), dark)

# hanging curtain: vertical folds, slight sway at the bottom
cv, cf = [], []
NX, NZ = 64, 10
yc = KY1 - 0.12
for j in range(NZ + 1):
    z = ZF + 0.02 + (ZT - ZF - 0.02) * j / NZ
    for i in range(NX + 1):
        x = -EDGE + 2 * EDGE * i / NX
        cv.append((x, yc + 0.025 * math.sin(i * 0.9) * (0.4 + 0.6 * (1 - j / NZ)), z))
for j in range(NZ):
    for i in range(NX):
        a = j * (NX + 1) + i
        cf.append((a, a + NX + 1, a + NX + 2, a + 1))
curtain = mesh_obj("pit_curtain", cv, cf, smooth=True)
assign(curtain, rubber)

objs = [kick_art, kick_shell, kick_nose, pit_parts, curtain]
per_lane(*objs)
print("pit tris", stats(objs))
save_blend("pit")
export_glb(objs, f"{ASSETS}/pit.glb", img="JPEG", q=88)

alley_preview(f"{PREV}/05_pit.png", [f"{ASSETS}/lane.glb", f"{ASSETS}/gutters.glb", f"{ASSETS}/pit.glb"],
              cams=[((0.0, -2.6, 1.05), (0, 18.9, 0.22), 50), ((0.35, 15.2, 0.55), (-0.1, 18.8, 0.3), 28)])
