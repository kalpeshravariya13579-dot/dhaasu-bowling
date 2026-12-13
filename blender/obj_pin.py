"""Object 1: regulation ten-pin (USBC profile), 2 LODs, baked PBR textures."""
import sys; sys.path.insert(0, "/home/claude/b3d/blender")
from common import *
from PIL import Image, ImageDraw, ImageFont, ImageFilter

reset()

# USBC diameters (inches) by height from base; head finished with a spherical crown
SPEC = [(0.09, 2.031), (0.75, 2.828), (2.25, 3.906), (3.375, 4.510), (4.5, 4.766), (5.875, 4.563),
        (7.25, 3.703), (8.625, 2.472), (9.375, 1.965), (10.0, 1.797), (10.875, 1.870), (11.75, 2.094),
        (12.375, 2.330), (13.0, 2.500), (13.55, 2.547)]
ZC, RC = 13.73, 1.27  # crown sphere centre / radius (in)


def profile(n_body, n_cap):
    pts = [(d / 2, z) for z, d in SPEC]
    body = smooth_spline(pts, n_body)
    cap = []
    a0 = math.asin(min(1, (13.55 - ZC) / RC)) if 13.55 > ZC else -math.asin((ZC - 13.55) / RC)
    for t in np.linspace(0, 1, n_cap)[1:]:
        a = a0 + (math.pi / 2 - a0) * (1 - (1 - t) ** 1.6)
        cap.append((RC * math.cos(a), ZC + RC * math.sin(a)))
    cap[-1] = (0.0, ZC + RC)
    # base: flat foot with a rounded edge and the 3/4" cup in the middle
    base = [(0.0, 0.11), (0.375, 0.11), (0.375, 0.0), (0.80, 0.0), (0.93, 0.012), (0.995, 0.045)]
    P = base + [tuple(p) for p in body] + cap
    sc = 15.0 / (ZC + RC)  # exactly 15" tall
    return [(r * IN, z * IN * sc) for r, z in P]


def build(name, seg, n_body, n_cap):
    ob = lathe(name, profile(n_body, n_cap), seg)
    return ob


hero = build("pin", 56, 70, 18)
lod1 = build("pin_lod1", 22, 26, 7)
lod1.location.x = 0.25
print("profile pts", len(profile(70, 18)), "height m", max(v.co.z for v in hero.data.vertices))

# ------------------------------------------------ textures (baked on the hero UVs)
def color_tree(nt, tc):
    oz = node(nt, "ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], oz.inputs[0])
    z_in = node(nt, "ShaderNodeMath", _operation="DIVIDE", **{})
    nt.links.new(oz.outputs["Z"], z_in.inputs[0]); z_in.inputs[1].default_value = IN
    # ivory plastic with faint mottling
    n1 = node(nt, "ShaderNodeTexNoise", Scale=40.0, Detail=6.0)
    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])
    base = node(nt, "ShaderNodeMix", _data_type="RGBA")
    nt.links.new(n1.outputs["Fac"], base.inputs[0])
    base.inputs[6].default_value = (0.86, 0.85, 0.82, 1)
    base.inputs[7].default_value = (0.93, 0.925, 0.905, 1)
    # two crimson neck stripes
    def band(z0, z1):
        a = node(nt, "ShaderNodeMath", _operation="GREATER_THAN"); nt.links.new(z_in.outputs[0], a.inputs[0]); a.inputs[1].default_value = z0
        b = node(nt, "ShaderNodeMath", _operation="LESS_THAN"); nt.links.new(z_in.outputs[0], b.inputs[0]); b.inputs[1].default_value = z1
        m = node(nt, "ShaderNodeMath", _operation="MULTIPLY"); nt.links.new(a.outputs[0], m.inputs[0]); nt.links.new(b.outputs[0], m.inputs[1])
        return m
    b1, b2 = band(9.55, 9.95), band(10.55, 11.05)
    bands = node(nt, "ShaderNodeMath", _operation="ADD"); nt.links.new(b1.outputs[0], bands.inputs[0]); nt.links.new(b2.outputs[0], bands.inputs[1])
    red = node(nt, "ShaderNodeMix", _data_type="RGBA")
    nt.links.new(bands.outputs[0], red.inputs[0])
    nt.links.new(base.outputs[2], red.inputs[6])
    red.inputs[7].default_value = (0.55, 0.018, 0.03, 1)
    # ball-contact scuffs: stretched noise, only on the belly band
    vs = node(nt, "ShaderNodeMapping"); vs.inputs["Scale"].default_value = (1.0, 1.0, 9.0)
    nt.links.new(tc.outputs["Object"], vs.inputs["Vector"])
    n2 = node(nt, "ShaderNodeTexNoise", Scale=26.0, Detail=10.0, Roughness=0.7)
    nt.links.new(vs.outputs[0], n2.inputs["Vector"])
    ramp = node(nt, "ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.62; ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp.color_ramp.elements[1].position = 0.78; ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(n2.outputs["Fac"], ramp.inputs[0])
    beltA = node(nt, "ShaderNodeMapRange"); nt.links.new(z_in.outputs[0], beltA.inputs[0])
    beltA.inputs[1].default_value, beltA.inputs[2].default_value = 2.2, 4.3
    beltB = node(nt, "ShaderNodeMapRange"); nt.links.new(z_in.outputs[0], beltB.inputs[0])
    beltB.inputs[1].default_value, beltB.inputs[2].default_value, beltB.inputs[3].default_value, beltB.inputs[4].default_value = 5.0, 7.2, 1, 0
    belt = node(nt, "ShaderNodeMath", _operation="MULTIPLY"); nt.links.new(beltA.outputs[0], belt.inputs[0]); nt.links.new(beltB.outputs[0], belt.inputs[1])
    sc = node(nt, "ShaderNodeMath", _operation="MULTIPLY"); nt.links.new(ramp.outputs[0], sc.inputs[0]); nt.links.new(belt.outputs[0], sc.inputs[1])
    sc2 = node(nt, "ShaderNodeMath", _operation="MULTIPLY"); nt.links.new(sc.outputs[0], sc2.inputs[0]); sc2.inputs[1].default_value = 0.55
    scuff = node(nt, "ShaderNodeMix", _data_type="RGBA")
    nt.links.new(sc2.outputs[0], scuff.inputs[0]); nt.links.new(red.outputs[2], scuff.inputs[6])
    scuff.inputs[7].default_value = (0.42, 0.40, 0.40, 1)
    # base grime ring
    g = node(nt, "ShaderNodeMapRange"); nt.links.new(z_in.outputs[0], g.inputs[0])
    g.inputs[1].default_value, g.inputs[2].default_value, g.inputs[3].default_value, g.inputs[4].default_value = 0.05, 0.9, 0.55, 0
    grime = node(nt, "ShaderNodeMix", _data_type="RGBA")
    nt.links.new(g.outputs[0], grime.inputs[0]); nt.links.new(scuff.outputs[2], grime.inputs[6])
    grime.inputs[7].default_value = (0.30, 0.27, 0.25, 1)
    return grime.outputs[2]


def rough_tree(nt, tc):
    # glTF metal/rough: G = roughness.  Glossy coat 0.1, scuffed belt up to 0.38
    oz = node(nt, "ShaderNodeSeparateXYZ"); nt.links.new(tc.outputs["Object"], oz.inputs[0])
    z_in = node(nt, "ShaderNodeMath", _operation="DIVIDE"); nt.links.new(oz.outputs["Z"], z_in.inputs[0]); z_in.inputs[1].default_value = IN
    vs = node(nt, "ShaderNodeMapping"); vs.inputs["Scale"].default_value = (1.0, 1.0, 9.0)
    nt.links.new(tc.outputs["Object"], vs.inputs["Vector"])
    n2 = node(nt, "ShaderNodeTexNoise", Scale=26.0, Detail=10.0, Roughness=0.7); nt.links.new(vs.outputs[0], n2.inputs["Vector"])
    r = node(nt, "ShaderNodeMapRange"); nt.links.new(n2.outputs["Fac"], r.inputs[0])
    r.inputs[1].default_value, r.inputs[2].default_value, r.inputs[3].default_value, r.inputs[4].default_value = 0.55, 0.8, 0.11, 0.38
    comb = node(nt, "ShaderNodeCombineColor"); comb.inputs[0].default_value = 1.0; comb.inputs[2].default_value = 0.0
    nt.links.new(r.outputs[0], comb.inputs[1])
    return comb.outputs[0]


def height_tree(nt, tc):
    vs = node(nt, "ShaderNodeMapping"); vs.inputs["Scale"].default_value = (1.0, 1.0, 9.0)
    nt.links.new(tc.outputs["Object"], vs.inputs["Vector"])
    n2 = node(nt, "ShaderNodeTexNoise", Scale=60.0, Detail=12.0, Roughness=0.75); nt.links.new(vs.outputs[0], n2.inputs["Vector"])
    m = node(nt, "ShaderNodeMath", _operation="MULTIPLY"); nt.links.new(n2.outputs["Fac"], m.inputs[0]); m.inputs[1].default_value = 0.0006
    return m.outputs[0]


S = 1024
bake_emit(hero, color_tree, f"{TEX}/pin_base.png", (S, S), samples=4)
bake_emit(hero, rough_tree, f"{TEX}/pin_orm.png", (512, 512), samples=2)
bake_normal(hero, height_tree, f"{TEX}/pin_nrm.png", 512, strength=0.25)

# ------------------------------------------------ logo between the stripes (front and back)
prof = profile(70, 18)
L = [0.0]
for a, b in zip(prof, prof[1:]):
    L.append(L[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
def v_of_z(zin):
    z = zin * IN * 15.0 / (ZC + RC)
    for i in range(len(prof) - 1):
        if prof[i][1] <= z <= prof[i + 1][1] and prof[i + 1][1] > prof[i][1]:
            t = (z - prof[i][1]) / (prof[i + 1][1] - prof[i][1])
            return (L[i] + t * (L[i + 1] - L[i])) / L[-1]
    return 0
im = Image.open(f"{TEX}/pin_base.png").convert("RGB")
FONT = "/home/claude/b3d/fonts/Oswald.ttf"
lay = Image.new("RGBA", im.size, (0, 0, 0, 0))
d = ImageDraw.Draw(lay)
for u in (0.25, 0.75):
    # crown mark + word on the belly-to-neck slope (blender image v=0 is the bottom row)
    vy = (1 - v_of_z(7.0)) * S
    try:
        f = ImageFont.truetype(FONT, 46)
    except Exception:
        f = ImageFont.load_default()
    txt = "DHAASU"
    tw = d.textlength(txt, font=f)
    d.text((u * S - tw / 2, vy - 26), txt, font=f, fill=(150, 10, 22, 235))
    cy = (1 - v_of_z(8.25)) * S
    cx = u * S
    d.polygon([(cx - 30, cy + 12), (cx - 34, cy - 14), (cx - 15, cy), (cx, cy - 22), (cx + 15, cy), (cx + 34, cy - 14), (cx + 30, cy + 12)], fill=(150, 10, 22, 235))
lay = lay.filter(ImageFilter.GaussianBlur(0.6))
im.paste(lay, (0, 0), lay)
im.save(f"{TEX}/pin_base.png")

mat = pbr("pin", base=f"{TEX}/pin_base.png", rough_img=f"{TEX}/pin_orm.png", normal=f"{TEX}/pin_nrm.png")
for o in (hero, lod1):
    assign(o, mat)
print("tris hero", stats([hero]), "lod1", stats([lod1]))
export_glb([hero, lod1], f"{ASSETS}/pin.glb", img="JPEG", q=90)

# ------------------------------------------------ preview: a hero pin + a fallen one
lod1.location = (0, 0, 0)
lod1.hide_render = True
p2 = hero.copy(); link(p2)
p2.location = (0.16, 0.05, 0.0605 * 1.0)
p2.rotation_euler = (math.radians(90), 0, math.radians(35))
p2.location.z = 0.0605
studio(target=(0.06, 0.0, 0.17), dist=1.0, elev=10, azim=-28, lens=55, size=(800, 800), samples=40)
render(f"{PREV}/01_pin.png")
