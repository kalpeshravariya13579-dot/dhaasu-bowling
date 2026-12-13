"""Object 4: round gutters, ball-return cappings with neon edge + brass trim, foul-light posts."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *

reset()
LW, GW, GD, EDGE, LP = L["LW"], L["GW"], L["GD"], L["EDGE"], L["LP"]
CAP_H = L["CAP_H"]
Y0, Y1 = 0.0, L["DECK_END"] + 0.05

# ------------------------------------------------ round gutter: circular arc, chord GW, sagitta GD
Rg = (GW * GW / 4 + GD * GD) / (2 * GD)
def gutter_profile(n=18):
    cx, cz = LW + GW / 2, -GD + Rg
    half = math.asin((GW / 2) / Rg)
    pts = []
    for k in range(n + 1):
        a = -half + 2 * half * k / n
        pts.append((cx + Rg * math.sin(a), cz - Rg * math.cos(a)))
    # lip rolls over at the lane edge and climbs the capping wall on the outside
    return [(LW - 0.004, 0.0)] + pts + [(EDGE + 0.004, CAP_H - 0.006)]

def sweep(name, prof, y0, y1, ny=8, side=1):
    verts, faces, uvs = [], [], []
    n = len(prof)
    s = [0.0]
    for a, b in zip(prof, prof[1:]):
        s.append(s[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * j / ny
        for x, z in prof:
            verts.append((x * side, y, z))
    for j in range(ny):
        for i in range(n - 1):
            a = j * n + i
            f = (a, a + 1, a + n + 1, a + n)
            faces.append(f if side > 0 else f[::-1])
            uv = [(s[i] / s[-1], (y0 + (y1 - y0) * j / ny) / 2), (s[i + 1] / s[-1], (y0 + (y1 - y0) * j / ny) / 2),
                  (s[i + 1] / s[-1], (y0 + (y1 - y0) * (j + 1) / ny) / 2), (s[i] / s[-1], (y0 + (y1 - y0) * (j + 1) / ny) / 2)]
            uvs.append(uv if side > 0 else uv[::-1])
    return mesh_obj(name, verts, faces, uvs, smooth=True)

gut_mat = pbr("gutter", color=(0.055, 0.008, 0.016, 1), rough=0.33)
gl = sweep("gutter_l", gutter_profile(), Y0, Y1, side=-1)
gr = sweep("gutter_r", gutter_profile(), Y0, Y1, side=1)
gutter = join([gl, gr], "gutters")
assign(gutter, gut_mat)
per_lane(gutter)

# ------------------------------------------------ cappings (flat top, rounded nose, between and beside lanes)
cap_mat = pbr("capping", base=f"{TEX}/capping.jpg", rough_img=f"{TEX}/capping_orm.png")
brass = pbr("brass", color=(0.78, 0.55, 0.24, 1), metal=1.0, rough=0.28)
neon = pbr("neon_teal", color=(0.0, 0.0, 0.0, 1), emissive=(0.15, 1.0, 0.88, 1), emissive_strength=6.0, rough=0.4)
CAP_END = L["KICK_Y0"]

def capping(x0, x1, name):
    """Profile across x: vertical wall at both sides with a rounded top edge; extruded along y."""
    r = 0.012
    prof = [(x0, 0.0)]
    for k in range(5):
        a = math.pi / 2 * k / 4
        prof.append((x0 + r - r * math.cos(a), CAP_H - r + r * math.sin(a)))
    for k in range(5):
        a = math.pi / 2 * k / 4
        prof.append((x1 - r + r * math.sin(a), CAP_H - r + r * math.cos(a)))
    prof.append((x1, 0.0))
    verts, faces, uvs = [], [], []
    n = len(prof)
    for y in (Y0 - 0.0, CAP_END):
        for x, z in prof:
            verts.append((x, y, z))
    for i in range(n - 1):
        faces.append((i, i + 1, n + i + 1, n + i))
        uvs.append([(prof[i][0], Y0 / 2.4), (prof[i + 1][0], Y0 / 2.4), (prof[i + 1][0], CAP_END / 2.4), (prof[i][0], CAP_END / 2.4)])
    # end caps
    faces.append(tuple(range(n))[::-1]); uvs.append([(prof[i][0], prof[i][1]) for i in range(n)][::-1])
    faces.append(tuple(range(n, 2 * n))); uvs.append([(prof[i][0], prof[i][1]) for i in range(n)])
    ob = mesh_obj(name, verts, faces, uvs, smooth=False)
    bpy.context.view_layer.objects.active = ob
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    return ob

caps = []
mid0, mid1 = EDGE, LP - EDGE
for k, (a, b) in enumerate(((-LP + EDGE, -EDGE), (EDGE, LP - EDGE), (-L["WALL_X"], -LP - EDGE), (LP + EDGE, L["WALL_X"]))):
    caps.append(capping(a, b, f"cap{k}"))
capping_obj = join(caps, "cappings")
assign(capping_obj, cap_mat)

# neon edge + thin brass trim running along every gutter side of the cappings
trims, neons = [], []
for lx in L["LANES"]:
    for s in (-1, 1):
        x = lx + s * (EDGE + 0.003)
        neons.append(box("n", x - 0.004, x + 0.004, Y0 + 0.05, CAP_END, CAP_H - 0.004, CAP_H + 0.003))
        xb = lx + s * (EDGE + 0.024)
        trims.append(box("t", xb - 0.003, xb + 0.003, Y0, CAP_END, CAP_H, CAP_H + 0.004))
neon_obj = assign(join(neons, "neon_edges"), neon)
trim_obj = assign(join(trims, "brass_trim"), brass)

# ------------------------------------------------ foul-line light posts (one each side of every lane)
post_mat = pbr("post", color=(0.035, 0.03, 0.035, 1), rough=0.35, metal=0.4)
lens_mat = pbr("foul_lens", color=(0.2, 0.0, 0.0, 1), emissive=(1.0, 0.08, 0.05, 1), emissive_strength=3.0, rough=0.2)
posts, lenses = [], []
for s in (-1, 1):
    x = s * (EDGE + 0.05)
    posts.append(box("p", x - 0.03, x + 0.03, -0.035, 0.035, CAP_H, CAP_H + 0.085))
    lenses.append(box("l", x - 0.031 if s > 0 else x + 0.025, x - 0.025 if s > 0 else x + 0.031, -0.02, 0.02, CAP_H + 0.03, CAP_H + 0.07))
post_obj = assign(join(posts, "foul_posts"), post_mat)
lens_obj = assign(join(lenses, "foul_lenses"), lens_mat)
per_lane(post_obj, lens_obj)

objs = [gutter, capping_obj, neon_obj, trim_obj, post_obj, lens_obj]
for o in objs:
    bpy.context.view_layer.objects.active = o
print("gutters tris", stats(objs))
save_blend("gutters")
export_glb(objs, f"{ASSETS}/gutters.glb", img="JPEG", q=86)

alley_preview(f"{PREV}/04_gutters.png", [f"{ASSETS}/lane.glb", f"{ASSETS}/gutters.glb"],
              cams=[((0.0, -2.6, 1.05), (0, 18.9, 0.22), 50), ((0.95, -0.6, 0.32), (-0.2, 3.0, 0.0), 30)])
