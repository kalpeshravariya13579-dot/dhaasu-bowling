"""Zombie Attack - Object 1: rigged desi zombies sharing one skeleton and one set of animations.
Variants: banyan-lungi uncle, office babu (shirt + tie), dulha (sherwani + pagdi).
Character faces -Y in Blender (= +Z in three.js), feet on z=0, 1.75 m tall."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *

reset()
ease = lambda t: 0.0 if t <= 0 else 1.0 if t >= 1 else t * t * (3 - 2 * t)
ZA = f"{ROOT}/zassets"
os.makedirs(ZA, exist_ok=True)

# ------------------------------------------------ skeleton points (A-pose, slight hunch)
J = {
    "pelvis": (0, 0.0, 0.98), "spine": (0, 0.012, 1.17), "chest": (0, 0.0, 1.35), "neck": (0, -0.005, 1.50),
    "head": (0, -0.02, 1.585), "head_top": (0, -0.025, 1.79),
}
for s, n in ((1, "L"), (-1, "R")):
    J[f"hip.{n}"] = (s * 0.095, 0.0, 0.95)
    J[f"knee.{n}"] = (s * 0.105, -0.015, 0.52)
    J[f"ankle.{n}"] = (s * 0.11, 0.012, 0.085)
    J[f"heel.{n}"] = (s * 0.11, 0.045, 0.035)
    J[f"toe.{n}"] = (s * 0.115, -0.14, 0.03)
    J[f"clav.{n}"] = (s * 0.10, 0.005, 1.455)
    J[f"shoulder.{n}"] = (s * 0.205, 0.01, 1.44)
    J[f"elbow.{n}"] = (s * 0.37, 0.03, 1.21)
    J[f"wrist.{n}"] = (s * 0.52, 0.0, 0.99)
    J[f"hand.{n}"] = (s * 0.585, -0.01, 0.885)
    J[f"thumb.{n}"] = (s * 0.535, -0.05, 0.935)
# skin radii (x, y) per joint
RAD = {"pelvis": (0.155, 0.105), "spine": (0.14, 0.10), "chest": (0.175, 0.115), "neck": (0.045, 0.047), "head": (0.078, 0.09),
       "head_top": (0.092, 0.105)}
for n in ("L", "R"):
    RAD.update({f"hip.{n}": (0.088, 0.088), f"knee.{n}": (0.054, 0.056), f"ankle.{n}": (0.038, 0.04), f"heel.{n}": (0.034, 0.03),
                f"toe.{n}": (0.04, 0.028), f"clav.{n}": (0.06, 0.05), f"shoulder.{n}": (0.058, 0.058), f"elbow.{n}": (0.038, 0.04),
                f"wrist.{n}": (0.03, 0.024), f"hand.{n}": (0.046, 0.02), f"thumb.{n}": (0.016, 0.016)})
EDGES = [("pelvis", "spine"), ("spine", "chest"), ("chest", "neck"), ("neck", "head"), ("head", "head_top")]
for n in ("L", "R"):
    EDGES += [("pelvis", f"hip.{n}"), (f"hip.{n}", f"knee.{n}"), (f"knee.{n}", f"ankle.{n}"), (f"ankle.{n}", f"toe.{n}"), (f"ankle.{n}", f"heel.{n}"),
              ("chest", f"clav.{n}"), (f"clav.{n}", f"shoulder.{n}"), (f"shoulder.{n}", f"elbow.{n}"), (f"elbow.{n}", f"wrist.{n}"),
              (f"wrist.{n}", f"hand.{n}"), (f"wrist.{n}", f"thumb.{n}")]
names = list(J)
me = bpy.data.meshes.new("zbody")
me.from_pydata([J[k] for k in names], [(names.index(a), names.index(b)) for a, b in EDGES], [])
body = bpy.data.objects.new("zombie_body", me)
link(body)
sk = body.modifiers.new("skin", "SKIN")
sk.branch_smoothing = 0.6
sk.use_smooth_shade = True
for i, k in enumerate(names):
    sv = me.skin_vertices[0].data[i]
    sv.radius = RAD[k]
    sv.use_root = k == "pelvis"
sd = body.modifiers.new("sub", "SUBSURF")
sd.levels = 2
bpy.context.view_layer.objects.active = body
body.select_set(True)
for m in list(body.modifiers):
    bpy.ops.object.modifier_apply(modifier=m.name)

# sculpt-ish touches: brow ridge, nose, hollow cheeks, narrow jaw, sunken belly, ribs
for v in body.data.vertices:
    x, y, z = v.co
    if 1.56 < z < 1.82:
        if y > 0: v.co.y += 0.014 * (z - 1.56) / 0.26            # rounder skull back
        if z < 1.63: v.co.x *= 0.86                               # narrow jaw
        if y < -0.06:
            if 1.695 < z < 1.72: v.co.y -= 0.012 * max(0, 1 - abs(x) / 0.07)     # brow ridge
            if 1.635 < z < 1.69 and abs(x) < 0.016: v.co.y -= 0.016 * (1 - abs(z - 1.66) / 0.03)  # nose
            if 1.64 < z < 1.68 and 0.035 < abs(x) < 0.07: v.co.y += 0.008  # hollow cheeks
    if 1.05 < z < 1.22 and y < 0: v.co.y += 0.018
    if 1.24 < z < 1.40 and abs(x) < 0.15 and y < 0: v.co.y += 0.004 * math.sin(z * 160)
for p in body.data.polygons:
    p.use_smooth = True
print("body verts", len(body.data.vertices), "tris", stats([body]))

# ------------------------------------------------ armature
arm_d = bpy.data.armatures.new("zrig")
rig = bpy.data.objects.new("zombie_rig", arm_d)
link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_d.edit_bones
def bone(name, h, t, parent=None, roll=0.0):
    b = eb.new(name)
    b.head, b.tail = Vector(h), Vector(t)
    b.roll = roll
    if parent:
        b.parent = eb[parent]
        b.use_connect = False
    return b
bone("hips", J["pelvis"], J["spine"])
bone("spine", J["spine"], J["chest"], "hips")
bone("chest", J["chest"], J["neck"], "spine")
bone("neck", J["neck"], J["head"], "chest")
bone("head", J["head"], J["head_top"], "neck")
for n in ("L", "R"):
    bone(f"thigh.{n}", J[f"hip.{n}"], J[f"knee.{n}"], "hips")
    bone(f"shin.{n}", J[f"knee.{n}"], J[f"ankle.{n}"], f"thigh.{n}")
    bone(f"foot.{n}", J[f"ankle.{n}"], J[f"toe.{n}"], f"shin.{n}")
    bone(f"clav.{n}", J[f"clav.{n}"], J[f"shoulder.{n}"], "chest")
    bone(f"upper_arm.{n}", J[f"shoulder.{n}"], J[f"elbow.{n}"], f"clav.{n}")
    bone(f"forearm.{n}", J[f"elbow.{n}"], J[f"wrist.{n}"], f"upper_arm.{n}")
    bone(f"hand.{n}", J[f"wrist.{n}"], J[f"hand.{n}"], f"forearm.{n}")
# consistent rolls so local X is the "bend forward/back" axis on legs and arms
bpy.ops.armature.select_all(action="SELECT")
bpy.ops.armature.calculate_roll(type="GLOBAL_NEG_Y")
bpy.ops.object.mode_set(mode="OBJECT")

# skin the body with automatic (bone heat) weights
for o in bpy.context.scene.objects: o.select_set(False)
body.select_set(True); rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
print("vertex groups", len(body.vertex_groups))

# ------------------------------------------------ which part of the body a garment covers
def region_of(co, variant):
    x, y, z = co
    ax = abs(x)
    if variant == "uncle":      # sleeveless banyan (lungi is a separate skirt)
        if 0.90 < z < 1.47 and ax < 0.19: return "top"
    elif variant == "babu":     # full-sleeve shirt, left sleeve ripped off at the elbow + trousers
        if 0.90 < z < 1.50 and ax < 0.215: return "top"
        if z > 1.0 and 0.19 <= ax and not (x > 0 and z < 1.17): return "top"
        if 0.10 < z <= 1.0: return "bot"
    elif variant == "dulha":    # sherwani (top + long skirt) + churidar legs
        if 0.92 < z < 1.51 and (ax < 0.215 or z > 1.0): return "top"
        if 0.08 < z <= 0.95: return "bot"
    return None

VARIANTS = ["uncle", "babu", "dulha"]
from mathutils import noise as mnoise

def uv_unwrap(ob):
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.006)
    bpy.ops.object.mode_set(mode="OBJECT")

def apply_first(ob, mod):
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    bpy.ops.object.modifier_apply(modifier=mod.name)

def tatter(bm, seed, rounds=2, p=0.45, holes=0.62):
    """Ragged hems (eat into the boundary) and a few torn holes."""
    import random
    rnd = random.Random(seed)
    for _ in range(rounds):
        edge_faces = {f for e in bm.edges if e.is_boundary for f in e.link_faces}
        kill = [f for f in edge_faces if rnd.random() < p]
        bmesh.ops.delete(bm, geom=kill, context="FACES")
    kill = [f for f in bm.faces if mnoise.noise(f.calc_center_median() * 14 + Vector((seed, 0, 0))) > holes]
    bmesh.ops.delete(bm, geom=kill, context="FACES")

def shell(var, which, offset=0.009, seed=1):
    ob = body.copy(); ob.data = body.data.copy(); link(ob)
    ob.name = f"cloth_{var}_{which}"
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if region_of(f.calc_center_median(), var) != which], context="FACES")
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * offset
    tatter(bm, seed)
    bm.to_mesh(ob.data); bm.free()
    sol = ob.modifiers.new("sol", "SOLIDIFY"); sol.thickness = 0.004; sol.offset = 1.0
    apply_first(ob, sol)
    for p_ in ob.data.polygons: p_.use_smooth = True
    return ob

def skirt(var, z0, z1, r0, r1, seed=1):
    """Wrapped skirt (lungi / sherwani hem) weighted to hips and thighs."""
    verts, faces = [], []
    n, rings = 32, 8
    for j in range(rings + 1):
        t = j / rings
        z = z0 + (z1 - z0) * t
        r = r0 + (r1 - r0) * t ** 1.2
        for i in range(n):
            a = 2 * math.pi * i / n
            wob = 1 + 0.05 * math.sin(a * 7 + seed) * t
            verts.append((r * math.cos(a) * wob, 0.8 * r * math.sin(a) * wob + 0.01, z))
    for j in range(rings):
        for i in range(n):
            a_, b_ = j * n + i, j * n + (i + 1) % n
            faces.append((a_, b_, b_ + n, a_ + n))
    ob = mesh_obj(f"cloth_{var}_skirt", verts, faces, smooth=True)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    tatter(bm, seed + 5, rounds=1, p=0.5, holes=0.7)
    bm.to_mesh(ob.data); bm.free()
    sol = ob.modifiers.new("sol", "SOLIDIFY"); sol.thickness = 0.005
    apply_first(ob, sol)
    for o in bpy.context.scene.objects: o.select_set(False)
    ob.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    return ob

clothes = {v: [] for v in VARIANTS}
clothes["uncle"] += [shell("uncle", "top", seed=3), skirt("uncle", 0.99, 0.50, 0.175, 0.23, seed=2)]
clothes["babu"] += [shell("babu", "top", seed=7), shell("babu", "bot", 0.008, seed=9)]
clothes["dulha"] += [shell("dulha", "top", seed=11), skirt("dulha", 0.98, 0.52, 0.18, 0.25, seed=4), shell("dulha", "bot", 0.006, seed=13)]

# ------------------------------------------------ baked looks: one shared skin + a texture per garment
def noise(nt, tc, scale, detail=6.0, rough=0.6):
    n = node(nt, "ShaderNodeTexNoise", Scale=scale, Detail=detail, Roughness=rough)
    nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
    return n

def mix(nt, fac, a, b, blend="MIX"):
    m = node(nt, "ShaderNodeMix", _data_type="RGBA")
    m.blend_type = blend
    if isinstance(fac, float): m.inputs[0].default_value = fac
    else: nt.links.new(fac, m.inputs[0])
    for idx, v in ((6, a), (7, b)):
        if isinstance(v, tuple): m.inputs[idx].default_value = v
        else: nt.links.new(v, m.inputs[idx])
    return m.outputs[2]

def ramp(nt, src, stops):
    r = node(nt, "ShaderNodeValToRGB")
    e = r.color_ramp.elements
    e[0].position, e[0].color = stops[0]
    e[1].position, e[1].color = stops[-1]
    for pos, col in stops[1:-1]:
        x = e.new(pos); x.color = col
    nt.links.new(src, r.inputs[0])
    return r.outputs[0]

def gray(nt, col):
    sep = node(nt, "ShaderNodeSeparateColor"); nt.links.new(col, sep.inputs[0]); return sep.outputs[0]

def skin_color(nt, tc):
    n1 = noise(nt, tc, 9.0, 8.0, 0.65)
    base = ramp(nt, n1.outputs["Fac"], [(0.3, (0.17, 0.22, 0.14, 1)), (0.55, (0.34, 0.40, 0.27, 1)), (0.75, (0.47, 0.48, 0.35, 1))])
    vor = node(nt, "ShaderNodeTexVoronoi", Scale=38.0); vor.feature = "DISTANCE_TO_EDGE"
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    vm = node(nt, "ShaderNodeMapRange"); nt.links.new(vor.outputs["Distance"], vm.inputs[0])
    vm.inputs[1].default_value, vm.inputs[2].default_value, vm.inputs[3].default_value, vm.inputs[4].default_value = 0.0, 0.025, 0.55, 0.0
    c = mix(nt, vm.outputs[0], base, (0.12, 0.10, 0.17, 1))
    n2 = noise(nt, tc, 4.0, 4.0, 0.5)
    c = mix(nt, gray(nt, ramp(nt, n2.outputs["Fac"], [(0.58, (0, 0, 0, 1)), (0.66, (1, 1, 1, 1))])), c, (0.30, 0.06, 0.05, 1))
    # bruised dark around joints/lower legs: object-z based grime
    n3 = noise(nt, tc, 2.5, 3.0, 0.5)
    return mix(nt, gray(nt, ramp(nt, n3.outputs["Fac"], [(0.55, (0, 0, 0, 1)), (0.8, (0.5, 0.5, 0.5, 1))])), c, (0.10, 0.09, 0.08, 1))

def fabric(var, which):
    def build(nt, tc):
        if var == "uncle":       # ribbed white banyan
            rib = node(nt, "ShaderNodeTexWave", Scale=70.0); rib.bands_direction = "X"
            nt.links.new(tc.outputs["Object"], rib.inputs["Vector"])
            c = mix(nt, rib.outputs["Fac"], (0.70, 0.68, 0.60, 1), (0.82, 0.80, 0.72, 1))
            if which == "skirt":  # blue-green checked lungi
                bx = node(nt, "ShaderNodeTexWave", Scale=8.0); bx.bands_direction = "X"; bx.wave_profile = "SAW"
                bz = node(nt, "ShaderNodeTexWave", Scale=8.0); bz.bands_direction = "Z"; bz.wave_profile = "SAW"
                for bb in (bx, bz): nt.links.new(tc.outputs["Object"], bb.inputs["Vector"])
                gx = gray(nt, ramp(nt, bx.outputs["Fac"], [(0.42, (0, 0, 0, 1)), (0.5, (1, 1, 1, 1))]))
                gz = gray(nt, ramp(nt, bz.outputs["Fac"], [(0.42, (0, 0, 0, 1)), (0.5, (1, 1, 1, 1))]))
                c = mix(nt, gx, (0.04, 0.20, 0.28, 1), (0.08, 0.38, 0.33, 1))
                c = mix(nt, gz, c, (0.60, 0.52, 0.40, 1))
        elif var == "babu":
            if which == "top":    # pale blue office shirt with pin stripes
                st = node(nt, "ShaderNodeTexWave", Scale=46.0); st.bands_direction = "X"
                nt.links.new(tc.outputs["Object"], st.inputs["Vector"])
                c = mix(nt, gray(nt, ramp(nt, st.outputs["Fac"], [(0.86, (0, 0, 0, 1)), (0.9, (1, 1, 1, 1))])), (0.45, 0.57, 0.72, 1), (0.22, 0.30, 0.48, 1))
            else:                 # charcoal trousers
                c = mix(nt, noise(nt, tc, 90.0, 4.0, 0.5).outputs["Fac"], (0.16, 0.16, 0.18, 1), (0.24, 0.24, 0.27, 1))
        else:
            if which == "bot":    # cream churidar
                c = mix(nt, noise(nt, tc, 80.0, 4.0, 0.5).outputs["Fac"], (0.70, 0.66, 0.58, 1), (0.80, 0.76, 0.66, 1))
            else:                 # cream-gold sherwani with zari buti
                em = node(nt, "ShaderNodeTexVoronoi", Scale=48.0)
                nt.links.new(tc.outputs["Object"], em.inputs["Vector"])
                dots = gray(nt, ramp(nt, em.outputs["Distance"], [(0.07, (1, 1, 1, 1)), (0.12, (0, 0, 0, 1))]))
                c = mix(nt, dots, (0.62, 0.48, 0.30, 1), (0.95, 0.70, 0.25, 1))
        # grime, mud at the hems, blood splashes
        n3 = noise(nt, tc, 6.0, 6.0, 0.6)
        dirt = ramp(nt, n3.outputs["Fac"], [(0.35, (0.5, 0.45, 0.38, 1)), (0.7, (1, 1, 1, 1))])
        c = mix(nt, 1.0, c, dirt, blend="MULTIPLY")
        n4 = noise(nt, tc, 3.2, 5.0, 0.55)
        c = mix(nt, gray(nt, ramp(nt, n4.outputs["Fac"], [(0.6, (0, 0, 0, 1)), (0.66, (1, 1, 1, 1))])), c, (0.28, 0.025, 0.025, 1))
        return c
    return build

def height_tree(nt, tc):
    n = noise(nt, tc, 45.0, 10.0, 0.7)
    vor = node(nt, "ShaderNodeTexVoronoi", Scale=38.0); vor.feature = "DISTANCE_TO_EDGE"
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    vm = node(nt, "ShaderNodeMapRange"); nt.links.new(vor.outputs["Distance"], vm.inputs[0])
    vm.inputs[1].default_value, vm.inputs[2].default_value, vm.inputs[3].default_value, vm.inputs[4].default_value = 0.0, 0.03, 1.0, 0.0
    a = node(nt, "ShaderNodeMath", _operation="MULTIPLY"); nt.links.new(n.outputs["Fac"], a.inputs[0]); a.inputs[1].default_value = 0.002
    b = node(nt, "ShaderNodeMath", _operation="MULTIPLY"); nt.links.new(vm.outputs[0], b.inputs[0]); b.inputs[1].default_value = 0.0015
    s_ = node(nt, "ShaderNodeMath", _operation="ADD"); nt.links.new(a.outputs[0], s_.inputs[0]); nt.links.new(b.outputs[0], s_.inputs[1])
    return s_.outputs[0]

def bake_rest(ob, fn, path, size):
    arm_mod = [m for m in ob.modifiers if m.type == "ARMATURE"]
    for m in arm_mod: m.show_render = m.show_viewport = False
    bake_emit(ob, fn, path, (size, size), samples=4, margin=6)
    for m in arm_mod: m.show_render = m.show_viewport = True

uv_unwrap(body)
bake_rest(body, lambda nt, tc: skin_color(nt, tc), f"{TEX}/zombie_skin.png", 1024)
for m in body.modifiers: m.show_render = m.show_viewport = m.type != "ARMATURE"
bake_normal(body, height_tree, f"{TEX}/zombie_nrm.png", 1024, strength=0.6)
for m in body.modifiers: m.show_render = m.show_viewport = True

# face paint: dark mouth with teeth, sunken eye sockets
from PIL import Image, ImageDraw, ImageFilter
def face_uv(target_co):
    m = body.data; uvl = m.uv_layers[0]
    best, buv = 1e9, None
    for poly in m.polygons:
        for li in poly.loop_indices:
            d = (m.vertices[m.loops[li].vertex_index].co - Vector(target_co)).length
            if d < best: best, buv = d, uvl.data[li].uv.copy()
    return buv
im = Image.open(f"{TEX}/zombie_skin.png").convert("RGB"); W, H = im.size
d = ImageDraw.Draw(im, "RGBA")
for k in ((0.034, -0.09, 1.69), (-0.034, -0.09, 1.69)):
    u, v = face_uv(k); cx, cy = u * W, (1 - v) * H
    d.ellipse((cx - 10, cy - 7, cx + 10, cy + 7), fill=(14, 6, 8, 235))
u, v = face_uv((0, -0.09, 1.615)); cx, cy = u * W, (1 - v) * H
d.ellipse((cx - 14, cy - 8, cx + 14, cy + 9), fill=(28, 3, 5, 255))
for k in range(-3, 4):
    d.rectangle((cx + k * 3.8 - 1.5, cy - 7, cx + k * 3.8 + 1.5, cy - 2), fill=(196, 186, 136, 255))
im.filter(ImageFilter.GaussianBlur(0.4)).save(f"{TEX}/zombie_skin.jpg", quality=88)
assign(body, pbr("zombie_skin", base=f"{TEX}/zombie_skin.jpg", normal=f"{TEX}/zombie_nrm.png", rough=0.72, normal_strength=0.8))

for var in VARIANTS:
    for ob in clothes[var]:
        uv_unwrap(ob)
        which = ob.name.split("_")[-1]
        path = f"{TEX}/{ob.name}.png"
        bake_rest(ob, fabric(var, which), path, 512)
        Image.open(path).convert("RGB").save(path.replace(".png", ".jpg"), quality=86)
        assign(ob, pbr(ob.name, base=path.replace(".png", ".jpg"), rough=0.92))
        ob["variant"] = var
bodies = {"uncle": body}

# ------------------------------------------------ accessories parented to bones
def bone_parent(ob, bone_name):
    mw = ob.matrix_world.copy()
    ob.parent = rig
    ob.parent_type = "BONE"
    ob.parent_bone = bone_name
    ob.matrix_world = mw
    return ob
glow = pbr("zombie_eye", color=(1.0, 0.75, 0.1, 1), emissive=(1.0, 0.55, 0.05, 1), emissive_strength=6.0)
acc = {v: [] for v in VARIANTS}
for var in VARIANTS:
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=0.011, location=(s * 0.035, -0.096, 1.69))
        e = bpy.context.active_object; e.name = f"eye_{var}"; assign(e, glow); acc[var].append(bone_parent(e, "head"))
# uncle: grey hair ring
hair_g = pbr("hair_grey", color=(0.45, 0.45, 0.42, 1), rough=0.9)
bpy.ops.mesh.primitive_torus_add(major_radius=0.088, minor_radius=0.022, location=(0, 0.0, 1.70))
t = bpy.context.active_object; t.scale = (1.0, 1.12, 0.8); t.name = "hair_uncle"; assign(t, hair_g); acc["uncle"].append(bone_parent(t, "head"))
# babu: black hair cap + loose tie
hair_b = pbr("hair_black", color=(0.03, 0.025, 0.02, 1), rough=0.7)
bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.1, location=(0, 0.005, 1.715))
h = bpy.context.active_object; h.scale = (0.98, 1.1, 0.75); h.name = "hair_babu"
for v in h.data.vertices:
    if v.co.z < -0.15 and v.co.y < 0.03: v.co.z = -0.15
assign(h, hair_b); acc["babu"].append(bone_parent(h, "head"))
tie_m = pbr("tie", color=(0.45, 0.04, 0.06, 1), rough=0.5)
tv = [(-0.022, -0.112, 1.46), (0.022, -0.112, 1.46), (0.03, -0.118, 1.12), (0.0, -0.122, 1.08), (-0.03, -0.118, 1.12)]
tie = mesh_obj("tie", tv, [(0, 1, 2, 3, 4)], smooth=False)
sol = tie.modifiers.new("s", "SOLIDIFY"); sol.thickness = 0.006
bpy.context.view_layer.objects.active = tie; bpy.ops.object.modifier_apply(modifier="s")
tie.rotation_euler = (0, math.radians(-14), 0)
assign(tie, tie_m); acc["babu"].append(bone_parent(tie, "chest"))
# dulha: layered red pagdi with gold kalgi
pag_r = pbr("pagdi", color=(0.42, 0.015, 0.03, 1), rough=0.6)
gold = pbr("gold", color=(1.0, 0.70, 0.28, 1), metal=1.0, rough=0.25)
layers = []
for k in range(5):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.094 - k * 0.011, minor_radius=0.032, location=(0, 0.005, 1.70 + k * 0.022),
                                     rotation=(math.radians(8 - k * 3), 0, 0))
    l = bpy.context.active_object; l.scale = (1.0, 1.1, 0.85); layers.append(l)
pag = join(layers, "pagdi"); assign(pag, pag_r); acc["dulha"].append(bone_parent(pag, "head"))
bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.012, radius2=0.002, depth=0.12, location=(0.02, -0.07, 1.86), rotation=(math.radians(-15), 0, 0))
k_ = bpy.context.active_object; k_.name = "kalgi"; assign(k_, gold); acc["dulha"].append(bone_parent(k_, "head"))

# hide-by-name convention for the engine: every mesh carries extras.variant
for var in VARIANTS:
    for o in acc[var]:
        o["variant"] = var

# ------------------------------------------------ animations, authored in armature space
# Every pose entry is a list of (axis, degrees) rotations about the ARMATURE's axes, converted to
# each bone's local frame, so "positive swing" means the same thing on the left and right side.
#   limbs pointing down:  ("x", -a) swings forward,   knees ("x", +a) bend,   elbows ("x", -a) bend
#   spine/neck/head (up): ("x", +a) leans forward;   ("y", a) tilts sideways;  ("z", a) twists
sc = bpy.context.scene
sc.render.fps = 30
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="POSE")
PB = rig.pose.bones
from mathutils import Quaternion
for pb in PB:
    pb.rotation_mode = "QUATERNION"
REST = {pb.name: pb.bone.matrix_local.to_quaternion() for pb in PB}
AX = {"x": Vector((1, 0, 0)), "y": Vector((0, 1, 0)), "z": Vector((0, 0, 1))}

def to_local(name, rots):
    q = Quaternion()
    for ax, deg in rots:
        q = Quaternion(AX[ax], math.radians(deg)) @ q
    r = REST[name]
    return r.inverted() @ q @ r

def key(frame, pose):
    for pb in PB:
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    for b, v in pose.items():
        if b == "hips_loc":  # armature-space offset of the whole body
            PB["hips"].location = REST["hips"].inverted() @ Vector(v)
            continue
        PB[b].rotation_quaternion = to_local(b, v)
    for pb in PB:
        pb.keyframe_insert("rotation_quaternion", frame=frame)
    PB["hips"].keyframe_insert("location", frame=frame)

def new_action(name):
    a = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = a
    return a

def side(n): return 1 if n == "L" else -1

def zombie_arms(lift=0.0, sway=0.0, droop=1.0):
    """Classic zombie reach: both arms raised forward, slightly inward, droopy wrists."""
    p = {}
    for n, sw in (("L", sway), ("R", -sway)):
        s = side(n)
        p[f"upper_arm.{n}"] = [("y", s * 30), ("x", -(80 + lift + sw))]
        p[f"forearm.{n}"] = [("x", -(12 + 6 * (n == "R")))]
        p[f"hand.{n}"] = [("x", 28 * droop)]
    return p

actions = []
# WALK: 40 frames, dragging shamble with a limp on the right leg
a = new_action("walk"); actions.append(a)
N = 40
for f in range(0, N + 1, 4):
    ph = 2 * math.pi * f / N
    s, c = math.sin(ph), math.cos(ph)
    pose = {
        "thigh.L": [("x", -24 * s)], "thigh.R": [("x", 18 * s)],
        "shin.L": [("x", 8 + max(0, 38 * c))], "shin.R": [("x", 6 + max(0, -26 * c))],
        "foot.L": [("x", -10 * s)], "foot.R": [("x", 6 * s - 6)],
        "hips": [("z", 8 * s), ("y", 4 * s)], "hips_loc": (0.0, 0.0, -0.035 - 0.03 * abs(c)),
        "spine": [("x", 10), ("z", -5 * s)], "chest": [("x", 9), ("z", -4 * s), ("y", 3 * c)],
        "neck": [("x", 6)], "head": [("y", -16 - 5 * c), ("x", -8 + 6 * abs(s)), ("z", 6 * s)],
    }
    pose.update(zombie_arms(6 * s, 8 * s))
    key(f, pose)
# ATTACK: 27 frames, lean back, then lunge and two-handed swipe down
a = new_action("attack"); actions.append(a)
for f, k in ((0, 0.0), (8, -0.5), (14, 1.0), (20, 0.6), (27, 0.0)):
    pose = {"spine": [("x", 10 + 16 * k)], "chest": [("x", 9 + 12 * k)], "neck": [("x", 6)], "head": [("y", -14), ("x", -6 - 10 * k)],
            "thigh.L": [("x", -14 * max(0, k))], "shin.L": [("x", 10 * max(0, k))], "thigh.R": [("x", 8 * max(0, k))],
            "hips_loc": (0.0, -0.06 * max(0, k), -0.03)}
    arms = zombie_arms(lift=-60 * k if k > 0 else 40 * -k)
    for n in ("L", "R"):
        arms[f"forearm.{n}"] = [("x", -(12 + 50 * max(0, -k)))]
    pose.update(arms)
    key(f, pose)
# HIT: 11 frames, jerk back
a = new_action("hit"); actions.append(a)
for f, k in ((0, 0), (3, 1), (11, 0)):
    pose = {"spine": [("x", 10 - 24 * k)], "chest": [("x", 9 - 16 * k), ("z", 8 * k)], "neck": [("x", 6)],
            "head": [("y", -16 + 10 * k), ("x", -8 - 28 * k)], "hips_loc": (0.0, 0.05 * k, -0.035)}
    pose.update(zombie_arms(lift=-25 * k, sway=12 * k))
    key(f, pose)
# DIE: 40 frames, knees buckle, then topples onto its back
a = new_action("die"); actions.append(a)
for f, k in ((0, 0.0), (8, 0.2), (16, 0.45), (26, 0.8), (32, 1.0), (40, 1.0)):
    buck = min(1.0, k * 2.5)
    fall = ease((k - 0.25) / 0.75)
    pose = {
        "hips": [("x", -88 * fall)], "hips_loc": (0.0, 0.62 * fall, -0.42 * buck * (1 - fall) - 0.80 * fall),
        "thigh.L": [("x", -70 * buck * (1 - fall) - 25 * fall)], "thigh.R": [("x", -50 * buck * (1 - fall) - 8 * fall)],
        "shin.L": [("x", 95 * buck * (1 - fall) + 20 * fall)], "shin.R": [("x", 75 * buck * (1 - fall) + 12 * fall)],
        "foot.L": [("x", -20 * buck)], "foot.R": [("x", -15 * buck)],
        "spine": [("x", 10 * (1 - k))], "chest": [("x", 9 * (1 - k))], "neck": [("x", 6)], "head": [("y", -16 - 30 * fall), ("x", 15 * fall)],
    }
    arms = zombie_arms(lift=-40 * k)
    arms["upper_arm.L"] = [("y", 30 - 75 * fall), ("x", -80 + 70 * k)]
    arms["upper_arm.R"] = [("y", -30 + 85 * fall), ("x", -80 + 60 * k)]
    pose.update(arms)
    key(f, pose)
# IDLE: hunched, swaying, head lolling
a = new_action("idle"); actions.append(a)
for f in range(0, 61, 10):
    s = math.sin(2 * math.pi * f / 60)
    pose = {"spine": [("x", 13 + 3 * s)], "chest": [("x", 9 + 2 * s), ("y", 2 * s)], "neck": [("x", 6)],
            "head": [("y", -20 - 6 * s), ("x", -6)], "hips_loc": (0.0, 0.0, -0.035)}
    pose.update(zombie_arms(4 * s, 5 * s))
    key(f, pose)
rig.animation_data.action = None
tr = rig.animation_data.nla_tracks
for act in actions:
    t_ = tr.new(); t_.name = act.name
    t_.strips.new(act.name, 0, act)
    act.use_fake_user = True
bpy.ops.object.mode_set(mode="OBJECT")

objs = [rig, body] + [o for v in VARIANTS for o in clothes[v] + acc[v]]
print("tris body", stats([body]), {v: stats(clothes[v] + acc[v]) for v in VARIANTS})
save_blend("zombie")
for o in bpy.context.scene.objects: o.select_set(False)
for o in objs: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=f"{ZA}/zombie.glb", export_format="GLB", use_selection=True, export_yup=True,
                          export_animations=True, export_animation_mode="NLA_TRACKS", export_skins=True,
                          export_image_format="JPEG", export_jpeg_quality=86, export_extras=True, export_force_sampling=True,
                          export_frame_step=1)
print("exported", os.path.getsize(f"{ZA}/zombie.glb"))
