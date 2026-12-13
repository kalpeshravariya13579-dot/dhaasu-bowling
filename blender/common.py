"""Shared helpers for the Dhaasu Bowling Blender object scripts.

Axes (Blender, Z-up): x = across the lane, +y = down the lane towards the pins
(foul line at y=0), z = up.  The glTF exporter turns this into three.js Y-up with
the lane running along -z, which is what the game engine expects.
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Vector, Matrix

ROOT = "/home/claude/b3d"
ASSETS = f"{ROOT}/assets"
TEX = f"{ROOT}/tex"
PREV = f"{ROOT}/previews"
for d in (ASSETS, TEX, PREV):
    os.makedirs(d, exist_ok=True)

IN = 0.0254  # metres per inch


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = "METRIC"
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    return sc


def link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def mesh_obj(name, verts, faces, uvs=None, smooth=True, coll=None):
    """verts: list of xyz; faces: list of index tuples; uvs: per-face-corner list
    (same nesting as faces) or None."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    me.update()
    if uvs is not None:
        uvl = me.uv_layers.new(name="UVMap")
        k = 0
        for poly, fuv in zip(me.polygons, uvs):
            for li, uv in zip(poly.loop_indices, fuv):
                uvl.data[li].uv = uv
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    link(ob, coll)
    return ob


def lathe(name, prof, seg, v_by_length=True, cap_bottom=True, cap_top=False, coll=None, u_scale=1.0):
    """prof: list of (radius, z) from bottom to top. Builds a revolved mesh with
    UVs: u around (0..1), v along the profile (arc length normalised)."""
    prof = [(float(r), float(z)) for r, z in prof]
    L = [0.0]
    for a, b in zip(prof, prof[1:]):
        L.append(L[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    tot = L[-1]
    vs = [(l / tot if v_by_length else (z - prof[0][1]) / (prof[-1][1] - prof[0][1])) for l, (r, z) in zip(L, prof)]
    verts, faces, uvs = [], [], []
    n = len(prof)
    for j, (r, z) in enumerate(prof):
        for i in range(seg + 1):  # duplicate seam column for clean UVs
            a = 2 * math.pi * i / seg
            verts.append((r * math.cos(a), r * math.sin(a), z))
    W = seg + 1
    for j in range(n - 1):
        for i in range(seg):
            a, b, c, d = j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i
            if prof[j][0] < 1e-6:  # bottom apex
                faces.append((a, c, d))
                uvs.append([(i / seg * u_scale, vs[j]), ((i + 1) / seg * u_scale, vs[j + 1]), (i / seg * u_scale, vs[j + 1])])
            elif prof[j + 1][0] < 1e-6:  # top apex
                faces.append((a, b, d))
                uvs.append([(i / seg * u_scale, vs[j]), ((i + 1) / seg * u_scale, vs[j]), ((i + 0.5) / seg * u_scale, vs[j + 1])])
            else:
                faces.append((a, b, c, d))
                uvs.append([(i / seg * u_scale, vs[j]), ((i + 1) / seg * u_scale, vs[j]), ((i + 1) / seg * u_scale, vs[j + 1]), (i / seg * u_scale, vs[j + 1])])
    ob = mesh_obj(name, verts, faces, uvs, coll=coll)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=1e-7)  # welds apex/seam positions only if identical
    bpy.ops.object.mode_set(mode="OBJECT")
    ob.select_set(False)
    return ob


def smooth_spline(points, n_out):
    """Catmull-Rom through (x,y) points, resampled to n_out points by arc length."""
    P = np.array(points, float)
    P = np.vstack([P[0] * 2 - P[1], P, P[-1] * 2 - P[-2]])
    dense = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, 40, endpoint=False):
            t2, t3 = t * t, t * t * t
            dense.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    dense.append(P[-2])
    D = np.array(dense)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(D, axis=0), axis=1))])
    tt = np.linspace(0, s[-1], n_out)
    return np.stack([np.interp(tt, s, D[:, 0]), np.interp(tt, s, D[:, 1])], 1)


# ---------------------------------------------------------------- materials
def pbr(name, base=None, rough=0.5, metal=0.0, color=(1, 1, 1, 1), normal=None, rough_img=None,
        emissive=None, emissive_strength=1.0, alpha=None, normal_strength=1.0, clearcoat=0.0):
    """Principled material wired the way the glTF exporter understands."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bs = nt.nodes["Principled BSDF"]
    bs.inputs["Base Color"].default_value = color
    bs.inputs["Roughness"].default_value = rough
    bs.inputs["Metallic"].default_value = metal
    if clearcoat:
        bs.inputs["Coat Weight"].default_value = clearcoat
        bs.inputs["Coat Roughness"].default_value = 0.03
    def img_node(path, noncolor):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(path, check_existing=True)
        if noncolor:
            n.image.colorspace_settings.name = "Non-Color"
        return n
    if base:
        n = img_node(base, False)
        nt.links.new(n.outputs["Color"], bs.inputs["Base Color"])
        if alpha:
            nt.links.new(n.outputs["Alpha"], bs.inputs["Alpha"])
            m.blend_method = "CLIP" if alpha == "clip" else "BLEND"
    if rough_img:
        n = img_node(rough_img, True)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(n.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bs.inputs["Roughness"])  # glTF: roughness lives in G
        if metal:
            nt.links.new(sep.outputs["Blue"], bs.inputs["Metallic"])
    if normal:
        n = img_node(normal, True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bs.inputs["Normal"])
    if emissive is not None:
        if isinstance(emissive, str):
            n = img_node(emissive, False)
            nt.links.new(n.outputs["Color"], bs.inputs["Emission Color"])
        else:
            bs.inputs["Emission Color"].default_value = emissive
        bs.inputs["Emission Strength"].default_value = emissive_strength
    return m


def assign(ob, mat):
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    return ob


# ---------------------------------------------------------------- baking
def bake_emit(ob, build, path, size=(1024, 1024), samples=4, margin=8):
    """Bake a procedural colour into an image.  `build(nt, coord_socket)` must
    return an output socket (colour/float) built from nodes in node tree nt;
    the result is baked through an Emission shader (no lighting)."""
    w, h = size if isinstance(size, tuple) else (size, size)
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=False, float_buffer=False)
    m = bpy.data.materials.new("bake_" + os.path.basename(path))
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sock = build(nt, tc)
    nt.links.new(sock, em.inputs["Color"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = img
    nt.nodes.active = tn
    old = list(ob.data.materials)
    ob.data.materials.clear()
    ob.data.materials.append(m)
    sc = bpy.context.scene
    sc.cycles.samples = samples
    sc.render.bake.margin = margin
    for o in bpy.context.scene.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="EMIT", use_clear=True)
    img.filepath_raw = path
    img.file_format = "PNG" if path.endswith(".png") else "JPEG"
    img.save()
    ob.data.materials.clear()
    for mm in old:
        ob.data.materials.append(mm)
    return path


def bake_normal(ob, build_height, path, size=1024, strength=1.0, samples=2):
    """Bake a tangent-space normal map from a procedural height socket."""
    img = bpy.data.images.new(os.path.basename(path), size, size, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    m = bpy.data.materials.new("bakeN")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bs = nt.nodes.new("ShaderNodeBsdfPrincipled")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    nt.links.new(build_height(nt, tc), bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bs.inputs["Normal"])
    nt.links.new(bs.outputs["BSDF"], out.inputs["Surface"])
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = img
    nt.nodes.active = tn
    old = list(ob.data.materials)
    ob.data.materials.clear()
    ob.data.materials.append(m)
    sc = bpy.context.scene
    sc.cycles.samples = samples
    sc.render.bake.normal_space = "TANGENT"
    for o in bpy.context.scene.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="NORMAL", use_clear=True)
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    ob.data.materials.clear()
    for mm in old:
        ob.data.materials.append(mm)
    return path


def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        if k.startswith("_"):
            setattr(n, k[1:], v)
        else:
            n.inputs[k].default_value = v
    return n


# ---------------------------------------------------------------- export / preview
def export_glb(objs, path, **kw):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_yup=True,
        export_apply=True, export_image_format=kw.get("img", "AUTO"),
        export_jpeg_quality=kw.get("q", 88), export_tangents=False,
        export_lights=False, export_cameras=False, export_extras=True,
        export_materials="EXPORT")
    return path


def studio(target=(0, 0, 0.19), dist=1.1, elev=12, azim=-35, lens=60, size=(900, 900), floor=True,
           world=(0.02, 0.012, 0.014), key=240, samples=48):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (*world, 1)
    sc.world = w
    tgt = Vector(target)
    e, a = math.radians(elev), math.radians(azim)
    cam_loc = tgt + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
    cd = bpy.data.cameras.new("cam")
    cd.lens = lens
    cam = bpy.data.objects.new("cam", cd)
    link(cam)
    cam.location = cam_loc
    cam.rotation_euler = (tgt - cam_loc).to_track_quat("-Z", "Y").to_euler()
    sc.camera = cam
    def area(name, loc, energy, size_, color=(1, 0.95, 0.88)):
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy = energy
        ld.size = size_
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        link(lo)
        lo.location = loc
        lo.rotation_euler = (tgt - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return lo
    area("key", tgt + Vector((-1.2, -1.0, 1.4)) * dist, key * dist * dist / 1.2, 0.8 * dist)
    area("rim", tgt + Vector((1.3, 1.2, 0.8)) * dist, key * 0.7 * dist * dist / 1.2, 0.5 * dist, (1, 0.8, 0.6))
    area("fill", tgt + Vector((1.4, -1.2, 0.2)) * dist, key * 0.18 * dist * dist / 1.2, 1.2 * dist, (0.85, 0.9, 1))
    if floor:
        bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
        fl = bpy.context.active_object
        assign(fl, pbr("floor", color=(0.035, 0.012, 0.016, 1), rough=0.42))
    return cam


def render(path):
    if os.environ.get("NOPREV"):
        return path
    sc = bpy.context.scene
    sc.render.filepath = path
    sc.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)
    return path


def stats(objs):
    tris = 0
    for o in objs:
        if o.type != "MESH":
            continue
        me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        me.calc_loop_triangles()
        tris += len(me.loop_triangles)
    return tris


# ---------------------------------------------------------------- alley layout (shared with the web engine)
L = dict(
    LW=0.527,            # half lane width (41.5" lane)
    BOARDS=39,
    GW=0.235,            # gutter width (9.25")
    GD=0.048,            # gutter depth (1 7/8")
    HEAD=18.288,         # foul line -> head pin (60 ft)
    ROW=0.2640,          # pin row spacing (12" triangle)
    PITCH=0.3048,        # pin spacing across
    DECK_END=19.157,     # tail plank end (62' 10 3/16")
    APPROACH=4.572,      # 15 ft approach
    LP=2.15,             # lane centre spacing
    CAP_H=0.045,         # capping top above lane
    KICK_Y0=17.40,       # kickbacks start
    KICK_H=0.80,
    MASK_Y=17.42,        # masking unit front face
    MASK_Z0=0.80,        # masking unit bottom edge
    MASK_Z1=2.45,
    DECK_Y0=17.88,       # synthetic pin deck starts ~16" before the head pin
    HEADS_END=4.877,     # maple heads (16 ft)
    OIL_END=12.19,       # oil pattern length (40 ft)
    PIT_FLOOR=-0.42,
    PIT_BACK=20.25,
    CEIL=3.05,
    WALL_X=3.75,
    BALL_R=8.5 * IN / 2,
)
L["EDGE"] = L["LW"] + L["GW"]
L["SPOTS"] = [((i - r / 2) * L["PITCH"], L["HEAD"] + r * L["ROW"]) for r in range(4) for i in range(r + 1)]
L["LANES"] = [-L["LP"], 0.0, L["LP"]]


def dump_layout():
    import json
    json.dump(L, open(f"{ASSETS}/layout.json", "w"), indent=1)


def save_blend(name):
    bpy.ops.wm.save_as_mainfile(filepath=f"{ROOT}/blend/{name}.blend")


os.makedirs(f"{ROOT}/blend", exist_ok=True)


def plane(name, x0, x1, y0, y1, z=0.0, u0=0.0, u1=1.0, v0=0.0, v1=1.0, ny=1, nx=1, coll=None):
    """Horizontal plane (normal +z) with explicit UV range, optionally subdivided."""
    verts, faces, uvs = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            verts.append((x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, z))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
            uu = lambda ii: u0 + (u1 - u0) * ii / nx
            vv = lambda jj: v0 + (v1 - v0) * jj / ny
            uvs.append([(uu(i), vv(j)), (uu(i + 1), vv(j)), (uu(i + 1), vv(j + 1)), (uu(i), vv(j + 1))])
    return mesh_obj(name, verts, faces, uvs, smooth=False, coll=coll)


def box(name, x0, x1, y0, y1, z0, z1, coll=None, uv_scale=1.0):
    """Axis-aligned box with simple per-face planar UVs (metres * uv_scale)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = x0 + (v.co.x + 0.5) * (x1 - x0)
        v.co.y = y0 + (v.co.y + 0.5) * (y1 - y0)
        v.co.z = z0 + (v.co.z + 0.5) * (z1 - z0)
    uvl = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        for lp in f.loops:
            c = lp.vert.co
            if abs(n.z) > 0.5:
                lp[uvl].uv = (c.x * uv_scale, c.y * uv_scale)
            elif abs(n.x) > 0.5:
                lp[uvl].uv = (c.y * uv_scale, c.z * uv_scale)
            else:
                lp[uvl].uv = (c.x * uv_scale, c.z * uv_scale)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new(name, me)
    link(ob, coll)
    return ob


def join(objs, name):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]


def per_lane(*objs):
    for o in objs:
        o["per_lane"] = 1
    return objs


def place_lanes(objs):
    """Linked duplicates of per-lane objects on the neighbour lanes."""
    out = []
    for o in objs:
        if o.get("per_lane"):
            for k, x in enumerate((-L["LP"], L["LP"])):
                d = o.copy()  # shares mesh data -> exported once
                d.name = f"{o.name}.L{k}"
                d.location.x += x
                link(d)
                out.append(d)
    return out


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def alley_preview(path, glbs, cams=None, size=(1280, 720), samples=40, lamps=True, with_pins=True):
    """Fresh scene with every finished object, neighbour lanes filled in, rendered from the given cameras."""
    if os.environ.get("NOPREV"):
        return []
    reset()
    objs = []
    for g in glbs:
        objs += import_glb(g)
    place_lanes([o for o in objs if o.get("per_lane")])
    if with_pins and os.path.exists(f"{ASSETS}/pin.glb"):
        src = import_glb(f"{ASSETS}/pin.glb")
        pin = [o for o in src if o.name.startswith("pin") and "lod" not in o.name][0]
        for o in src:
            if o is not pin:
                bpy.data.objects.remove(o)
        for lx in L["LANES"]:
            for k, (x, y) in enumerate(L["SPOTS"]):
                p = pin.copy(); link(p); p.location = (lx + x, y, 0)
        bpy.data.objects.remove(pin)
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    w = bpy.data.worlds.new("w")
    w.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.006, 0.007, 1) if w.node_tree else None
    sc.world = w
    if lamps:
        for lx in L["LANES"]:
            for y in (1.5, 6, 10.5, 15):
                ld = bpy.data.lights.new("lamp", "AREA"); ld.energy = 220; ld.size = 1.2; ld.color = (1, 0.86, 0.68)
                lo = bpy.data.objects.new("lamp", ld); link(lo); lo.location = (lx, y, 2.9)
            ld = bpy.data.lights.new("deck", "SPOT"); ld.energy = 700; ld.spot_size = math.radians(75); ld.color = (1, 0.95, 0.88)
            lo = bpy.data.objects.new("deckspot", ld); link(lo); lo.location = (lx, L["MASK_Y"] - 0.25, 0.75)
            lo.rotation_euler = (Vector((lx, 18.7, 0)) - lo.location).to_track_quat("-Z", "Y").to_euler()
    outs = []
    for k, (loc, tgt, lens) in enumerate(cams or [((0.0, -2.6, 1.05), (0, 18.9, 0.22), 50)]):
        cd = bpy.data.cameras.new("cam"); cd.lens = lens; cd.clip_end = 200
        cam = bpy.data.objects.new("cam", cd); link(cam)
        cam.location = loc
        cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        sc.camera = cam
        p = path.replace(".png", f"_{k}.png") if len(cams or [0]) > 1 else path
        outs.append(render(p))
    return outs
