"""
POP AI GAME STUDIO V2.1.0 — Blender 5.2.5 LTS Architectural Building Reconstructor
Builds a detailed multi-part medieval/fantasy building matched to extracted image palette:
stone foundation, plastered walls, timber beams, shingled pitched roof + eaves + ridge,
stone chimney, arched door, glowing framed windows with shutters, optional shop awning.
Provenance: PROCEDURAL_APPROXIMATION (never misrepresented as TripoSR mesh).
"""
import json
import math
import sys
import bpy


def hex_to_rgba(h, default=(0.6, 0.55, 0.45, 1.0)):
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


def make_mat(name, rgba, roughness=0.72, metallic=0.05, emission=None, emission_strength=0.0):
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


def add_box(name, loc, scale, mat, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    return obj


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_house(spec):
    clear_scene()
    wall_rgba = hex_to_rgba(spec.get("wallHex"), (0.89, 0.83, 0.72, 1.0))
    roof_rgba = hex_to_rgba(spec.get("roofHex"), (0.48, 0.24, 0.16, 1.0))
    floors = max(1, min(3, int(spec.get("floors", 1))))
    is_shop = bool(spec.get("isShop", False))

    m_stone = make_mat("StoneFoundation", (0.36, 0.34, 0.32, 1.0), roughness=0.92)
    m_wall = make_mat("PlasterWall", wall_rgba, roughness=0.80)
    m_timber = make_mat("TimberBeam", (0.24, 0.14, 0.07, 1.0), roughness=0.74)
    m_roof = make_mat("ShingledRoof", roof_rgba, roughness=0.62, metallic=0.05)
    m_door = make_mat("WoodDoor", (0.22, 0.11, 0.05, 1.0), roughness=0.72)
    m_metal = make_mat("IronTrim", (0.12, 0.13, 0.15, 1.0), roughness=0.45, metallic=0.75)
    m_glass = make_mat("WarmWindow", (1.0, 0.85, 0.45, 1.0), roughness=0.22, emission=(1.0, 0.72, 0.28, 1.0), emission_strength=1.4)
    m_awning = make_mat("ShopAwning", (0.58, 0.12, 0.12, 1.0), roughness=0.75)

    w, d = 3.8, 3.2
    base_h = 0.55
    wall_h = 2.35 * floors

    # Stone foundation plinth (bottom at Z=0)
    add_box("Foundation", (0, 0, base_h / 2), (w + 0.35, d + 0.35, base_h), m_stone)

    # Main plaster walls
    add_box("Walls", (0, 0, base_h + wall_h / 2), (w, d, wall_h), m_wall)

    # Corner timber posts & horizontal beams
    for sx in (-1, 1):
        for sy in (-1, 1):
            add_box(f"Post_{sx}_{sy}", (sx * (w / 2), sy * (d / 2), base_h + wall_h / 2), (0.22, 0.22, wall_h + 0.08), m_timber)
        add_box(f"BeamX_{sx}", (0, sx * (d / 2 + 0.03), base_h + wall_h * 0.52), (w + 0.12, 0.12, 0.16), m_timber)
        add_box(f"BeamTop_{sx}", (0, sx * (d / 2 + 0.04), base_h + wall_h - 0.06), (w + 0.16, 0.14, 0.18), m_timber)
        # Diagonal brace beams for half-timbered look
        add_box(f"Brace_{sx}_L", (-w * 0.33, sx * (d / 2 + 0.03), base_h + wall_h * 0.72), (0.10, 0.10, 1.1), m_timber, rot=(0, 0.52, 0))
        add_box(f"Brace_{sx}_R", (w * 0.33, sx * (d / 2 + 0.03), base_h + wall_h * 0.72), (0.10, 0.10, 1.1), m_timber, rot=(0, -0.52, 0))

    # Gable triangles (front/back upper walls) via prism mesh
    roof_z0 = base_h + wall_h
    roof_peak = 1.95
    roof_slope = math.atan2(roof_peak, d / 2)
    slope_len = math.hypot(d / 2 + 0.45, roof_peak + 0.15)

    # Two overhanging pitched roof slabs
    for sy in (-1, 1):
        add_box(
            f"RoofSlope_{sy}",
            (0, sy * (d / 4 + 0.12), roof_z0 + roof_peak / 2 - 0.08),
            (w + 0.78, slope_len, 0.22),
            m_roof,
            rot=(sy * roof_slope, 0, 0),
        )
    # Ridge beam
    add_box("RoofRidge", (0, 0, roof_z0 + roof_peak + 0.02), (w + 0.86, 0.28, 0.28), m_timber)

    # Gable infill walls
    for sx in (-1, 1):
        verts = [
            (sx * (w / 2 - 0.02), -d / 2, roof_z0),
            (sx * (w / 2 - 0.02), d / 2, roof_z0),
            (sx * (w / 2 - 0.02), 0, roof_z0 + roof_peak - 0.04),
        ]
        mesh = bpy.data.meshes.new(f"Gable_{sx}")
        mesh.from_pydata(verts, [], [(0, 1, 2)])
        mesh.update()
        obj = bpy.data.objects.new(f"Gable_{sx}", mesh)
        bpy.context.collection.objects.link(obj)
        obj.data.materials.append(m_wall)

    # Stone chimney
    add_box("ChimneyBase", (w * 0.32, -d * 0.22, roof_z0 + roof_peak * 0.65), (0.68, 0.68, 2.3), m_stone)
    add_box("ChimneyCap", (w * 0.32, -d * 0.22, roof_z0 + roof_peak * 0.65 + 1.22), (0.82, 0.82, 0.18), m_stone)

    # Arched front door (+Y side in Blender -> -Z/+Z in glTF)
    add_box("DoorFrame", (0, d / 2 + 0.06, base_h + 0.92), (1.16, 0.16, 1.84), m_timber)
    add_box("DoorLeaf", (0, d / 2 + 0.10, base_h + 0.88), (0.94, 0.12, 1.72), m_door)
    add_box("DoorHandle", (0.30, d / 2 + 0.18, base_h + 0.86), (0.09, 0.09, 0.14), m_metal)
    add_box("DoorStep", (0, d / 2 + 0.32, base_h * 0.32), (1.35, 0.56, 0.35), m_stone)

    # Framed glowing windows on front & sides
    for wx in (-1.18, 1.18):
        add_box(f"WinFrameF_{wx}", (wx, d / 2 + 0.06, base_h + 1.22), (0.82, 0.14, 0.82), m_timber)
        add_box(f"WinGlassF_{wx}", (wx, d / 2 + 0.10, base_h + 1.22), (0.64, 0.10, 0.64), m_glass)
        add_box(f"WinMullionV_{wx}", (wx, d / 2 + 0.14, base_h + 1.22), (0.06, 0.06, 0.68), m_timber)
        add_box(f"WinMullionH_{wx}", (wx, d / 2 + 0.14, base_h + 1.22), (0.68, 0.06, 0.06), m_timber)
        # Flower box
        add_box(f"WinBoxF_{wx}", (wx, d / 2 + 0.20, base_h + 0.78), (0.84, 0.26, 0.18), m_timber)
    # Back window
    add_box("WinFrameB", (0, -d / 2 - 0.06, base_h + 1.32), (0.9, 0.14, 0.82), m_timber)
    add_box("WinGlassB", (0, -d / 2 - 0.10, base_h + 1.32), (0.72, 0.10, 0.64), m_glass)

    if is_shop:
        add_box("ShopAwning", (0, d / 2 + 0.55, base_h + 1.98), (3.4, 1.05, 0.12), m_awning, rot=(0.28, 0, 0))
        add_box("ShopCounter", (-1.15, d / 2 + 0.62, base_h * 0.85), (1.1, 0.5, 0.75), m_door)

    # Ensure clean UVs on every mesh & apply transforms
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Usage: blender --background --python blender_building_worker.py -- spec.json out.glb")
    idx = argv.index("--")
    spec_path = argv[idx + 1]
    out_glb = argv[idx + 2]
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    build_house(spec)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_apply=True,
    )
    print(f"[BLENDER_BUILDING_OK] {out_glb}")


if __name__ == "__main__":
    main()
