"""Zombie Attack - Object 2: first-person pistol. Barrel along +Y in Blender (= -Z in three.js,
the direction the camera looks); origin at the grip so recoil pivots naturally. Empty 'muzzle' marks the flash."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *

reset()
ZA = f"{ROOT}/zassets"

def rbox(name, x0, x1, y0, y1, z0, z1, bev=0.002, seg=2):
    ob = box(name, x0, x1, y0, y1, z0, z1)
    m = ob.modifiers.new("b", "BEVEL"); m.width = bev; m.segments = seg; m.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier="b")
    return ob

steel = pbr("gun_steel", color=(0.10, 0.10, 0.11, 1), metal=1.0, rough=0.32)
poly = pbr("gun_polymer", color=(0.035, 0.035, 0.04, 1), rough=0.55)
brass = pbr("gun_brass", color=(0.85, 0.62, 0.28, 1), metal=1.0, rough=0.25)
glowm = pbr("gun_sight", color=(0.2, 1, 0.4, 1), emissive=(0.2, 1.0, 0.35, 1), emissive_strength=4.0)

# grip texture: wood with stippling (procedural, baked)
parts = []
slide = rbox("slide", -0.0135, 0.0135, -0.02, 0.175, 0.045, 0.078, 0.003, 3)
assign(slide, steel); parts.append(slide)
# rear serrations
for k in range(7):
    s = rbox("ser", -0.0142, 0.0142, 0.0 + k * 0.0045, 0.0022 + k * 0.0045, 0.05, 0.074, 0.0004, 1)
    assign(s, poly); parts.append(s)
frame = rbox("frame", -0.0125, 0.0125, -0.005, 0.165, 0.028, 0.048, 0.002, 2)
assign(frame, poly); parts.append(frame)
# barrel crown + muzzle ring
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.0085, depth=0.012, location=(0, 0.179, 0.064), rotation=(math.pi / 2, 0, 0))
br = bpy.context.active_object; assign(br, brass); parts.append(br)
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.0048, depth=0.014, location=(0, 0.181, 0.064), rotation=(math.pi / 2, 0, 0))
bore = bpy.context.active_object; assign(bore, pbr("bore", color=(0.0, 0.0, 0.0, 1), rough=1.0)); parts.append(bore)
# grip: angled block with rounded back
grip = rbox("grip", -0.0145, 0.0145, -0.012, 0.03, -0.075, 0.032, 0.006, 3)
grip.rotation_euler = (math.radians(-16), 0, 0)
bpy.context.view_layer.objects.active = grip; bpy.ops.object.transform_apply(rotation=True)
wood = pbr("gun_wood", color=(0.16, 0.06, 0.025, 1), rough=0.55)
assign(grip, wood); parts.append(grip)
# brass medallion on the grip
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.007, depth=0.002, location=(0.0152, 0.006, -0.02), rotation=(0, math.pi / 2, 0))
md = bpy.context.active_object; assign(md, brass); parts.append(md)
bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.007, depth=0.002, location=(-0.0152, 0.006, -0.02), rotation=(0, math.pi / 2, 0))
md2 = bpy.context.active_object; assign(md2, brass); parts.append(md2)
# trigger guard (half torus) + trigger
bpy.ops.mesh.primitive_torus_add(major_radius=0.019, minor_radius=0.0032, major_segments=24, minor_segments=8, location=(0, 0.052, 0.026), rotation=(0, math.pi / 2, 0))
tg = bpy.context.active_object
bm = bmesh.new(); bm.from_mesh(tg.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > 0.002], context="VERTS")  # keep the lower half (local)
bm.to_mesh(tg.data); bm.free()
assign(tg, poly); parts.append(tg)
trig = rbox("trigger", -0.003, 0.003, 0.046, 0.052, 0.012, 0.03, 0.001, 1)
assign(trig, steel); parts.append(trig)
# sights with glowing dots
fs = rbox("front_sight", -0.0022, 0.0022, 0.162, 0.170, 0.078, 0.085, 0.0008, 1); assign(fs, steel); parts.append(fs)
rs = rbox("rear_sight", -0.009, 0.009, 0.0, 0.008, 0.078, 0.086, 0.0008, 1); assign(rs, steel); parts.append(rs)
for x in (-0.0055, 0.0, 0.0055):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=5, radius=0.0014, location=(x, 0.166 if x == 0 else 0.0, 0.084 if x == 0 else 0.084))
    d = bpy.context.active_object; assign(d, glowm); parts.append(d)
# gold inlay line along the slide
inl = rbox("inlay", 0.0136, 0.0142, 0.02, 0.15, 0.06, 0.063, 0.0002, 1); assign(inl, brass); parts.append(inl)
inl2 = rbox("inlay2", -0.0142, -0.0136, 0.02, 0.15, 0.06, 0.063, 0.0002, 1); assign(inl2, brass); parts.append(inl2)

gun = join(parts, "pistol")
for p in gun.data.polygons: p.use_smooth = False
mz = bpy.data.objects.new("muzzle", None); link(mz); mz.location = (0, 0.19, 0.064)
mz.parent = gun
print("gun tris", stats([gun]))
export_glb([gun, mz], f"{ZA}/pistol.glb")

if not os.environ.get("NOPREV"):
    studio(target=(0, 0.08, 0.02), dist=0.42, elev=14, azim=-62, lens=50, size=(800, 520), samples=32, floor=True)
    render(f"{PREV}/z_gun.png")
