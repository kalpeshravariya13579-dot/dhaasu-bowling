"""Object 6: the masking unit - a Diwali 'palace' facade over the pin decks: cusped Mughal arches
with gold mouldings, pilasters, the 3D 'JALDI BALL PHEK!' marquee sign, lane plaques,
marigold torans and fairy lights along every arch."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *
from PIL import Image, ImageDraw, ImageFilter

reset()
EDGE, LP, WX = L["EDGE"], L["LP"], L["WALL_X"]
YF = L["MASK_Y"]            # front face of the facade
Z0, Z1 = L["CAP_H"], L["MASK_Z1"]
ZS, ZA = L["MASK_Z0"], 1.04  # arch spring line / apex
WO = 2 * EDGE + 0.08         # opening width
LOBSTER = "/home/claude/b3d/fonts/Lobster.ttf"
OSWALD = "/home/claude/b3d/fonts/Oswald.ttf"

# ------------------------------------------------ facade texture: maroon damask with a faint gold lattice
T = 512
im = Image.new("RGB", (T, T), (84, 13, 30))
d = ImageDraw.Draw(im, "RGBA")
for k in range(0, T, 8):
    d.line([(0, k), (T, k)], fill=(0, 0, 0, 10))
for cx in range(0, T + 1, 128):
    for cy in range(0, T + 1, 128):
        for (ox, oy) in ((0, 0), (64, 64)):
            x, y = cx + ox, cy + oy
            d.polygon([(x, y - 40), (x + 26, y), (x, y + 40), (x - 26, y)], outline=(214, 150, 60, 70), width=3)
            d.ellipse((x - 7, y - 7, x + 7, y + 7), fill=(230, 170, 70, 80))
            for a in range(8):
                ang = a * math.pi / 4
                d.ellipse((x + math.cos(ang) * 18 - 3, y + math.sin(ang) * 18 - 3, x + math.cos(ang) * 18 + 3, y + math.sin(ang) * 18 + 3), fill=(200, 140, 60, 55))
im = im.filter(ImageFilter.GaussianBlur(0.7))
im.save(f"{TEX}/facade.jpg", quality=88)

facade_mat = pbr("facade", base=f"{TEX}/facade.jpg", rough=0.6)
gold = pbr("gold", color=(1.0, 0.70, 0.28, 1), metal=1.0, rough=0.22)
gold_dark = pbr("gold_old", color=(0.72, 0.45, 0.16, 1), metal=1.0, rough=0.35)

# ------------------------------------------------ cusped arch outline
def arch_points(cx, n_cusps=7, steps=14):
    """Left jamb top -> pointed multifoil arch -> right jamb top (x,z)."""
    half = WO / 2
    # pointed arch from two circles: centres offset so arcs meet at the apex
    rise = ZA - ZS
    rc = (half * half + rise * rise) / (2 * half)
    pts = []
    N = n_cusps * steps
    for k in range(N + 1):
        t = k / N
        if t <= 0.5:  # left arc: centre at (cx - half + rc, ZS)
            a0 = math.pi
            a1 = math.atan2(rise, half - rc)
            a = a0 + (a1 - a0) * (t / 0.5)
            x, z = cx - half + rc + rc * math.cos(a), ZS + rc * math.sin(a)
            nx, nz = -math.cos(a), -math.sin(a)
        else:
            a0 = math.atan2(rise, -(half - rc))
            a1 = 0.0
            a = a0 + (a1 - a0) * ((t - 0.5) / 0.5)
            x, z = cx + half - rc + rc * math.cos(a), ZS + rc * math.sin(a)
            nx, nz = -math.cos(a), -math.sin(a)
        # scallops: lobes bulge outward (into the solid), cusps point into the opening
        lobe = abs(math.sin(math.pi * n_cusps * t))
        depth = 0.045 * (lobe ** 0.6)
        pts.append((x - nx * depth, z - nz * depth))
    return pts


def facade_outline():
    P = [(-WX, Z0)]
    for cx in L["LANES"]:
        P.append((cx - WO / 2, Z0))
        P.append((cx - WO / 2, ZS))
        P += arch_points(cx)[1:-1]
        P.append((cx + WO / 2, ZS))
        P.append((cx + WO / 2, Z0))
    P += [(WX, Z0), (WX, Z1), (-WX, Z1)]
    return P


def extrude_poly(name, pts2d, y_front, depth, bevel=0.004):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "2D"
    cu.fill_mode = "BOTH"
    cu.extrude = depth / 2
    cu.bevel_depth = bevel
    cu.bevel_resolution = 1
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts2d) - 1)
    for p, (x, z) in zip(sp.points, pts2d):
        p.co = (x, z, 0, 1)
    sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, cu)
    link(ob)
    ob.rotation_euler = (math.pi / 2, 0, 0)  # curve XY -> world XZ
    ob.location = (0, y_front + depth / 2, 0)
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True)
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob


def planar_uv(ob, s=1.0, axes=("x", "z")):
    me = ob.data
    uvl = me.uv_layers.new(name="UVMap") if not me.uv_layers else me.uv_layers[0]
    for poly in me.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if abs(n.y) > 0.5:
                uvl.data[li].uv = (co.x / s, co.z / s)
            elif abs(n.x) > 0.5:
                uvl.data[li].uv = (co.y / s, co.z / s)
            else:
                uvl.data[li].uv = (co.x / s, co.y / s)


facade = extrude_poly("facade", facade_outline(), YF, 0.06)
planar_uv(facade, 1.1)
assign(facade, facade_mat)

# gold moulding following each arch (round tube a little in front of the face)
def tube(name, pts3d, r, mat, cyclic=False):
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 2
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts3d) - 1)
    for p, c in zip(sp.points, pts3d):
        p.co = (*c, 1)
    sp.use_cyclic_u = cyclic
    cu.use_fill_caps = True
    ob = bpy.data.objects.new(name, cu)
    link(ob)
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target="MESH")
    assign(ob, mat)
    return ob

mould, mould2 = [], []
for cx in L["LANES"]:
    ap = arch_points(cx)
    path = [(cx - WO / 2, YF - 0.008, Z0 + 0.02), (cx - WO / 2, YF - 0.008, ZS)] + [(x, YF - 0.008, z) for x, z in ap[1:-1]] + \
           [(cx + WO / 2, YF - 0.008, ZS), (cx + WO / 2, YF - 0.008, Z0 + 0.02)]
    mould.append(tube("m", path, 0.011, gold))
    # second, offset moulding following the outer pointed arch (no cusps)
    outer = []
    for k in range(41):
        t = k / 40
        half = WO / 2 + 0.11
        rise = ZA - ZS + 0.14
        rc = (half * half + rise * rise) / (2 * half)
        if t <= 0.5:
            a = math.pi + (math.atan2(rise, half - rc) - math.pi) * (t / 0.5)
            x, z = cx - half + rc + rc * math.cos(a), ZS + rc * math.sin(a)
        else:
            a0 = math.atan2(rise, -(half - rc))
            a = a0 + (0 - a0) * ((t - 0.5) / 0.5)
            x, z = cx + half - rc + rc * math.cos(a), ZS + rc * math.sin(a)
        outer.append((x, YF - 0.006, z))
    outer = [(cx - WO / 2 - 0.11, YF - 0.006, Z0 + 0.02)] + outer + [(cx + WO / 2 + 0.11, YF - 0.006, Z0 + 0.02)]
    mould2.append(tube("m2", outer, 0.006, gold_dark))
# long cornice mouldings top and under the sign zone
cornice = [tube("c1", [(-WX, YF - 0.02, Z1 - 0.03), (WX, YF - 0.02, Z1 - 0.03)], 0.02, gold),
           tube("c2", [(-WX, YF - 0.012, 1.30), (WX, YF - 0.012, 1.30)], 0.008, gold_dark)]
moulding = join(mould + cornice, "facade_gold")
moulding2 = join(mould2, "facade_gold_old")

# ------------------------------------------------ pilasters between and beside the arches
pil_mat = pbr("pilaster", color=(0.16, 0.02, 0.05, 1), rough=0.45)
pils, caps = [], []
xs = [-LP - WO / 2 - 0.2, -LP / 2, LP / 2, LP + WO / 2 + 0.2]
for x in xs:
    pils.append(box("pil", x - 0.07, x + 0.07, YF - 0.075, YF, Z0, 1.28))
    # lathe capital + base (lotus bell)
    for zb, flip in ((1.20, 1), (Z0, -1)):
        prof = [(0.0, 0), (0.10, 0), (0.105, 0.012), (0.085, 0.03), (0.075, 0.05), (0.09, 0.07), (0.0, 0.07)]
        prof = [(r, zb + (z if flip > 0 else 0.07 - z)) for r, z in prof]
        if flip < 0:
            prof = prof[::-1]
        c = lathe("cap", sorted(prof, key=lambda p: p[1]), 20)
        c.scale = (1, 0.45, 1)
        c.location = (x, YF - 0.04, 0)
        for o in bpy.context.scene.objects: o.select_set(False)
        c.select_set(True); bpy.context.view_layer.objects.active = c
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        caps.append(c)
pil_obj = assign(join(pils, "pilasters"), pil_mat)
cap_obj = assign(join(caps, "pilaster_caps"), gold)

# ------------------------------------------------ the sign: shaped red board + 3D gold Lobster letters
SW, SZ0, SZ1 = 3.6, 1.40, 2.30
def sign_outline():
    pts = []
    L0, R0 = -SW / 2, SW / 2
    # flat bottom, sides, ogee crest rising to a point in the middle
    pts += [(L0 + 0.08, SZ0), (R0 - 0.08, SZ0), (R0, SZ0 + 0.08), (R0, SZ1 - 0.22)]
    for k in range(1, 21):
        t = k / 20
        x = R0 - t * SW / 2
        z = SZ1 - 0.22 + 0.22 * (0.5 - 0.5 * math.cos(math.pi * t)) + 0.05 * math.sin(math.pi * t) ** 8
        pts.append((x, z))
    for k in range(1, 20):
        t = k / 20
        x = -t * SW / 2
        z = SZ1 - 0.22 * (0.5 - 0.5 * math.cos(math.pi * t)) + 0.05 * math.sin(math.pi * (1 - t)) ** 8 * 0
        pts.append((x, SZ1 - 0.22 + 0.22 * (0.5 + 0.5 * math.cos(math.pi * t))))
    pts += [(L0, SZ1 - 0.22), (L0, SZ0 + 0.08)]
    return pts
board = extrude_poly("sign_board", sign_outline(), YF - 0.12, 0.05, bevel=0.01)
planar_uv(board, 0.8)
board_mat = pbr("sign_board", color=(0.30, 0.012, 0.035, 1), rough=0.42, clearcoat=0.25)
assign(board, board_mat)
edge_pts = [(x, YF - 0.125, z) for x, z in sign_outline()]
sign_edge = tube("sign_edge", edge_pts, 0.014, gold, cyclic=True)

def text3d(name, body, font, size, x, z, y, depth, bevel, align="CENTER", res=4, bres=1):
    cu = bpy.data.curves.new(name, "FONT")
    cu.body = body
    cu.font = bpy.data.fonts.load(font, check_existing=True)
    cu.size = size
    cu.extrude = depth
    cu.bevel_depth = bevel
    cu.bevel_resolution = bres
    cu.align_x = align
    cu.align_y = "CENTER"
    cu.resolution_u = res
    ob = bpy.data.objects.new(name, cu)
    link(ob)
    ob.rotation_euler = (math.pi / 2, 0, 0)
    ob.location = (x, y, z)
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob

letters = text3d("sign_text", "Jaldi Ball Phek!", LOBSTER, 0.46, 0.0, 1.80, YF - 0.17, 0.035, 0.006)
assign(letters, gold)
sub = text3d("sign_sub", "DHAASU BOWLING  •  DIWALI NIGHT", OSWALD, 0.085, 0.0, 1.53, YF - 0.155, 0.004, 0.0, res=2)
assign(sub, pbr("cream", color=(1.0, 0.88, 0.66, 1), rough=0.4, emissive=(1.0, 0.75, 0.45, 1), emissive_strength=0.6))

# marquee bulbs around the sign board
bulb_mat = pbr("bulb_warm", color=(1, 0.9, 0.7, 1), emissive=(1.0, 0.78, 0.45, 1), emissive_strength=8.0, rough=0.2)
outline = sign_outline()
per = [0.0]
for a, b in zip(outline, outline[1:] + outline[:1]):
    per.append(per[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
bulbs = []
nb = 64
for k in range(nb):
    s = per[-1] * k / nb
    i = max(j for j in range(len(per) - 1) if per[j] <= s)
    a, b = outline[i], (outline + outline[:1])[i + 1]
    t = (s - per[i]) / max(1e-9, per[i + 1] - per[i])
    x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
    # pull bulbs slightly inside the edge
    x *= 0.965; z = SZ0 + (z - SZ0) * 0.95 + 0.02
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.022, location=(x, YF - 0.148, z))
    bulbs.append(bpy.context.active_object)
bulb_obj = assign(join(bulbs, "sign_bulbs"), bulb_mat)

# lane plaques above each arch apex
plaque_mat = pbr("plaque", color=(0.05, 0.01, 0.02, 1), rough=0.35)
plaques, ptxt = [], []
for i, cx in enumerate(L["LANES"]):
    zc = 1.18 if i != 1 else 1.18
    plaques.append(box("pq", cx - 0.30, cx + 0.30, YF - 0.035, YF - 0.005, zc - 0.075, zc + 0.075))
    ptxt.append(text3d("pt", f"LANE  0{i + 1}", OSWALD, 0.095, cx, zc, YF - 0.037, 0.004, 0.0, res=2))
plaque_obj = assign(join(plaques, "plaques"), plaque_mat)
pt_obj = assign(join(ptxt, "plaque_text"), pbr("plaque_text", color=(1.0, 0.75, 0.25, 1), metal=1.0, rough=0.25,
                                                 emissive=(1.0, 0.7, 0.3, 1), emissive_strength=0.5))
plaque_edges = assign(join([tube("pe", [(cx - 0.31, YF - 0.036, 1.18 - 0.085), (cx + 0.31, YF - 0.036, 1.18 - 0.085), (cx + 0.31, YF - 0.036, 1.18 + 0.085),
                                        (cx - 0.31, YF - 0.036, 1.18 + 0.085)], 0.006, gold, cyclic=True) for cx in L["LANES"]], "plaque_gold"), gold)

# side panels above lanes 1 and 3: gold rosettes (diya flame inside)
ros = []
for cx in (-LP, LP):
    for r0, r1, n in ((0.28, 0.33, 24),):
        prof = [(0.0, 0.0)]
        for k in range(1, 9):
            prof.append((0.33 * k / 8, 0.012 + 0.01 * math.sin(k * 1.3)))
        prof.append((0.33, 0.0))
    g = lathe("ros", [(0.0, 0.03), (0.05, 0.03), (0.08, 0.018), (0.16, 0.024), (0.22, 0.01), (0.27, 0.016), (0.31, 0.004), (0.32, 0.0)], 48)
    g.rotation_euler = (math.pi / 2, 0, 0)
    g.location = (cx, YF - 0.01, 1.82)
    for o in bpy.context.scene.objects: o.select_set(False)
    g.select_set(True); bpy.context.view_layer.objects.active = g
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ros.append(g)
ros_obj = assign(join(ros, "rosettes"), gold)
flame_mat = pbr("flame", color=(1, 0.6, 0.2, 1), emissive=(1.0, 0.55, 0.15, 1), emissive_strength=10.0)
flames = []
for cx in (-LP, LP):
    f = lathe("fl", [(0.0, 0.0), (0.035, 0.03), (0.04, 0.06), (0.025, 0.1), (0.0, 0.16)], 16)
    f.scale = (1, 0.4, 1)
    f.location = (cx, YF - 0.05, 1.74)
    for o in bpy.context.scene.objects: o.select_set(False)
    f.select_set(True); bpy.context.view_layer.objects.active = f
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    flames.append(f)
    diya = lathe("dy", [(0.0, 0.0), (0.05, 0.0), (0.09, 0.03), (0.1, 0.045), (0.0, 0.045)], 24)
    diya.scale = (1, 0.45, 1)
    diya.location = (cx, YF - 0.05, 1.70)
    for o in bpy.context.scene.objects: o.select_set(False)
    diya.select_set(True); bpy.context.view_layer.objects.active = diya
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    flames.append(diya)
flame_obj = join(flames, "diya_emblems")
flame_obj.data.materials.clear(); flame_obj.data.materials.append(flame_mat)

# ------------------------------------------------ marigold torans + fairy lights on every arch
orange = pbr("marigold_orange", color=(1.0, 0.32, 0.02, 1), rough=0.75)
yellow = pbr("marigold_yellow", color=(1.0, 0.62, 0.03, 1), rough=0.75)
leaf = pbr("mango_leaf", color=(0.05, 0.25, 0.04, 1), rough=0.5)
fo, fy_, lv = [], [], []
def marigold(loc, r=0.028):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=loc)
    o = bpy.context.active_object
    # ruffle the petals
    for v in o.data.vertices:
        n = v.co.normalized()
        v.co = v.co * (1 + 0.18 * math.sin(n.x * 23 + n.y * 17) * math.sin(n.z * 19))
    return o
for cx in L["LANES"]:
    for swag in range(2):
        xa = cx - WO / 2 + 0.03 + swag * (WO / 2 - 0.03)
        xb = xa + WO / 2 - 0.03
        n = 22
        for k in range(n + 1):
            t = k / n
            x = xa + (xb - xa) * t
            z = ZS + 0.11 - 0.11 * math.sin(math.pi * t) - (0.02 if swag else 0.0) * 0
            if 0 < k < n or swag == 0:
                (fo if (k + swag) % 3 else fy_).append(marigold((x, YF - 0.09, z)))
        # hanging strands with a mango leaf at the end
    for k in range(9):
        x = cx - WO / 2 + 0.06 + k * (WO - 0.12) / 8
        for j in range(4):
            (fy_ if j % 2 else fo).append(marigold((x, YF - 0.095, ZS + 0.06 - 0.05 - j * 0.045), 0.022))
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.022, depth=0.07, location=(x, YF - 0.095, ZS - 0.19))
        c = bpy.context.active_object
        c.rotation_euler = (math.pi, 0, 0)
        c.scale = (0.4, 1.0, 1.0)
        lv.append(c)
tor_o = assign(join(fo, "toran_orange"), orange)
tor_y = assign(join(fy_, "toran_yellow"), yellow)
tor_l = assign(join(lv, "toran_leaves"), leaf)

lights = {"fairy_gold": (1.0, 0.72, 0.3), "fairy_pink": (1.0, 0.2, 0.55), "fairy_teal": (0.2, 1.0, 0.85)}
fairy = {k: [] for k in lights}
for cx in L["LANES"]:
    ap = arch_points(cx)
    path = [(cx - WO / 2, Z0 + 0.03 + k * (ZS - Z0 - 0.03) / 8) for k in range(9)] + ap[1:-1] + \
           [(cx + WO / 2, ZS - k * (ZS - Z0 - 0.03) / 8) for k in range(9)]
    seglen = [0.0]
    for a, b in zip(path, path[1:]):
        seglen.append(seglen[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    nlight = 60
    for k in range(nlight):
        s = seglen[-1] * (k + 0.5) / nlight
        i = max(j for j in range(len(seglen) - 1) if seglen[j] <= s)
        t = (s - seglen[i]) / max(1e-9, seglen[i + 1] - seglen[i])
        x = path[i][0] + (path[i + 1][0] - path[i][0]) * t
        z = path[i][1] + (path[i + 1][1] - path[i][1]) * t
        key = list(lights)[k % 3]
        bpy.ops.mesh.primitive_uv_sphere_add(segments=6, ring_count=4, radius=0.011, location=(x, YF - 0.03, z))
        fairy[key].append(bpy.context.active_object)
fairy_objs = []
for k, col in lights.items():
    o = join(fairy[k], k)
    assign(o, pbr(k, color=(*col, 1), emissive=(*col, 1), emissive_strength=7.0))
    fairy_objs.append(o)

# pin-deck light bar hidden behind each arch (what lights the pins)
bar_mat = pbr("deck_light", color=(1, 1, 1, 1), emissive=(1.0, 0.93, 0.82, 1), emissive_strength=12.0)
bars = [box("lb", cx - EDGE, cx + EDGE, YF + 0.10, YF + 0.16, ZS - 0.02, ZS - 0.005) for cx in L["LANES"]]
bar_obj = assign(join(bars, "deck_lightbars"), bar_mat)

objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
print("masking objs", len(objs), "tris", stats(objs))
save_blend("masking")
export_glb(objs, f"{ASSETS}/masking.glb", img="JPEG", q=88)

alley_preview(f"{PREV}/06_masking.png", [f"{ASSETS}/lane.glb", f"{ASSETS}/gutters.glb", f"{ASSETS}/pit.glb", f"{ASSETS}/masking.glb"],
              cams=[((0.0, -2.6, 1.05), (0, 18.9, 0.6), 42), ((0.4, 12.0, 1.0), (0.0, 17.4, 1.35), 28)], samples=48)
