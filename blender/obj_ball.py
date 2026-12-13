"""Object 2: 8.5" reactive-resin bowling ball, drilled grip (thumb + 2 fingers),
3D swirl baked to a tint mask so every player can get their own colour."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *
from PIL import Image, ImageDraw, ImageFont, ImageFilter

reset()
R = 8.5 * IN / 2  # 0.10795 m

bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=R, location=(0, 0, 0))
ball = bpy.context.active_object
ball.name = "ball"
bpy.ops.object.shade_smooth()

# ------------------------------------------------ swirl / logo mask bake (R = swirl lightness, G = logo)
def swirl(nt, tc):
    # proper domain warp: p = obj*9 + (noise-0.5)*1.6, then soft marble bands
    sc = node(nt, "ShaderNodeVectorMath", _operation="SCALE"); sc.inputs["Scale"].default_value = 9.0
    nt.links.new(tc.outputs["Object"], sc.inputs[0])
    warp = node(nt, "ShaderNodeTexNoise", Scale=0.9, Detail=2.0, Roughness=0.45)
    nt.links.new(sc.outputs[0], warp.inputs["Vector"])
    off = node(nt, "ShaderNodeVectorMath", _operation="SUBTRACT"); off.inputs[1].default_value = (0.5, 0.5, 0.5)
    nt.links.new(warp.outputs["Color"], off.inputs[0])
    amp = node(nt, "ShaderNodeVectorMath", _operation="SCALE"); amp.inputs["Scale"].default_value = 3.2
    nt.links.new(off.outputs[0], amp.inputs[0])
    p = node(nt, "ShaderNodeVectorMath", _operation="ADD")
    nt.links.new(sc.outputs[0], p.inputs[0]); nt.links.new(amp.outputs[0], p.inputs[1])
    wave = node(nt, "ShaderNodeTexWave", Scale=0.42, Distortion=0.0, **{"Detail": 0.0, "Detail Scale": 1.0})
    wave.wave_type = "BANDS"; wave.bands_direction = "DIAGONAL"; wave.wave_profile = "SIN"
    nt.links.new(p.outputs[0], wave.inputs["Vector"])
    ramp = node(nt, "ShaderNodeValToRGB")
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.10, (0.0, 0, 0, 1)
    e[1].position, e[1].color = 0.90, (0.05, 0.05, 0.05, 1)
    for pos, v in ((0.30, 0.02), (0.42, 0.5), (0.5, 1.0), (0.6, 0.55), (0.74, 0.06)):
        x = e.new(pos); x.color = (v, v, v, 1)
    nt.links.new(wave.outputs["Fac"], ramp.inputs[0])
    # tiny pearl flecks
    vor = node(nt, "ShaderNodeTexVoronoi", Scale=260.0)
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    fl = node(nt, "ShaderNodeMapRange"); nt.links.new(vor.outputs["Distance"], fl.inputs[0])
    fl.inputs[1].default_value, fl.inputs[2].default_value, fl.inputs[3].default_value, fl.inputs[4].default_value = 0.0, 0.10, 0.28, 0.0
    add = node(nt, "ShaderNodeMath", _operation="ADD", _use_clamp=True)
    sep = node(nt, "ShaderNodeSeparateColor"); nt.links.new(ramp.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[0], add.inputs[0]); nt.links.new(fl.outputs[0], add.inputs[1])
    comb = node(nt, "ShaderNodeCombineColor"); nt.links.new(add.outputs[0], comb.inputs[0])
    comb.inputs[1].default_value = 0; comb.inputs[2].default_value = 0
    return comb.outputs[0]

ball.data.materials.append(pbr("ball_tmp0"))
S = 2048
mask_path = f"{TEX}/ball_mask.png"
bake_emit(ball, swirl, mask_path, (S, S // 2), samples=4)

# logo engraving below the thumb hole: equirect UV (u = longitude, v = latitude)
FONT = "/home/claude/b3d/fonts/Oswald.ttf"
m = Image.open(mask_path).convert("RGB")
W, H = m.size
lay = Image.new("L", (W, H), 0)
d = ImageDraw.Draw(lay)
def uv_px(lon, lat):
    u = ((lon + 180) % 360) / 360.0
    v = (lat + 90) / 180.0
    return u * W, (1 - v) * H
fx, fy = uv_px(90, -40)
f = ImageFont.truetype(FONT, 62)
t = "DHAASU"; tw = d.textlength(t, font=f)
d.text((fx - tw / 2, fy - 40), t, font=f, fill=255)
f2 = ImageFont.truetype(FONT, 34)
t2 = "PRO RESIN  14"; tw2 = d.textlength(t2, font=f2)
d.text((fx - tw2 / 2, fy + 30), t2, font=f2, fill=255)
# crown pin badge on the opposite side
cx, cy = uv_px(270, 5)
d.ellipse((cx - 70, cy - 70, cx + 70, cy + 70), outline=255, width=9)
d.polygon([(cx - 40, cy + 22), (cx - 46, cy - 18), (cx - 20, cy + 2), (cx, cy - 32), (cx + 20, cy + 2), (cx + 46, cy - 18), (cx + 40, cy + 22)], fill=255)
lay = lay.filter(ImageFilter.GaussianBlur(0.8))
r, g, b = m.split()
Image.merge("RGB", (r, lay, Image.new("L", (W, H), 0))).save(mask_path)

# grip layout on the sphere surface (thumb below, fingers above, on the +X side, away from UV poles/seam)
def surf_dir(lon, lat):
    lon, lat = math.radians(lon), math.radians(lat)
    return Vector((math.cos(lat) * math.cos(lon), math.cos(lat) * math.sin(lon), math.sin(lat)))

holes = [  # (direction, diameter, depth)
    (surf_dir(90, -16), 1.00 * IN, 2.6 * IN),   # thumb
    (surf_dir(83.2, 13.5), 0.80 * IN, 1.7 * IN),  # middle finger
    (surf_dir(96.8, 13.5), 0.80 * IN, 1.7 * IN),  # ring finger
]
hole_mat = pbr("ball_hole", color=(0.018, 0.016, 0.02, 1), rough=0.55)
insert_mat = pbr("ball_insert", color=(0.06, 0.055, 0.06, 1), rough=0.4)
ball.data.materials.append(hole_mat)
cutters = []
for i, (d, dia, depth) in enumerate(holes):
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=dia / 2, depth=depth + 0.04, location=d * (R - depth / 2 + 0.02))
    c = bpy.context.active_object
    c.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    c.data.materials.append(hole_mat)
    cutters.append(c)
for c in cutters:
    m = ball.modifiers.new("hole", "BOOLEAN")
    m.operation = "DIFFERENCE"
    m.solver = "EXACT"
    m.object = c
    m.material_mode = "TRANSFER"
bpy.context.view_layer.objects.active = ball
for m in list(ball.modifiers):
    bpy.ops.object.modifier_apply(modifier=m.name)
for c in cutters:
    bpy.data.objects.remove(c)

# soften the drilled rims (bevel only the sharp rim edges)
bm = bmesh.new(); bm.from_mesh(ball.data)
rim = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(45)]
bmesh.ops.bevel(bm, geom=rim, offset=0.0016, segments=3, profile=0.5, affect="EDGES", clamp_overlap=True)
bm.to_mesh(ball.data); bm.free()
for p in ball.data.polygons:
    p.use_smooth = True
ball.data.update()

# hole faces carry the cylinder's UVs: park them in one texel so they never sample the swirl
uvl = ball.data.uv_layers.active
for poly in ball.data.polygons:
    if poly.material_index == 1:
        for li in poly.loop_indices:
            uvl.data[li].uv = (0.0005, 0.0005)

# default look for the GLB (purple/gold): base colour derived from the mask
mk = np.asarray(Image.open(mask_path)).astype(np.float32) / 255
dark, light, gold = np.array([0.06, 0.01, 0.16]), np.array([0.95, 0.62, 1.0]), np.array([1.0, 0.82, 0.45])
s = mk[..., :1]
col = dark * (1 - s) + light * s
col = col * (1 - mk[..., 1:2]) + gold * mk[..., 1:2]
Image.fromarray((np.clip(col, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save(f"{TEX}/ball_base.jpg", quality=92)

shell = pbr("ball", base=f"{TEX}/ball_base.jpg", rough=0.08, clearcoat=1.0)
ball.data.materials[0] = shell
print("tris ball", stats([ball]))
export_glb([ball], f"{ASSETS}/ball.glb", img="JPEG", q=90)

# ------------------------------------------------ preview
ball.location.z = R
ball.rotation_euler = (0, 0, math.radians(160))
b2 = ball.copy(); b2.data = ball.data.copy(); link(b2)
b2.location = (-0.32, 0.25, R)
b2.rotation_euler = (math.radians(40), math.radians(20), math.radians(120))
alt = pbr("ball2", base=f"{TEX}/ball_base.jpg", rough=0.08, color=(0.25, 0.9, 1.0, 1), clearcoat=1.0)
b2.data.materials[0] = alt
studio(target=(-0.1, 0.08, 0.1), dist=0.95, elev=16, azim=-20, lens=55, size=(800, 800), samples=40)
render(f"{PREV}/02_ball.png")
