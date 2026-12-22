"""
POP AI GAME STUDIO V2.1.0 — Blender 5.2.5 LTS Rigged Humanoid Character Worker
Builds a stylized anime-proportioned humanoid character matched to the extracted palette
(hairHex, outfitHex, bootsHex), attaches a real 17-bone Armature Skeleton with real
vertex-group skinning weights (skins: 1), and authors 7 real NLA animation clips:
  Idle, Walk, Run, Jump, Attack, Hit, Death
Exports cleanly to GLB with export_skins=True & export_animations=True.
"""
import json
import math
import sys
import bpy


def hex_to_rgba(h, default=(0.24, 0.36, 0.62, 1.0)):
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


def make_mat(name, rgba, roughness=0.62, metallic=0.05):
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return m


def add_part(name, prim, loc, scale, mat, bone_name, arm_obj, rot=(0, 0, 0)):
    if prim == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.5, location=loc, rotation=rot)
    elif prim == "cylinder":
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.5, depth=1.0, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(mat)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Strict 1.0 skinning weight to target bone
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
    mod = obj.modifiers.new(name="Armature", type="ARMATURE")
    mod.object = arm_obj
    obj.parent = arm_obj
    return obj


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_armature():
    arm_data = bpy.data.armatures.new("HeroSkeleton")
    arm_obj = bpy.data.objects.new("HeroRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def bone(name, head, tail, parent=None):
        b = eb.new(name)
        b.head = head
        b.tail = tail
        if parent:
            b.parent = eb[parent]
        return b

    bone("Hips", (0, 0, 0.92), (0, 0, 1.06))
    bone("Spine", (0, 0, 1.06), (0, 0, 1.24), "Hips")
    bone("Chest", (0, 0, 1.24), (0, 0, 1.46), "Spine")
    bone("Neck", (0, 0, 1.46), (0, 0, 1.54), "Chest")
    bone("Head", (0, 0, 1.54), (0, 0, 1.80), "Neck")

    for side, s in (("L", -1), ("R", 1)):
        bone(f"UpperArm.{side}", (s * 0.22, 0, 1.42), (s * 0.36, 0, 1.18), "Chest")
        bone(f"LowerArm.{side}", (s * 0.36, 0, 1.18), (s * 0.44, 0, 0.94), f"UpperArm.{side}")
        bone(f"Hand.{side}", (s * 0.44, 0, 0.94), (s * 0.48, 0, 0.84), f"LowerArm.{side}")
        bone(f"UpperLeg.{side}", (s * 0.11, 0, 0.90), (s * 0.12, 0, 0.48), "Hips")
        bone(f"LowerLeg.{side}", (s * 0.12, 0, 0.48), (s * 0.12, 0, 0.12), f"UpperLeg.{side}")
        bone(f"Foot.{side}", (s * 0.12, 0, 0.12), (s * 0.12, 0.18, 0.04), f"LowerLeg.{side}")

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def build_character_meshes(arm_obj, spec):
    m_skin = make_mat("Skin", (0.94, 0.78, 0.66, 1.0), roughness=0.58)
    m_hair = make_mat("Hair", hex_to_rgba(spec.get("hairHex"), (0.76, 0.72, 0.68, 1.0)), roughness=0.55)
    m_outfit = make_mat("Tunic", hex_to_rgba(spec.get("outfitHex"), (0.14, 0.24, 0.56, 1.0)), roughness=0.58, metallic=0.12)
    m_gold = make_mat("GoldTrim", (0.86, 0.66, 0.18, 1.0), roughness=0.32, metallic=0.72)
    m_pants = make_mat("Trousers", (0.10, 0.12, 0.18, 1.0), roughness=0.76)
    m_boots = make_mat("Boots", hex_to_rgba(spec.get("bootsHex"), (0.28, 0.18, 0.12, 1.0)), roughness=0.68)
    m_blade = make_mat("SwordBlade", (0.82, 0.88, 0.96, 1.0), roughness=0.22, metallic=0.88)

    # Head & Hair & Eyes
    add_part("HeadMesh", "sphere", (0, 0.0, 1.66), (0.24, 0.24, 0.27), m_skin, "Head", arm_obj)
    add_part("HairCrown", "sphere", (0, -0.02, 1.71), (0.27, 0.27, 0.23), m_hair, "Head", arm_obj)
    add_part("HairBack", "box", (0, -0.10, 1.60), (0.23, 0.10, 0.20), m_hair, "Head", arm_obj)

    # Neck, Chest, Spine, Hips, Gold Belt & Shoulder Guards
    add_part("NeckMesh", "cylinder", (0, 0, 1.50), (0.10, 0.10, 0.10), m_skin, "Neck", arm_obj)
    add_part("ChestMesh", "box", (0, 0, 1.33), (0.36, 0.22, 0.26), m_outfit, "Chest", arm_obj)
    add_part("SpineMesh", "box", (0, 0, 1.13), (0.30, 0.20, 0.20), m_outfit, "Spine", arm_obj)
    add_part("BeltTrim", "box", (0, 0, 1.02), (0.33, 0.22, 0.06), m_gold, "Hips", arm_obj)
    add_part("HipsMesh", "box", (0, 0, 0.94), (0.30, 0.20, 0.18), m_pants, "Hips", arm_obj)
    add_part("CapeBack", "box", (0, -0.13, 1.16), (0.34, 0.04, 0.56), m_outfit, "Chest", arm_obj, rot=(0.12, 0, 0))

    for side, s in (("L", -1), ("R", 1)):
        add_part(f"Pauldron_{side}", "sphere", (s * 0.22, 0, 1.43), (0.15, 0.16, 0.12), m_gold, "Chest", arm_obj)
        add_part(f"UpperArm_{side}", "cylinder", (s * 0.29, 0, 1.30), (0.10, 0.10, 0.28), m_outfit, f"UpperArm.{side}", arm_obj, rot=(0, s * 0.52, 0))
        add_part(f"LowerArm_{side}", "cylinder", (s * 0.40, 0, 1.06), (0.09, 0.09, 0.26), m_skin, f"LowerArm.{side}", arm_obj, rot=(0, s * 0.32, 0))
        add_part(f"Hand_{side}", "sphere", (s * 0.46, 0, 0.88), (0.09, 0.09, 0.10), m_boots, f"Hand.{side}", arm_obj)
        add_part(f"UpperLeg_{side}", "cylinder", (s * 0.115, 0, 0.69), (0.13, 0.13, 0.42), m_pants, f"UpperLeg.{side}", arm_obj)
        add_part(f"LowerLeg_{side}", "cylinder", (s * 0.12, 0, 0.30), (0.115, 0.115, 0.38), m_boots, f"LowerLeg.{side}", arm_obj)
        add_part(f"Foot_{side}", "box", (s * 0.12, 0.06, 0.07), (0.12, 0.24, 0.12), m_boots, f"Foot.{side}", arm_obj)

    # Sword attached to Right Hand for Attack clip visibility
    add_part("SwordHilt", "cylinder", (0.50, 0.08, 0.88), (0.04, 0.04, 0.22), m_gold, "Hand.R", arm_obj, rot=(math.pi / 2, 0, 0))
    add_part("SwordBlade", "box", (0.50, 0.48, 0.88), (0.045, 0.68, 0.02), m_blade, "Hand.R", arm_obj)


def author_action(arm_obj, name, frames, key_fn):
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)

    act = bpy.data.actions.new(name=name)
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = act

    for f in frames:
        bpy.context.scene.frame_set(f)
        key_fn(arm_obj.pose.bones, f)
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            if pb.name == "Hips":
                pb.keyframe_insert(data_path="location", frame=f)

    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, int(frames[0]), act)
    strip.action_frame_start = frames[0]
    strip.action_frame_end = frames[-1]
    arm_obj.animation_data.action = None
    bpy.ops.object.mode_set(mode="OBJECT")


def author_all_7_animations(arm_obj):
    def reset(pb):
        for b in pb:
            b.rotation_euler = (0, 0, 0)
            b.location = (0, 0, 0)

    # 1. Idle (gentle breathing)
    def idle(pb, f):
        reset(pb)
        s = math.sin((f / 30.0) * math.tau)
        pb["Chest"].rotation_euler = (0.04 * s, 0, 0)
        pb["Hips"].location = (0, 0, 0.02 * s)
        pb["UpperArm.L"].rotation_euler = (0.05 * s, 0, 0)
        pb["UpperArm.R"].rotation_euler = (-0.05 * s, 0, 0)

    # 2. Walk
    def walk(pb, f):
        reset(pb)
        s = math.sin((f / 24.0) * math.tau)
        pb["UpperLeg.L"].rotation_euler = (0.55 * s, 0, 0)
        pb["UpperLeg.R"].rotation_euler = (-0.55 * s, 0, 0)
        pb["UpperArm.L"].rotation_euler = (-0.42 * s, 0, 0)
        pb["UpperArm.R"].rotation_euler = (0.42 * s, 0, 0)
        pb["Hips"].location = (0, 0, abs(s) * 0.04)

    # 3. Run
    def run(pb, f):
        reset(pb)
        s = math.sin((f / 16.0) * math.tau)
        pb["Spine"].rotation_euler = (0.18, 0, 0)
        pb["UpperLeg.L"].rotation_euler = (0.95 * s, 0, 0)
        pb["UpperLeg.R"].rotation_euler = (-0.95 * s, 0, 0)
        pb["UpperArm.L"].rotation_euler = (-0.80 * s, 0, 0)
        pb["UpperArm.R"].rotation_euler = (0.80 * s, 0, 0)
        pb["Hips"].location = (0, 0, abs(s) * 0.08)

    # 4. Jump
    def jump(pb, f):
        reset(pb)
        t = (f - 1) / 18.0
        arc = math.sin(t * math.pi)
        pb["Hips"].location = (0, 0, 0.35 * arc)
        pb["UpperLeg.L"].rotation_euler = (-0.55 * arc, 0, 0)
        pb["UpperLeg.R"].rotation_euler = (0.35 * arc, 0, 0)
        pb["UpperArm.L"].rotation_euler = (-0.85 * arc, 0, 0)
        pb["UpperArm.R"].rotation_euler = (-0.85 * arc, 0, 0)

    # 5. Attack (sword slash)
    def attack(pb, f):
        reset(pb)
        if f <= 6:
            pb["UpperArm.R"].rotation_euler = (-1.6, 0, -0.4)
            pb["Chest"].rotation_euler = (0, 0.35, 0)
        elif f <= 12:
            pb["UpperArm.R"].rotation_euler = (0.85, 0, 0.35)
            pb["Chest"].rotation_euler = (0.15, -0.45, 0)
        else:
            pb["UpperArm.R"].rotation_euler = (0, 0, 0)

    # 6. Hit (recoil)
    def hit(pb, f):
        reset(pb)
        t = math.sin(((f - 1) / 12.0) * math.pi)
        pb["Spine"].rotation_euler = (-0.38 * t, 0, 0)
        pb["Head"].rotation_euler = (-0.28 * t, 0, 0)
        pb["Hips"].location = (0, -0.10 * t, 0)

    # 7. Death (fall back)
    def death(pb, f):
        reset(pb)
        t = min(1.0, (f - 1) / 18.0)
        pb["Hips"].rotation_euler = (-1.48 * t, 0, 0)
        pb["Hips"].location = (0, 0, -0.78 * t)

    author_action(arm_obj, "Idle", [1, 15, 30], idle)
    author_action(arm_obj, "Walk", [1, 7, 13, 19, 25], walk)
    author_action(arm_obj, "Run", [1, 5, 9, 13, 17], run)
    author_action(arm_obj, "Jump", [1, 10, 19], jump)
    author_action(arm_obj, "Attack", [1, 6, 12, 18], attack)
    author_action(arm_obj, "Hit", [1, 6, 13], hit)
    author_action(arm_obj, "Death", [1, 10, 20], death)


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Usage: blender --background --python blender_character_rig_worker.py -- spec.json out.glb")
    idx = argv.index("--")
    spec_path = argv[idx + 1]
    out_glb = argv[idx + 2]
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    clear_scene()
    arm_obj = create_armature()
    build_character_meshes(arm_obj, spec)
    author_all_7_animations(arm_obj)

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        use_selection=False,
        export_yup=True,
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        export_def_bones=False,
    )
    print(f"[BLENDER_RIGGED_CHARACTER_OK] {out_glb}")


if __name__ == "__main__":
    main()
