"""
POP AI GAME STUDIO — World3D CP03 Batched Stylized Fantasy Asset Generator
Single-invocation headless Blender 5.2+ worker generating lean, varied,
grounded GLB assets (zero hardcoded paths, Blender 5/6 safe):

- Houses (4 distinct silhouettes): gabled_cottage, l_shaped_manor, tall_townhouse, round_tower_house
- Trees (seeded, NO plain spheres/cones): multi-limb oak + drooping frond-tier pine
- Bridges (2 detailed styles): stone_arch (vault + voussoirs + lanterns) & timber_plank (pilings + X-bracing)

Provenance: PROCEDURAL_APPROXIMATION
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path

import bpy


def hex_to_rgba(h: str | None, default=(0.75, 0.68, 0.56, 1.0)):
    if not h or not isinstance(h, str):
        return default
    c = h.lstrip("#")
    if len(c) != 6:
        return default
    try:
        r = int(c[0:2], 16) / 255.0
        g = int(c[2:4], 16) / 255.0
        b = int(c[4:6], 16) / 255.0
        return (r ** 2.2, g ** 2.2, b ** 2.2, 1.0)
    except Exception:
        return default


def tint_rgba(rgba, factor: float):
    return (
        max(0.0, min(1.0, rgba[0] * factor)),
        max(0.0, min(1.0, rgba[1] * factor)),
        max(0.0, min(1.0, rgba[2] * factor)),
        1.0,
    )


def make_mat(name: str, rgba, roughness=0.75, metallic=0.04, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name=name)
    if bpy.app.version < (5, 0, 0) and hasattr(m, "use_nodes"):
        m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF") if m.node_tree else None
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return m


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def add_box(name, loc, scale, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, loc, r1, r2, depth, mat, verts=8, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(
        vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_prism_gable(name, width, depth, z0, peak, mat, x_offset=0.0, y_offset=0.0, rot_z=0.0):
    hw, hd = width / 2.0, depth / 2.0
    verts = [
        (-hw, -hd, 0.0), (hw, -hd, 0.0), (hw, hd, 0.0), (-hw, hd, 0.0),
        (-hw, 0.0, peak), (hw, 0.0, peak),
    ]
    faces = [
        (0, 1, 5, 4),  # back slope
        (1, 2, 5),     # +X gable
        (2, 3, 4, 5),  # front slope
        (3, 0, 4),     # -X gable
    ]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = (x_offset, y_offset, z0)
    obj.rotation_euler = (0.0, 0.0, rot_z)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def add_pitched_roof_slabs(prefix, w, d, z0, peak, mat_roof, mat_timber, x_off=0.0, y_off=0.0, overhang=0.45):
    slope = math.atan2(peak, d / 2.0)
    slope_len = math.hypot(d / 2.0 + overhang, peak * 1.04)
    for sy in (-1, 1):
        add_box(
            f"{prefix}_Slope_{sy}",
            (x_off, y_off + sy * (d / 4.0 + overhang * 0.28), z0 + peak * 0.48 - 0.06),
            (w + overhang * 1.7, slope_len, 0.20),
            mat_roof,
            rot=(sy * slope, 0, 0),
        )
    # Ridge beam & finials
    add_box(f"{prefix}_Ridge", (x_off, y_off, z0 + peak + 0.05), (w + overhang * 1.9, 0.26, 0.26), mat_timber)
    for sx in (-1, 1):
        add_box(
            f"{prefix}_Finial_{sx}",
            (x_off + sx * (w / 2.0 + overhang * 0.78), y_off, z0 + peak + 0.30),
            (0.16, 0.16, 0.45),
            mat_timber,
        )


def add_window_with_shutters(prefix, x, y, z, normal_y, mat_timber, mat_glass, mat_shutter, mat_leaf):
    sgn = 1.0 if normal_y >= 0 else -1.0
    add_box(f"{prefix}_Frame", (x, y + sgn * 0.05, z), (0.80, 0.14, 0.86), mat_timber)
    add_box(f"{prefix}_Glass", (x, y + sgn * 0.09, z), (0.62, 0.10, 0.68), mat_glass)
    add_box(f"{prefix}_MullV", (x, y + sgn * 0.13, z), (0.05, 0.05, 0.70), mat_timber)
    add_box(f"{prefix}_MullH", (x, y + sgn * 0.13, z), (0.64, 0.05, 0.05), mat_timber)
    for sx in (-1, 1):
        add_box(f"{prefix}_Shutter_{sx}", (x + sx * 0.48, y + sgn * 0.09, z), (0.20, 0.08, 0.80), mat_shutter)
    # Window flower box
    add_box(f"{prefix}_Box", (x, y + sgn * 0.18, z - 0.46), (0.86, 0.22, 0.16), mat_timber)
    add_box(f"{prefix}_Foliage", (x, y + sgn * 0.18, z - 0.34), (0.72, 0.16, 0.12), mat_leaf)


def add_arched_door_porch(prefix, x, y, base_h, mat_stone, mat_timber, mat_door, mat_roof, mat_metal, mat_glass):
    add_box(f"{prefix}_Step1", (x, y + 0.34, base_h * 0.36), (1.52, 0.66, base_h * 0.72), mat_stone)
    add_box(f"{prefix}_Step2", (x, y + 0.72, base_h * 0.18), (1.72, 0.42, base_h * 0.36), mat_stone)
    add_box(f"{prefix}_Frame", (x, y + 0.06, base_h + 0.94), (1.20, 0.18, 1.88), mat_timber)
    add_box(f"{prefix}_Leaf", (x, y + 0.10, base_h + 0.88), (0.94, 0.14, 1.74), mat_door)
    add_box(f"{prefix}_ArchTop", (x, y + 0.08, base_h + 1.80), (1.06, 0.18, 0.28), mat_stone)
    add_box(f"{prefix}_Handle", (x + 0.28, y + 0.19, base_h + 0.86), (0.08, 0.08, 0.14), mat_metal)
    # Porch overhang canopy + brackets
    add_box(f"{prefix}_Canopy", (x, y + 0.50, base_h + 2.02), (1.72, 0.88, 0.14), mat_roof, rot=(0.30, 0, 0))
    for sx in (-1, 1):
        add_box(f"{prefix}_Post_{sx}", (x + sx * 0.72, y + 0.72, base_h + 1.04), (0.14, 0.14, 1.88), mat_timber)
    # Warm doorway lantern
    add_box(f"{prefix}_Lantern", (x + 0.76, y + 0.28, base_h + 1.56), (0.16, 0.16, 0.22), mat_glass)


def add_corner_quoins(prefix, w, d, base_h, wall_h, mat_stone, mat_timber):
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(f"{prefix}_Post_{sx}_{sy}", (sx * (w / 2), sy * (d / 2), base_h + wall_h / 2), (0.22, 0.22, wall_h + 0.06), mat_timber)
            for qi in range(3):
                qz = base_h + 0.28 + qi * 0.48
                if qz < base_h + wall_h * 0.55:
                    add_box(f"{prefix}_Quoin_{sx}_{sy}_{qi}", (sx * (w / 2 + 0.05), sy * (d / 2 + 0.05), qz), (0.28, 0.28, 0.24), mat_stone)


def build_house(spec: dict):
    clear_scene()
    seed = int(spec.get("seed", 101))
    rng = random.Random(seed)
    archetype = str(spec.get("archetype", "gabled_cottage"))

    wall_rgba = tint_rgba(hex_to_rgba(spec.get("wallHex"), (0.90, 0.84, 0.73, 1.0)), rng.uniform(0.95, 1.05))
    roof_rgba = tint_rgba(hex_to_rgba(spec.get("roofHex"), (0.50, 0.23, 0.15, 1.0)), rng.uniform(0.92, 1.08))
    shutter_palette = [(0.16, 0.30, 0.24, 1.0), (0.20, 0.26, 0.40, 1.0), (0.46, 0.18, 0.14, 1.0)]
    shutter_rgba = rng.choice(shutter_palette)

    m_stone = make_mat("StoneBase", (0.38, 0.36, 0.34, 1.0), roughness=0.92)
    m_stone_dk = make_mat("StoneTrim", (0.28, 0.27, 0.26, 1.0), roughness=0.94)
    m_wall = make_mat("PlasterWall", wall_rgba, roughness=0.82)
    m_timber = make_mat("CedarTimber", (0.22, 0.12, 0.06, 1.0), roughness=0.76)
    m_roof = make_mat("ShingleRoof", roof_rgba, roughness=0.60, metallic=0.05)
    m_door = make_mat("OakDoor", (0.26, 0.13, 0.06, 1.0), roughness=0.70)
    m_metal = make_mat("IronTrim", (0.14, 0.15, 0.17, 1.0), roughness=0.42, metallic=0.78)
    m_glass = make_mat("WarmGlass", (1.0, 0.86, 0.48, 1.0), roughness=0.20, emission=(1.0, 0.74, 0.30, 1.0), emission_strength=1.5)
    m_shutter = make_mat("Shutter", shutter_rgba, roughness=0.72)
    m_leaf = make_mat("FlowerLeaf", (0.18, 0.46, 0.16, 1.0), roughness=0.85)

    base_h = 0.62

    if archetype == "l_shaped_manor":
        w, d, wall_h = 4.4, 3.0, 2.55
        add_box("FoundMain", (0, 0, base_h / 2), (w + 0.42, d + 0.42, base_h), m_stone)
        add_box("WallMain", (0, 0, base_h + wall_h / 2), (w, d, wall_h), m_wall)
        add_corner_quoins("Main", w, d, base_h, wall_h, m_stone_dk, m_timber)
        add_prism_gable("GableMain", w, d, base_h + wall_h, 2.0, m_wall)
        add_pitched_roof_slabs("RoofMain", w, d, base_h + wall_h, 2.0, m_roof, m_timber)

        # Side wing forming unmistakable L-shape
        wx, wy, ww, wd, wh = 1.35, 1.95, 2.15, 2.10, 2.35
        add_box("FoundWing", (wx, wy, base_h / 2), (ww + 0.34, wd + 0.34, base_h), m_stone)
        add_box("WallWing", (wx, wy, base_h + wh / 2), (ww, wd, wh), m_wall)
        add_corner_quoins("Wing", ww, wd, base_h, wh, m_stone_dk, m_timber)
        add_prism_gable("GableWing", wd, ww, base_h + wh, 1.55, m_wall, x_offset=wx, y_offset=wy, rot_z=math.pi / 2)
        for sx in (-1, 1):
            add_box(
                f"RoofWing_{sx}",
                (wx + sx * 0.60, wy, base_h + wh + 0.72),
                (1.62, wd + 0.78, 0.20),
                m_roof,
                rot=(0, -sx * 0.92, 0),
            )
        add_arched_door_porch("Door", -1.05, d / 2, base_h, m_stone_dk, m_timber, m_door, m_roof, m_metal, m_glass)
        add_window_with_shutters("WinF1", 1.35, wy + wd / 2, base_h + 1.25, 1, m_timber, m_glass, m_shutter, m_leaf)
        add_window_with_shutters("WinB1", -1.1, -d / 2, base_h + 1.3, -1, m_timber, m_glass, m_shutter, m_leaf)
        add_window_with_shutters("WinB2", 1.1, -d / 2, base_h + 1.3, -1, m_timber, m_glass, m_shutter, m_leaf)
        add_cyl("Chimney", (-w * 0.34, -d * 0.15, base_h + wall_h + 1.65), 0.44, 0.32, 2.35, m_stone, verts=4, rot=(0, 0, math.pi / 4))

    elif archetype == "tall_townhouse":
        w, d, wall_h1, wall_h2 = 3.2, 3.2, 2.35, 2.25
        add_box("Found", (0, 0, base_h / 2), (w + 0.4, d + 0.4, base_h), m_stone)
        add_box("WallF1", (0, 0, base_h + wall_h1 / 2), (w, d, wall_h1), m_stone)
        # Jetty overhanging timber 2nd floor
        ow, od = w + 0.46, d + 0.46
        z2 = base_h + wall_h1
        add_box("WallF2", (0, 0, z2 + wall_h2 / 2), (ow, od, wall_h2), m_wall)
        add_corner_quoins("F2", ow, od, z2, wall_h2, m_stone_dk, m_timber)
        for sx in (-1, 1):
            add_box(f"JettyBeam_{sx}", (0, sx * (od / 2 + 0.03), z2 + wall_h2 * 0.5), (ow + 0.1, 0.12, 0.16), m_timber)
            add_box(f"Brace_{sx}", (sx * 0.9, od / 2 + 0.04, z2 + 0.65), (0.12, 0.12, 1.35), m_timber, rot=(0, sx * 0.55, 0))
        add_prism_gable("Gable", ow, od, z2 + wall_h2, 2.35, m_wall)
        add_pitched_roof_slabs("Roof", ow, od, z2 + wall_h2, 2.35, m_roof, m_timber)
        add_arched_door_porch("Door", 0.0, d / 2, base_h, m_stone_dk, m_timber, m_door, m_roof, m_metal, m_glass)
        add_window_with_shutters("Win2L", -0.95, od / 2, z2 + 1.15, 1, m_timber, m_glass, m_shutter, m_leaf)
        add_window_with_shutters("Win2R", 0.95, od / 2, z2 + 1.15, 1, m_timber, m_glass, m_shutter, m_leaf)
        add_window_with_shutters("WinB", 0.0, -od / 2, z2 + 1.15, -1, m_timber, m_glass, m_shutter, m_leaf)
        add_cyl("Chimney", (1.05, -0.75, z2 + wall_h2 + 1.8), 0.42, 0.30, 2.4, m_stone, verts=4, rot=(0, 0, math.pi / 4))

    elif archetype == "round_tower_house":
        w, d, wall_h = 3.5, 3.0, 2.4
        add_box("Found", (0, 0, base_h / 2), (w + 0.38, d + 0.38, base_h), m_stone)
        add_box("Wall", (0, 0, base_h + wall_h / 2), (w, d, wall_h), m_wall)
        add_corner_quoins("Main", w, d, base_h, wall_h, m_stone_dk, m_timber)
        add_prism_gable("Gable", w, d, base_h + wall_h, 1.85, m_wall)
        add_pitched_roof_slabs("Roof", w, d, base_h + wall_h, 1.85, m_roof, m_timber)
        # Signature corner stone turret with conical shingle spire
        tx, ty = w / 2 + 0.42, -d / 2 + 0.45
        add_cyl("TurretBase", (tx, ty, 2.2), 1.05, 0.98, 4.4, m_stone, verts=10)
        add_cyl("TurretUpper", (tx, ty, 4.85), 1.12, 1.12, 0.95, m_wall, verts=10)
        add_cyl("TurretSpire", (tx, ty, 6.75), 1.48, 0.06, 2.9, m_roof, verts=10)
        add_arched_door_porch("Door", -0.45, d / 2, base_h, m_stone_dk, m_timber, m_door, m_roof, m_metal, m_glass)
        add_window_with_shutters("WinF", 0.92, d / 2, base_h + 1.25, 1, m_timber, m_glass, m_shutter, m_leaf)
        add_window_with_shutters("WinB", -0.5, -d / 2, base_h + 1.25, -1, m_timber, m_glass, m_shutter, m_leaf)

    else:  # gabled_cottage (upgraded classic half-timber cottage)
        w, d, wall_h = 3.8, 3.2, 2.45
        add_box("Found", (0, 0, base_h / 2), (w + 0.42, d + 0.42, base_h), m_stone)
        add_box("Wall", (0, 0, base_h + wall_h / 2), (w, d, wall_h), m_wall)
        add_corner_quoins("Cot", w, d, base_h, wall_h, m_stone_dk, m_timber)
        for sy in (-1, 1):
            add_box(f"MidBeam_{sy}", (0, sy * (d / 2 + 0.04), base_h + wall_h * 0.56), (w + 0.14, 0.12, 0.16), m_timber)
            add_box(f"BraceL_{sy}", (-1.2, sy * (d / 2 + 0.04), base_h + wall_h * 0.78), (0.10, 0.10, 1.05), m_timber, rot=(0, 0.54, 0))
            add_box(f"BraceR_{sy}", (1.2, sy * (d / 2 + 0.04), base_h + wall_h * 0.78), (0.10, 0.10, 1.05), m_timber, rot=(0, -0.54, 0))
        add_prism_gable("Gable", w, d, base_h + wall_h, 2.05, m_wall)
        add_pitched_roof_slabs("Roof", w, d, base_h + wall_h, 2.05, m_roof, m_timber, overhang=0.52)
        add_arched_door_porch("Door", 0.0, d / 2, base_h, m_stone_dk, m_timber, m_door, m_roof, m_metal, m_glass)
        add_window_with_shutters("WinFL", -1.25, d / 2, base_h + 1.24, 1, m_timber, m_glass, m_shutter, m_leaf)
        add_window_with_shutters("WinFR", 1.25, d / 2, base_h + 1.24, 1, m_timber, m_glass, m_shutter, m_leaf)
        add_window_with_shutters("WinB", 0.0, -d / 2, base_h + 1.28, -1, m_timber, m_glass, m_shutter, m_leaf)
        add_cyl("Chimney", (w * 0.34, -d * 0.22, base_h + wall_h + 1.65), 0.44, 0.32, 2.35, m_stone, verts=4, rot=(0, 0, math.pi / 4))
        add_box("ChimneyCap", (w * 0.34, -d * 0.22, base_h + wall_h + 2.86), (0.76, 0.76, 0.16), m_stone_dk)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def build_oak_tree(seed: int):
    clear_scene()
    rng = random.Random(seed)
    m_bark = make_mat("OakBark", (0.20, 0.12, 0.06, 1.0), roughness=0.92)
    greens = [
        make_mat("LeafDark", tint_rgba((0.08, 0.25, 0.07, 1.0), rng.uniform(0.88, 1.12)), roughness=0.86),
        make_mat("LeafMid", tint_rgba((0.14, 0.38, 0.09, 1.0), rng.uniform(0.90, 1.14)), roughness=0.82),
        make_mat("LeafSun", tint_rgba((0.24, 0.48, 0.11, 1.0), rng.uniform(0.92, 1.10)), roughness=0.78),
    ]

    # Flared roots
    for ri in range(4):
        ang = ri * (math.pi / 2.0) + rng.uniform(-0.3, 0.3)
        add_cyl(
            f"Root_{ri}",
            (math.cos(ang) * 0.38, math.sin(ang) * 0.38, 0.24),
            0.22, 0.08, 0.78, m_bark, verts=6,
            rot=(math.sin(ang) * 0.85, -math.cos(ang) * 0.85, 0),
        )

    # Curved segmented trunk
    lean_x = rng.uniform(-0.18, 0.18)
    lean_y = rng.uniform(-0.18, 0.18)
    add_cyl("TrunkLow", (lean_x * 0.4, lean_y * 0.4, 1.15), 0.44, 0.31, 2.35, m_bark, verts=7, rot=(lean_y * 0.5, -lean_x * 0.5, 0))
    add_cyl("TrunkTop", (lean_x * 1.1, lean_y * 1.1, 2.85), 0.31, 0.18, 1.65, m_bark, verts=7, rot=(-lean_y * 0.4, lean_x * 0.5, 0))

    # Diverging primary limbs + sculpted overlapping asymmetrical foliage pads (NO plain single sphere!)
    n_limbs = rng.randint(4, 5)
    for bi in range(n_limbs):
        ang = (bi / n_limbs) * math.pi * 2.0 + rng.uniform(-0.28, 0.28)
        reach = rng.uniform(1.05, 1.48)
        z_start = rng.uniform(2.55, 3.25)
        bx = lean_x + math.cos(ang) * reach * 0.52
        by = lean_y + math.sin(ang) * reach * 0.52
        bz = z_start + 0.52
        add_cyl(
            f"Limb_{bi}",
            (bx, by, bz),
            0.16, 0.07, reach * 1.15, m_bark, verts=6,
            rot=(math.sin(ang) * 0.72, -math.cos(ang) * 0.72, 0),
        )
        # Multi-layered flattened icosphere foliage tufts at limb tip
        for ti in range(2):
            off_r = reach * rng.uniform(0.75, 1.12)
            ox = lean_x + math.cos(ang + rng.uniform(-0.35, 0.35)) * off_r
            oy = lean_y + math.sin(ang + rng.uniform(-0.35, 0.35)) * off_r
            oz = z_start + rng.uniform(0.95, 1.75) + ti * 0.45
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rng.uniform(0.82, 1.18), location=(ox, oy, oz))
            leaf = bpy.context.active_object
            leaf.name = f"Canopy_{bi}_{ti}"
            leaf.scale = (rng.uniform(0.95, 1.32), rng.uniform(0.95, 1.32), rng.uniform(0.55, 0.78))
            leaf.rotation_euler = (rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), rng.uniform(0, 3.14))
            leaf.data.materials.append(greens[0 if ti == 0 else rng.choice([1, 2])])

    # Crown sunlit tuft
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rng.uniform(1.15, 1.38), location=(lean_x * 0.9, lean_y * 0.9, rng.uniform(4.7, 5.2)))
    crown = bpy.context.active_object
    crown.name = "CanopyCrown"
    crown.scale = (1.18, 1.10, 0.68)
    crown.data.materials.append(greens[2])

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def build_pine_tree(seed: int):
    clear_scene()
    rng = random.Random(seed)
    m_bark = make_mat("PineBark", (0.18, 0.10, 0.05, 1.0), roughness=0.92)
    spruce = [
        make_mat("SpruceDeep", tint_rgba((0.05, 0.19, 0.10, 1.0), rng.uniform(0.88, 1.12)), roughness=0.86),
        make_mat("SpruceMid", tint_rgba((0.08, 0.28, 0.13, 1.0), rng.uniform(0.90, 1.14)), roughness=0.82),
        make_mat("SpruceTip", tint_rgba((0.14, 0.38, 0.16, 1.0), rng.uniform(0.92, 1.12)), roughness=0.78),
    ]

    lean_x = rng.uniform(-0.10, 0.10)
    lean_y = rng.uniform(-0.10, 0.10)
    add_cyl("Trunk", (lean_x * 0.5, lean_y * 0.5, 3.0), 0.34, 0.07, 6.0, m_bark, verts=6, rot=(lean_y * 0.2, -lean_x * 0.2, 0))

    # 6 drooping asymmetrical frond-wedge bough tiers (NO single plain cone!)
    n_tiers = 6
    golden = 2.3999632
    for ti in range(n_tiers):
        frac = ti / (n_tiers - 1)
        z = 1.55 + frac * 4.05
        n_boughs = 7 - ti // 2
        tier_len = (2.15 - frac * 1.45) * rng.uniform(0.92, 1.08)
        tier_w = max(0.32, tier_len * 0.52)
        mat = spruce[0 if ti < 2 else 1 if ti < 4 else 2]
        for bi in range(n_boughs):
            ang = ti * golden + (bi / n_boughs) * math.pi * 2.0 + rng.uniform(-0.18, 0.18)
            blen = tier_len * rng.uniform(0.86, 1.14)
            bx = lean_x * frac + math.cos(ang) * blen * 0.45
            by = lean_y * frac + math.sin(ang) * blen * 0.45
            droop = 0.42 - frac * 0.14
            # Angled flattened diamond bough wedge
            bough = add_box(
                f"Bough_{ti}_{bi}",
                (bx, by, z - blen * math.sin(droop) * 0.25),
                (blen, tier_w, 0.24),
                mat,
                rot=(0.0, droop, ang),
            )
            bough.name = f"Bough_{ti}_{bi}"

    # Top spire tuft
    add_cyl("SpireTip", (lean_x, lean_y, 6.18), 0.36, 0.03, 0.95, spruce[2], verts=6)

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def build_bridge(spec: dict):
    clear_scene()
    style = str(spec.get("style", "stone_arch"))
    m_stone = make_mat("BridgeStone", (0.44, 0.42, 0.39, 1.0), roughness=0.90)
    m_stone_dk = make_mat("BridgeTrim", (0.28, 0.27, 0.26, 1.0), roughness=0.92)
    m_cobble = make_mat("BridgeCobble", (0.50, 0.47, 0.41, 1.0), roughness=0.86)
    m_wood = make_mat("BridgeOak", (0.24, 0.14, 0.07, 1.0), roughness=0.78)
    m_wood_lt = make_mat("BridgePlank", (0.34, 0.21, 0.11, 1.0), roughness=0.80)
    m_glow = make_mat("LanternGlow", (1.0, 0.85, 0.42, 1.0), roughness=0.2, emission=(1.0, 0.72, 0.25, 1.0), emission_strength=2.0)

    deck_w, deck_len = 3.5, 6.6

    if style == "timber_plank":
        # Timber pilings into riverbed
        for sx in (-1.4, 1.4):
            for sz in (-2.0, 0.0, 2.0):
                add_cyl(f"Pile_{sx}_{sz}", (sx, sz, -0.55), 0.18, 0.16, 2.4, m_wood, verts=6)
            add_box(f"Stringer_{sx}", (sx, 0, 0.04), (0.26, deck_len + 0.8, 0.28), m_wood)
            # Handrail posts & rails
            for pz in (-3.0, -1.5, 0.0, 1.5, 3.0):
                add_box(f"Post_{sx}_{pz}", (sx * 1.12, pz, 0.65), (0.16, 0.16, 1.15), m_wood)
            add_box(f"TopRail_{sx}", (sx * 1.12, 0, 1.18), (0.18, deck_len + 0.4, 0.12), m_wood)
            add_box(f"MidRail_{sx}", (sx * 1.12, 0, 0.68), (0.12, deck_len + 0.2, 0.10), m_wood)
        # Varied individual oak planks
        n_planks = 14
        for pi in range(n_planks):
            py = -deck_len / 2 + (pi + 0.5) * (deck_len / n_planks)
            add_box(f"Plank_{pi}", (0, py, 0.20), (deck_w, 0.40, 0.10), m_wood_lt if pi % 2 == 0 else m_wood)
        # Sloped bank approach ramps (±Y in Blender = ±Z in glTF)
        for sy in (-1, 1):
            add_box(f"Ramp_{sy}", (0, sy * 3.85, 0.02), (deck_w, 1.4, 0.18), m_wood_lt, rot=(-sy * 0.20, 0, 0))
            add_box(f"LanternPost_{sy}", (1.56, sy * 3.1, 1.42), (0.16, 0.16, 0.55), m_wood)
            add_box(f"Lantern_{sy}", (1.56, sy * 3.1, 1.72), (0.24, 0.24, 0.30), m_glow)
    else:
        # Stone Arch Bridge: arched deck, vaulted piers, beveled parapets, corner bollards + warm lanterns
        add_box("DeckCenter", (0, 0, 0.18), (deck_w, 3.6, 0.32), m_cobble)
        for sy in (-1, 1):
            add_box(f"DeckApproach_{sy}", (0, sy * 2.55, 0.06), (deck_w, 2.0, 0.30), m_cobble, rot=(-sy * 0.13, 0, 0))
            # Abutment piers dropping deep into riverbed
            add_box(f"Pier_{sy}", (0, sy * 2.65, -0.78), (deck_w + 0.35, 1.65, 1.75), m_stone_dk)
            # Stone parapet walls
            for sx in (-1, 1):
                add_box(f"Parapet_{sx}_{sy}", (sx * (deck_w / 2 - 0.12), sy * 1.45, 0.68), (0.34, 3.1, 0.78), m_stone)
                add_box(f"Cap_{sx}_{sy}", (sx * (deck_w / 2 - 0.12), sy * 1.45, 1.12), (0.44, 3.2, 0.14), m_stone_dk)
                # Corner bollards + warm glowing lanterns at both ends
                add_box(f"Bollard_{sx}_{sy}", (sx * (deck_w / 2 - 0.06), sy * 3.25, 0.68), (0.48, 0.48, 1.24), m_stone_dk)
                add_box(f"Lantern_{sx}_{sy}", (sx * (deck_w / 2 - 0.06), sy * 3.25, 1.46), (0.26, 0.26, 0.30), m_glow)
                add_box(f"LanternCap_{sx}_{sy}", (sx * (deck_w / 2 - 0.06), sy * 3.25, 1.66), (0.34, 0.34, 0.10), m_stone_dk)
        # Decorative voussoir arch stones along both sides
        for sx in (-1, 1):
            for ai in range(7):
                t = -1.0 + ai * (2.0 / 6.0)
                ang = t * 0.85
                vy = math.sin(ang) * 2.15
                vz = -0.72 + math.cos(ang) * 0.78
                add_box(f"ArchStone_{sx}_{ai}", (sx * (deck_w / 2 + 0.04), vy, vz), (0.28, 0.42, 0.42), m_stone_dk if ai == 3 else m_stone, rot=(ang * 0.6, 0, 0))

    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def build_wall(spec: dict):
    """Stylized stone rampart / castle wall segment grounded at Z=0."""
    clear_scene()
    m_stone = make_mat("WallStone", (0.42, 0.41, 0.39, 1.0), roughness=0.90)
    m_trim = make_mat("WallTrim", (0.28, 0.27, 0.26, 1.0), roughness=0.92)
    m_wood = make_mat("WallWalk", (0.26, 0.16, 0.08, 1.0), roughness=0.78)
    length = float(spec.get("length", 5.2))
    height = float(spec.get("height", 2.8))
    add_box("Base", (0, 0, 0.32), (length + 0.15, 1.15, 0.64), m_trim)
    add_box("Body", (0, 0, 0.64 + height * 0.42), (length, 0.92, height * 0.84), m_stone)
    add_box("Walkway", (0, 0, 0.64 + height * 0.84), (length + 0.08, 1.08, 0.16), m_wood)
    # Crenellations / merlons
    n_merl = max(3, int(length / 1.15))
    for i in range(n_merl):
        mx = -length * 0.42 + (i / max(1, n_merl - 1)) * (length * 0.84)
        add_box(f"Merlon_{i}", (mx, -0.36, 0.64 + height * 0.98), (0.58, 0.28, 0.62), m_stone)
        add_box(f"MerlonCap_{i}", (mx, -0.36, 0.64 + height * 0.98 + 0.34), (0.66, 0.34, 0.10), m_trim)
    # Buttress pillars
    for sx in (-1, 1):
        add_box(f"Pillar_{sx}", (sx * length * 0.48, 0, (0.64 + height) * 0.5), (0.85, 1.25, 0.64 + height), m_trim)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def join_all_meshes():
    """Merge all sub-objects into ONE multi-material mesh -> cuts glTF draw calls ~6-8x with ZERO triangle loss!"""
    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if len(mesh_objs) <= 1:
        return
    bpy.ops.object.select_all(action="DESELECT")
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = "MergedStylizedAsset"


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Usage: blender --background --python blender_world3d_assets_worker.py -- manifest.json")
    idx = argv.index("--")
    manifest_path = argv[idx + 1]
    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    items = manifest.get("items", [])
    for item in items:
        kind = item.get("kind")
        out_glb = item["outGlb"]
        Path(out_glb).parent.mkdir(parents=True, exist_ok=True)
        if kind == "house":
            build_house(item)
        elif kind == "tree":
            if item.get("variant") == "pine":
                build_pine_tree(int(item.get("seed", 101)))
            else:
                build_oak_tree(int(item.get("seed", 101)))
        elif kind == "bridge":
            build_bridge(item)
        elif kind == "wall":
            build_wall(item)
        else:
            continue
        join_all_meshes()
        bpy.ops.export_scene.gltf(
            filepath=out_glb,
            export_format="GLB",
            use_selection=False,
            export_yup=True,
            export_apply=True,
        )
        print(f"[BLENDER_ASSET_OK] {kind} -> {out_glb}")


if __name__ == "__main__":
    main()
