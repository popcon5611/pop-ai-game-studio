"""
POP AI GAME STUDIO V2.1.1 — Blender 5.2.5 LTS TripoSR GLB Cleanup Worker
Imports raw TripoSR .glb (preserving vertex colors), joins meshes, normalizes height
and centers/grounds at Z=0 (Y=0 in glTF), decimates to target triangle budget,
connects color attribute to Principled BSDF Base Color, and exports clean .glb.

Usage:
  blender --background --python scripts/blender_cleanup_glb.py -- <input_glb> <output_glb> <target_height> <max_tris>
"""
import json
import sys
import bpy
from mathutils import Vector


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def get_world_bbox(obj):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    corners = [eval_obj.matrix_world @ Vector(c) for c in eval_obj.bound_box]
    xs = [v.x for v in corners]
    ys = [v.y for v in corners]
    zs = [v.z for v in corners]
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def count_tris(obj):
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Missing '--' separator for Blender arguments")
    args = argv[argv.index("--") + 1:]
    if len(args) < 2:
        raise SystemExit("Usage: blender_cleanup_glb.py -- <in_glb> <out_glb> [target_height] [max_tris]")

    in_glb = args[0]
    out_glb = args[1]
    target_height = float(args[2]) if len(args) > 2 else 4.2
    max_tris = int(args[3]) if len(args) > 3 else 12000

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=in_glb)

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not mesh_objs:
        raise SystemExit("No mesh objects found in input GLB")

    bpy.ops.object.select_all(action="DESELECT")
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()

    obj = bpy.context.view_layer.objects.active
    obj.name = "GeneratedAsset"

    # Apply any imported rotation/scale
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Check if TripoSR mesh needs upright normalization (rarely wider than tall,
    # keep orientation as imported from glTF Y-up -> Blender Z-up unless degenerate)
    raw_tris = count_tris(obj)
    raw_verts = len(obj.data.vertices)

    # Decimate if exceeding budget while preserving vertex colors
    if raw_tris > max_tris and raw_tris > 0:
        ratio = max(0.05, min(0.99, float(max_tris) / float(raw_tris)))
        mod = obj.modifiers.new(name="DecimateBudget", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

    # Normalize scale to target height and ground bottom center at (0, 0, 0)
    bmin, bmax = get_world_bbox(obj)
    dims = bmax - bmin
    cur_h = dims.z if dims.z > 1e-4 else max(dims.x, dims.y, 1.0)
    scale_factor = target_height / cur_h
    obj.scale = (scale_factor, scale_factor, scale_factor)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bmin2, bmax2 = get_world_bbox(obj)
    cx = (bmin2.x + bmax2.x) * 0.5
    cy = (bmin2.y + bmax2.y) * 0.5
    cz = bmin2.z
    obj.location = (obj.location.x - cx, obj.location.y - cy, obj.location.z - cz)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # Smooth shading looks much cleaner on decimated organic/architectural AI meshes
    try:
        bpy.ops.object.shade_smooth()
    except Exception:
        pass

    # Detect vertex color attribute and wire into Principled BSDF Base Color
    color_attr_name = None
    if hasattr(obj.data, "color_attributes") and len(obj.data.color_attributes) > 0:
        color_attr = obj.data.color_attributes.active_color or obj.data.color_attributes[0]
        color_attr_name = color_attr.name

    mat = obj.data.materials[0] if len(obj.data.materials) > 0 else bpy.data.materials.new("TripoSRMat")
    if mat is None:
        mat = bpy.data.materials.new("TripoSRMat")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Roughness"].default_value = 0.72
        bsdf.inputs["Metallic"].default_value = 0.05
        if color_attr_name:
            # Remove any stale vertex color nodes first
            for n in list(nt.nodes):
                if n.type in ("VERTEX_COLOR", "ATTRIBUTE"):
                    nt.nodes.remove(n)
            vcol = nt.nodes.new("ShaderNodeVertexColor")
            vcol.layer_name = color_attr_name
            vcol.location = (-320, 260)
            nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])

    if len(obj.data.materials) == 0:
        obj.data.materials.append(mat)
    else:
        obj.data.materials[0] = mat

    final_tris = count_tris(obj)
    final_verts = len(obj.data.vertices)
    bmin_f, bmax_f = get_world_bbox(obj)

    export_kwargs = {
        "filepath": out_glb,
        "export_format": "GLB",
        "export_yup": True,
        "export_apply": True,
        "export_materials": "EXPORT",
        "export_attributes": True,
        "use_selection": True,
    }
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    try:
        bpy.ops.export_scene.gltf(**export_kwargs)
    except TypeError:
        export_kwargs.pop("export_attributes", None)
        bpy.ops.export_scene.gltf(**export_kwargs)

    info = {
        "ok": True,
        "rawTris": raw_tris,
        "rawVerts": raw_verts,
        "tris": final_tris,
        "verts": final_verts,
        "hasVertexColors": bool(color_attr_name),
        "colorAttr": color_attr_name,
        "size": {
            "x": round(bmax_f.x - bmin_f.x, 3),
            "y": round(bmax_f.y - bmin_f.y, 3),
            "z": round(bmax_f.z - bmin_f.z, 3),
        },
        "out": out_glb,
    }
    print(f"[CLEANUP_OK] {json.dumps(info)}")


if __name__ == "__main__":
    main()
