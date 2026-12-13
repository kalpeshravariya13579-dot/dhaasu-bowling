"""Object 8: the hall - panelled walls, wall over the masking unit, slatted ceiling with beams,
copper pendants, akash-kandil star lanterns, brass deepstambh lamp towers, string lights."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *
from PIL import Image, ImageDraw, ImageFilter

reset()
WX, CEIL, LP = L["WALL_X"], L["CEIL"], L["LP"]
Y0, Y1 = -6.5, L["PIT_BACK"] + 0.3
YM = L["MASK_Y"] + 0.07

# ------------------------------------------------ wall texture: maroon wainscot, brass rail, teal panels with gold frames
TW, TH = 1024, 1024          # covers 3.0 m (u) x 3.05 m (v)
SU, SV = 3.0, CEIL
im = Image.new("RGB", (TW, TH), (14, 52, 46))
d = ImageDraw.Draw(im, "RGBA")
def Y(z): return int((1 - z / SV) * TH)
def X(y): return int(y / SU * TW)
rail = 1.10
d.rectangle((0, Y(rail), TW, TH), fill=(70, 12, 26))
for k in range(0, TW, 34):        # wainscot boards
    d.line([(k, Y(rail)), (k, TH)], fill=(0, 0, 0, 70), width=2)
    d.line([(k + 2, Y(rail)), (k + 2, TH)], fill=(255, 160, 150, 14), width=2)
for k in range(4):                # raised panels in the wainscot
    x0 = X(0.08 + k * 0.75); x1 = X(0.08 + k * 0.75 + 0.62)
    d.rectangle((x0, Y(0.95), x1, Y(0.18)), outline=(30, 4, 10, 200), width=6)
    d.rectangle((x0 + 6, Y(0.95) + 6, x1 - 6, Y(0.18) - 6), outline=(160, 60, 70, 60), width=2)
d.rectangle((0, Y(rail) - 9, TW, Y(rail) + 9), fill=(214, 158, 64))
d.rectangle((0, Y(rail) - 2, TW, Y(rail) + 1), fill=(255, 226, 150))
d.rectangle((0, Y(0.06), TW, TH), fill=(30, 6, 12))
for k in range(2):                # framed teal panels above
    x0 = X(0.15 + k * 1.5); x1 = X(0.15 + k * 1.5 + 1.2)
    d.rectangle((x0, Y(2.85), x1, Y(1.30)), outline=(214, 158, 64, 230), width=7)
    d.rectangle((x0 + 16, Y(2.85) + 16, x1 - 16, Y(1.30) - 16), outline=(214, 158, 64, 110), width=3)
    cx, cy = (x0 + x1) // 2, (Y(2.85) + Y(1.30)) // 2
    for r, col in ((120, (214, 158, 64, 90)), (84, (230, 60, 120, 80)), (48, (255, 140, 40, 90))):
        for a in range(16):
            ang = a * math.pi / 8
            d.ellipse((cx + math.cos(ang) * r - 14, cy + math.sin(ang) * r - 14, cx + math.cos(ang) * r + 14, cy + math.sin(ang) * r + 14), outline=col, width=3)
    d.ellipse((cx - 22, cy - 22, cx + 22, cy + 22), fill=(214, 158, 64, 160))
im = im.filter(ImageFilter.GaussianBlur(0.6))
im.save(f"{TEX}/wall.jpg", quality=86)

# ceiling planks
cim = Image.new("RGB", (512, 512), (36, 16, 10))
cd = ImageDraw.Draw(cim, "RGBA")
for k in range(0, 512, 32):
    cd.rectangle((0, k, 512, k + 2), fill=(0, 0, 0, 120))
    cd.rectangle((0, k + 3, 512, k + 4), fill=(255, 200, 150, 10))
cim.save(f"{TEX}/ceiling.jpg", quality=86)

wall_mat = pbr("wall", base=f"{TEX}/wall.jpg", rough=0.7)
ceil_mat = pbr("ceiling", base=f"{TEX}/ceiling.jpg", rough=0.85)
beam_mat = pbr("beam", color=(0.035, 0.014, 0.008, 1), rough=0.7)
copper = pbr("copper", color=(0.85, 0.45, 0.25, 1), metal=1.0, rough=0.3)
brass = pbr("brass", color=(0.78, 0.55, 0.24, 1), metal=1.0, rough=0.28)
warm = pbr("bulb_warm", color=(1, 0.9, 0.7, 1), emissive=(1.0, 0.78, 0.45, 1), emissive_strength=8.0, rough=0.2)

def vwall(name, x, y0, y1, z0, z1, facing):
    """Vertical wall at x facing +x (facing=1) or -x, UV u along y (metres/SU), v along z."""
    verts = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
    f = (0, 1, 2, 3) if facing > 0 else (3, 2, 1, 0)
    uv = {0: (y0 / SU, z0 / SV), 1: (y1 / SU, z0 / SV), 2: (y1 / SU, z1 / SV), 3: (y0 / SU, z1 / SV)}
    return mesh_obj(name, verts, [f], [[uv[i] for i in f]], smooth=False)

walls = [vwall("wall_l", -WX, Y0, Y1, 0, CEIL, 1), vwall("wall_r", WX, Y0, Y1, 0, CEIL, -1)]
# wall above the masking unit (faces the bowler, -y)
top = mesh_obj("wall_top", [(-WX, YM, L["MASK_Z1"] - 0.05), (WX, YM, L["MASK_Z1"] - 0.05), (WX, YM, CEIL), (-WX, YM, CEIL)],
               [(3, 2, 1, 0)], [[(-WX / SU, 1.0), (WX / SU, 1.0), (WX / SU, (L["MASK_Z1"] - 0.05) / SV), (-WX / SU, (L["MASK_Z1"] - 0.05) / SV)]], smooth=False)
walls.append(top)
wall_obj = assign(join(walls, "walls"), wall_mat)
ceil = assign(plane("ceiling", -WX, WX, Y0, Y1, z=CEIL, u0=0, u1=2 * WX / 1.6, v0=0, v1=(Y1 - Y0) / 1.6), ceil_mat)
for p in ceil.data.polygons: p.flip()
beams = [box("bm", -WX, WX, y - 0.11, y + 0.11, CEIL - 0.2, CEIL) for y in (-3.0, 1.0, 5.0, 9.0, 13.0, 16.9)]
beams += [box("bl", x - 0.09, x + 0.09, Y0, Y1, CEIL - 0.14, CEIL) for x in (-LP / 2 - LP / 2, -LP / 2, LP / 2, LP / 2 + LP / 2)]
beam_obj = assign(join(beams, "beams"), beam_mat)

# ------------------------------------------------ copper pendants (between lanes so they never hide the pins)
shade_prof = [(0.0, 0.30), (0.03, 0.30), (0.06, 0.28), (0.15, 0.22), (0.24, 0.12), (0.29, 0.03), (0.30, 0.0)]
shades, cords, bulbs, inner = [], [], [], []
LAMPS = [(x, y) for x in (-LP / 2, LP / 2, -LP * 1.5 + 0.35, LP * 1.5 - 0.35) for y in (2.0, 7.0, 12.0)]
for x, y in LAMPS:
    zl = 2.05
    s = lathe("sh", sorted(shade_prof, key=lambda p: p[1]), 32)
    s.location = (x, y, zl)
    shades.append(s)
    cords.append(box("cd", x - 0.004, x + 0.004, y - 0.004, y + 0.004, zl + 0.29, CEIL - 0.15))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=0.06, location=(x, y, zl + 0.02))
    bulbs.append(bpy.context.active_object)
for o in shades:
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
shade_obj = assign(join(shades, "pendant_shades"), copper)
cord_obj = assign(join(cords, "pendant_cords"), beam_mat)
bulb_obj = assign(join(bulbs, "pendant_bulbs"), warm)

# ------------------------------------------------ akash kandil: glowing 5-point star lanterns with tassels
paper = pbr("kandil_paper", color=(1.0, 0.35, 0.08, 1), emissive=(1.0, 0.36, 0.06, 1), emissive_strength=1.3, rough=0.6)
paper2 = pbr("kandil_paper_pink", color=(1.0, 0.15, 0.4, 1), emissive=(1.0, 0.12, 0.38, 1), emissive_strength=1.3, rough=0.6)
tassel = pbr("tassel", color=(0.9, 0.08, 0.1, 1), rough=0.8)
def star_prism(name, cx, cy, cz, R=0.24, r=0.10, depth=0.14):
    pts = []
    for k in range(10):
        a = math.pi / 2 + k * math.pi / 5
        rr = R if k % 2 == 0 else r
        pts.append((rr * math.cos(a), rr * math.sin(a)))
    verts = []
    for yv in (-depth / 2, depth / 2):
        verts += [(cx + x, cy + yv, cz + z) for x, z in pts]
    # pyramids to front and back give the classic faceted look
    verts += [(cx, cy - depth / 2 - 0.08, cz), (cx, cy + depth / 2 + 0.08, cz)]
    faces = []
    for k in range(10):
        a, b = k, (k + 1) % 10
        faces.append((a, b, 10 + b, 10 + a))
        faces.append((b, a, 20))
        faces.append((10 + a, 10 + b, 21))
    return mesh_obj(name, verts, faces, smooth=False)
kand, kand2, tass, frames = [], [], [], []
KANDILS = [(x, y) for x in (-LP / 2, LP / 2) for y in (4.5, 9.5, 14.5)]
for i, (x, y) in enumerate(KANDILS):
    zc = 2.32
    (kand if i % 2 == 0 else kand2).append(star_prism("k", x, y, zc))
    frames.append(box("kf", x - 0.003, x + 0.003, y - 0.003, y + 0.003, zc + 0.24, CEIL - 0.15))
    for k in range(5):
        a = -math.pi / 2 + (k - 2) * 0.22
        tass.append(box("ts", x + (k - 2) * 0.05 - 0.004, x + (k - 2) * 0.05 + 0.004, y - 0.004, y + 0.004, zc - 0.55 + abs(k - 2) * 0.06, zc - 0.12))
kandil_o = assign(join(kand, "kandil_orange"), paper)
kandil_p = assign(join(kand2, "kandil_pink"), paper2)
tassel_obj = assign(join(tass + frames, "kandil_tassels"), tassel)

# ------------------------------------------------ deepstambh: brass lamp towers flanking the facade
flame = pbr("flame", color=(1, 0.6, 0.2, 1), emissive=(1.0, 0.55, 0.15, 1), emissive_strength=10.0)
towers, flames = [], []
for sx in (-1, 1):
    x, y = sx * (WX - 0.42), L["MASK_Y"] - 0.55
    prof = [(0.0, 0.0), (0.20, 0.0), (0.20, 0.04), (0.14, 0.07), (0.07, 0.12), (0.06, 0.40), (0.05, 1.45), (0.035, 1.5), (0.05, 1.56), (0.0, 1.62)]
    t = lathe("ds", prof, 28); t.location = (x, y, L["CAP_H"]); towers.append(t)
    for k, (zt, rt, n) in enumerate(((0.45, 0.26, 10), (0.72, 0.22, 9), (0.98, 0.18, 8), (1.22, 0.14, 6), (1.42, 0.10, 5))):
        tray = lathe("tr", [(0.0, -0.012), (rt + 0.02, -0.012), (rt + 0.03, 0.02), (0.0, 0.02)], 32)
        tray.location = (x, y, L["CAP_H"] + zt); towers.append(tray)
        for j in range(n):
            a = 2 * math.pi * j / n
            px, py = x + math.cos(a) * rt, y + math.sin(a) * rt
            dy = lathe("dy", [(0.0, 0.0), (0.02, 0.0), (0.035, 0.015), (0.04, 0.025), (0.0, 0.025)], 12)
            dy.location = (px, py, L["CAP_H"] + zt + 0.02); towers.append(dy)
            fl = lathe("fl", [(0.0, 0.0), (0.012, 0.012), (0.013, 0.025), (0.007, 0.04), (0.0, 0.06)], 8)
            fl.location = (px, py, L["CAP_H"] + zt + 0.045); flames.append(fl)
    fl = lathe("fl", [(0.0, 0.0), (0.02, 0.02), (0.022, 0.04), (0.01, 0.07), (0.0, 0.1)], 10)
    fl.location = (x, y, L["CAP_H"] + 1.62); flames.append(fl)
tower_obj = assign(join(towers, "deepstambh"), brass)
flame_obj = assign(join(flames, "deepstambh_flames"), flame)

# ------------------------------------------------ string lights: catenaries along both walls and across the top wall
cols = {"fairy_gold": (1.0, 0.72, 0.3), "fairy_pink": (1.0, 0.2, 0.55), "fairy_teal": (0.2, 1.0, 0.85)}
groups = {k: [] for k in cols}
wire = []
def catenary(p0, p1, sag, n):
    out = []
    for k in range(n + 1):
        t = k / n
        out.append(tuple(p0[i] + (p1[i] - p0[i]) * t for i in range(3)))
        out[-1] = (out[-1][0], out[-1][1], out[-1][2] - sag * math.sin(math.pi * t))
    return out
spans = []
for sx in (-1, 1):
    x = sx * (WX - 0.03)
    for y0 in range(-6, 17, 3):
        spans.append(catenary((x, y0, 2.75), (x, min(y0 + 3, 17.3), 2.75), 0.25, 14))
for x0 in range(-4, 4, 2):
    spans.append(catenary((x0 * 0.94, YM - 0.03, 2.9), ((x0 + 2) * 0.94, YM - 0.03, 2.9), 0.16, 14))
k = 0
for sp in spans:
    for p in sp[1:-1]:
        key = list(cols)[k % 3]; k += 1
        bpy.ops.mesh.primitive_uv_sphere_add(segments=6, ring_count=4, radius=0.014, location=p)
        groups[key].append(bpy.context.active_object)
string_objs = []
for key, col in cols.items():
    string_objs.append(assign(join(groups[key], "string_" + key), pbr(key, color=(*col, 1), emissive=(*col, 1), emissive_strength=7.0)))

objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
print("room objs", len(objs), "tris", stats(objs))
save_blend("room")
export_glb(objs, f"{ASSETS}/room.glb", img="JPEG", q=86)
