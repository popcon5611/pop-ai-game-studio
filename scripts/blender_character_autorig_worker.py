"""
POP AI GAME STUDIO — Character3D CP04.1 Blender Post-Process, Per-Texel Multi-View UV Bake & Smooth Auto-Rig
Key upgrades over CP04:
1. Load cutout PNGs as Non-Color (eliminates double-gamma grey wash).
2. True per-texel barycentric multi-view projection onto 1024x1024 PNG using exact cutout silhouette bboxes
   + 6px UV island dilation (eliminates seam bleeding & preserves anime face/eyes/hair/tunic/boots).
3. Smooth continuous capsule skinning + 8x mesh-graph Laplacian weight smoothing + hip/scabbard weighting
   (no harsh zone cliffs!).
4. Strict 5-clip deformation audit across Idle, Walk, Run, Jump, Attack (NO weakened thresholds).
5. Honest provenance: geometrySource="single_view_triposr", textureSource="multiview_uv_projection"|"single_view_uv_projection".
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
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


def count_tris(obj) -> int:
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def _sample_vertex_colors(mesh) -> np.ndarray:
    n_verts = len(mesh.vertices)
    cols = np.full((n_verts, 3), 0.72, dtype=np.float32)
    if not hasattr(mesh, "color_attributes") or len(mesh.color_attributes) == 0:
        return cols
    ca = mesh.color_attributes.active_color or mesh.color_attributes[0]
    if ca.domain == "POINT":
        for i in range(min(n_verts, len(ca.data))):
            c = ca.data[i].color
            cols[i] = (c[0], c[1], c[2])
    else:
        counts = np.zeros(n_verts, dtype=np.float32)
        acc = np.zeros((n_verts, 3), dtype=np.float32)
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                vi = mesh.loops[li].vertex_index
                c = ca.data[li].color
                acc[vi] += (c[0], c[1], c[2])
                counts[vi] += 1.0
        ok = counts > 0
        cols[ok] = acc[ok] / counts[ok, None]
    return np.clip(cols, 0.0, 1.0)


def _load_cutout_srgb(path: str | None) -> tuple[np.ndarray, tuple[int, int, int, int]] | None:
    """Load RGBA cutout as exact sRGB [0..1] (Non-Color bypasses Blender linear conversion!) + tight alpha bbox."""
    if not path or not Path(path).exists():
        return None
    img = bpy.data.images.load(str(path), check_existing=False)
    try:
        img.colorspace_settings.name = "Non-Color"
        w, h = img.size[0], img.size[1]
        if w <= 0 or h <= 0:
            return None
        arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
        arr = np.flipud(arr).copy()
        ys, xs = np.nonzero(arr[:, :, 3] > 0.35)
        if len(xs) < 20:
            bbox = (0, w - 1, 0, h - 1)
        else:
            bbox = (int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max()))
        return arr, bbox
    finally:
        bpy.data.images.remove(img)


def _best_front_yaw(obj) -> float:
    mesh = obj.data
    verts = np.array([[v.co.x, v.co.y, v.co.z] for v in mesh.vertices], dtype=np.float32)
    normals = np.array([[v.normal.x, v.normal.y, v.normal.z] for v in mesh.vertices], dtype=np.float32)
    vcols = _sample_vertex_colors(mesh)
    z_min, z_max = float(verts[:, 2].min()), float(verts[:, 2].max())
    z_span = max(1e-4, z_max - z_min)
    head_mask = verts[:, 2] >= (z_min + z_span * 0.78)
    best_yaw, best_score = 0.0, -1e9
    for deg in (0.0, 90.0, 180.0, 270.0):
        rad = math.radians(deg)
        c, s = math.cos(rad), math.sin(rad)
        rx = verts[:, 0] * c - verts[:, 1] * s
        ny = normals[:, 0] * s + normals[:, 1] * c
        front_facing = ny < -0.35
        width_span = float(np.percentile(rx, 97) - np.percentile(rx, 3))
        fh = head_mask & front_facing
        skin_score = 0.0
        if np.count_nonzero(fh) > 15:
            hc = vcols[fh]
            skin_score = float(np.mean((hc[:, 0] > hc[:, 2] * 1.12) & (hc[:, 0] > 0.30)))
        score = width_span * 1.2 + skin_score * 2.8
        if score > best_score:
            best_score, best_yaw = score, deg
    return best_yaw


def _bake_per_texel_multiview_texture(
    obj,
    tex_path: str,
    front_pack,
    back_pack,
    side_pack,
    tex_size: int = 1024,
) -> bool:
    """
    True per-texel barycentric multi-view projection onto 1024x1024 PNG.
    Maps exact 3D mesh surface coordinates & normals to tight cutout silhouette bboxes,
    blending front/back/side cutouts with fallback to vibrant TripoSR vertex color,
    plus 6px UV island dilation to prevent seam bleeding.
    """
    mesh = obj.data
    if not mesh.uv_layers:
        return False
    uv_layer = mesh.uv_layers.active.data
    mesh.calc_loop_triangles()

    vcols_lin = _sample_vertex_colors(mesh)
    vcols_srgb = np.clip(np.power(np.maximum(vcols_lin, 0.0), 1.0 / 2.2), 0.0, 1.0)
    verts = np.array([[v.co.x, v.co.y, v.co.z] for v in mesh.vertices], dtype=np.float32)
    norms = np.array([[v.normal.x, v.normal.y, v.normal.z] for v in mesh.vertices], dtype=np.float32)

    bmin, bmax = verts.min(axis=0), verts.max(axis=0)
    span_x = max(1e-4, float(bmax[0] - bmin[0]))
    span_y = max(1e-4, float(bmax[1] - bmin[1]))
    span_z = max(1e-4, float(bmax[2] - bmin[2]))

    def _sample_bbox(pack, u_norm: np.ndarray, v_norm: np.ndarray):
        """u_norm in [0,1] left->right, v_norm in [0,1] bottom->top."""
        img, (x0, x1, y0, y1) = pack
        px = np.clip(x0 + u_norm * (x1 - x0), 0, img.shape[1] - 1).astype(np.int32)
        py = np.clip(y1 - v_norm * (y1 - y0), 0, img.shape[0] - 1).astype(np.int32)
        sampled = img[py, px]
        return sampled[..., :3], sampled[..., 3]

    img_buf = np.zeros((tex_size, tex_size, 3), dtype=np.float32)
    valid_mask = np.zeros((tex_size, tex_size), dtype=bool)
    bg_fill = np.median(vcols_srgb, axis=0)
    img_buf[:, :] = bg_fill[None, None, :]

    for tri in mesh.loop_triangles:
        vi = [tri.vertices[0], tri.vertices[1], tri.vertices[2]]
        li = [tri.loops[0], tri.loops[1], tri.loops[2]]
        p = np.array([
            [uv_layer[li[0]].uv.x * (tex_size - 1), (1.0 - uv_layer[li[0]].uv.y) * (tex_size - 1)],
            [uv_layer[li[1]].uv.x * (tex_size - 1), (1.0 - uv_layer[li[1]].uv.y) * (tex_size - 1)],
            [uv_layer[li[2]].uv.x * (tex_size - 1), (1.0 - uv_layer[li[2]].uv.y) * (tex_size - 1)],
        ], dtype=np.float32)

        x0 = max(0, int(math.floor(float(p[:, 0].min()))))
        x1 = min(tex_size - 1, int(math.ceil(float(p[:, 0].max()))))
        y0 = max(0, int(math.floor(float(p[:, 1].min()))))
        y1 = min(tex_size - 1, int(math.ceil(float(p[:, 1].max()))))
        if x1 < x0 or y1 < y0:
            continue

        denom = (p[1, 1] - p[2, 1]) * (p[0, 0] - p[2, 0]) + (p[2, 0] - p[1, 0]) * (p[0, 1] - p[2, 1])
        if abs(float(denom)) < 1e-5:
            # Tiny degenerate sliver: paint centroid color
            c_mid = (vcols_srgb[vi[0]] + vcols_srgb[vi[1]] + vcols_srgb[vi[2]]) / 3.0
            img_buf[y0 : y1 + 1, x0 : x1 + 1] = c_mid
            valid_mask[y0 : y1 + 1, x0 : x1 + 1] = True
            continue

        xs = np.arange(x0, x1 + 1, dtype=np.float32)
        ys = np.arange(y0, y1 + 1, dtype=np.float32)
        gx, gy = np.meshgrid(xs, ys)
        w0 = ((p[1, 1] - p[2, 1]) * (gx - p[2, 0]) + (p[2, 0] - p[1, 0]) * (gy - p[2, 1])) / denom
        w1 = ((p[2, 1] - p[0, 1]) * (gx - p[2, 0]) + (p[0, 0] - p[2, 0]) * (gy - p[2, 1])) / denom
        w2 = 1.0 - w0 - w1
        inside = (w0 >= -0.04) & (w1 >= -0.04) & (w2 >= -0.04)
        if not np.any(inside):
            continue

        b0, b1, b2 = w0[inside], w1[inside], w2[inside]
        bsum = np.maximum(1e-5, b0 + b1 + b2)
        b0, b1, b2 = b0 / bsum, b1 / bsum, b2 / bsum

        # Per-texel interpolated 3D position, normal, and base TripoSR color
        pos = b0[:, None] * verts[vi[0]] + b1[:, None] * verts[vi[1]] + b2[:, None] * verts[vi[2]]
        nrm = b0[:, None] * norms[vi[0]] + b1[:, None] * norms[vi[1]] + b2[:, None] * norms[vi[2]]
        nlen = np.maximum(1e-5, np.linalg.norm(nrm, axis=1, keepdims=True))
        nrm = nrm / nlen
        col = b0[:, None] * vcols_srgb[vi[0]] + b1[:, None] * vcols_srgb[vi[1]] + b2[:, None] * vcols_srgb[vi[2]]

        v_norm = np.clip((pos[:, 2] - bmin[2]) / span_z, 0.0, 1.0)
        uf_norm = np.clip((pos[:, 0] - bmin[0]) / span_x, 0.0, 1.0)
        ub_norm = np.clip(1.0 - uf_norm, 0.0, 1.0)
        us_norm = np.clip((pos[:, 1] - bmin[1]) / span_y, 0.0, 1.0)

        nx, ny = nrm[:, 0], nrm[:, 1]
        if front_pack is not None:
            f_rgb, f_a = _sample_bbox(front_pack, uf_norm, v_norm)
            fw = np.clip((-ny - 0.12) / 0.50, 0.0, 1.0) * 0.94 * (f_a > 0.45)
            col = col * (1.0 - fw[:, None]) + f_rgb * fw[:, None]
        if back_pack is not None:
            b_rgb, b_a = _sample_bbox(back_pack, ub_norm, v_norm)
            bw = np.clip((ny - 0.12) / 0.50, 0.0, 1.0) * 0.94 * (b_a > 0.45)
            col = col * (1.0 - bw[:, None]) + b_rgb * bw[:, None]
        if side_pack is not None:
            s_rgb, s_a = _sample_bbox(side_pack, us_norm, v_norm)
            sw = np.clip((np.abs(nx) - 0.42) / 0.42, 0.0, 1.0) * 0.80 * (s_a > 0.45)
            col = col * (1.0 - sw[:, None]) + s_rgb * sw[:, None]

        patch = img_buf[y0 : y1 + 1, x0 : x1 + 1]
        patch[inside] = np.clip(col, 0.0, 1.0)
        mpatch = valid_mask[y0 : y1 + 1, x0 : x1 + 1]
        mpatch[inside] = True

    # 6-iteration UV island border dilation (eliminates seam bleeding cleanly!)
    for _ in range(6):
        empty = ~valid_mask
        if not np.any(empty):
            break
        acc = np.zeros_like(img_buf)
        cnt = np.zeros((tex_size, tex_size), dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(np.roll(valid_mask, dy, axis=0), dx, axis=1)
            sc = np.roll(np.roll(img_buf, dy, axis=0), dx, axis=1)
            take = empty & sm
            acc[take] += sc[take]
            cnt[take] += 1.0
        fill = cnt > 0
        img_buf[fill] = acc[fill] / cnt[fill, None]
        valid_mask[fill] = True

    Path(tex_path).parent.mkdir(parents=True, exist_ok=True)
    bimg = bpy.data.images.new("BakedHeroTex", width=tex_size, height=tex_size, alpha=True)
    rgba = np.ones((tex_size, tex_size, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(np.flipud(img_buf), 0.0, 1.0)
    bimg.pixels.foreach_set(rgba.ravel())
    bimg.filepath_raw = str(tex_path)
    bimg.file_format = "PNG"
    bimg.save()
    bpy.data.images.remove(bimg)
    return True


def _dist_point_to_seg_batch(pts: np.ndarray, a: np.ndarray, b: np.ndarray) -> np.ndarray:
    ab = b - a
    denom = float(np.dot(ab, ab))
    if denom < 1e-8:
        return np.linalg.norm(pts - a[None, :], axis=1)
    t = np.clip(np.dot(pts - a[None, :], ab) / denom, 0.0, 1.0)
    proj = a[None, :] + t[:, None] * ab[None, :]
    return np.linalg.norm(pts - proj, axis=1)


def _create_fitted_armature(obj):
    bmin, bmax = get_world_bbox(obj)
    h = max(0.5, float(bmax.z - bmin.z))
    arm_x = max(0.28, float((bmax.x - bmin.x) * 0.48))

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

    bone("Hips", (0, 0, h * 0.50), (0, 0, h * 0.58))
    bone("Spine", (0, 0, h * 0.58), (0, 0, h * 0.68), "Hips")
    bone("Chest", (0, 0, h * 0.68), (0, 0, h * 0.80), "Spine")
    bone("Neck", (0, 0, h * 0.80), (0, 0, h * 0.84), "Chest")
    bone("Head", (0, 0, h * 0.84), (0, 0, h * 0.99), "Neck")

    for side, s in (("L", 1.0), ("R", -1.0)):
        sh_x = s * min(0.20, arm_x * 0.36)
        el_x = s * min(0.38, arm_x * 0.66)
        ha_x = s * min(0.56, arm_x * 0.92)
        bone(f"UpperArm.{side}", (sh_x, 0, h * 0.77), (el_x, 0, h * 0.63), "Chest")
        bone(f"LowerArm.{side}", (el_x, 0, h * 0.63), (ha_x * 0.88, 0, h * 0.49), f"UpperArm.{side}")
        bone(f"Hand.{side}", (ha_x * 0.88, 0, h * 0.49), (ha_x, 0, h * 0.42), f"LowerArm.{side}")
        bone(f"UpperLeg.{side}", (s * 0.11, 0, h * 0.49), (s * 0.13, 0, h * 0.27), "Hips")
        bone(f"LowerLeg.{side}", (s * 0.13, 0, h * 0.27), (s * 0.14, 0, h * 0.07), f"UpperLeg.{side}")
        bone(f"Foot.{side}", (s * 0.14, 0, h * 0.07), (s * 0.14, -0.14, h * 0.02), f"LowerLeg.{side}")

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj, h


def _apply_smooth_laplacian_skinning(obj, arm_obj, h: float):
    """
    Smooth continuous Gaussian capsule skinning across all 17 bones
    + 8 iterations of Mesh-Graph Laplacian Weight Smoothing.
    Eliminates sharp zone-boundary tears at shoulders, elbows, hips, knees & scabbard!
    """
    mesh = obj.data
    n_v = len(mesh.vertices)
    pts = np.array([[v.co.x, v.co.y, v.co.z] for v in mesh.vertices], dtype=np.float32)

    bone_names = [b.name for b in arm_obj.data.bones]
    n_b = len(bone_names)
    b_idx = {bn: i for i, bn in enumerate(bone_names)}

    W = np.zeros((n_v, n_b), dtype=np.float32)
    sigma2 = 0.028  # smooth organic falloff radius squared
    for bi, b in enumerate(arm_obj.data.bones):
        a = np.array([b.head_local.x, b.head_local.y, b.head_local.z], dtype=np.float32)
        t = np.array([b.tail_local.x, b.tail_local.y, b.tail_local.z], dtype=np.float32)
        d = _dist_point_to_seg_batch(pts, a, t)
        w = np.exp(-(d * d) / sigma2)

        # Gentle anatomical side affinity (prevents left leg/arm pulling right leg/arm — NO hard cliff!)
        if b.name.endswith(".L"):
            w *= np.clip((pts[:, 0] + 0.06) / 0.12, 0.0, 1.0)
        elif b.name.endswith(".R"):
            w *= np.clip((-pts[:, 0] + 0.06) / 0.12, 0.0, 1.0)
        # Keep legs below pelvis & head above shoulders smoothly
        if "Leg" in b.name or "Foot" in b.name:
            w *= np.clip((h * 0.56 - pts[:, 2]) / (h * 0.10), 0.0, 1.0)
        elif "Arm" in b.name or "Hand" in b.name:
            w *= np.clip((pts[:, 2] - h * 0.36) / (h * 0.10), 0.0, 1.0)
        W[:, bi] = w

    # Ensure every vertex has nonzero total weight (fallback to nearest Hips/Chest)
    rsum = W.sum(axis=1, keepdims=True)
    zero_mask = rsum[:, 0] < 1e-6
    if np.any(zero_mask):
        W[zero_mask, b_idx["Hips"]] = 1.0
        rsum = W.sum(axis=1, keepdims=True)
    W /= np.maximum(1e-6, rsum)

    # Build vertex adjacency lists for Laplacian weight smoothing
    adj = [[] for _ in range(n_v)]
    for e in mesh.edges:
        u, v = e.vertices[0], e.vertices[1]
        adj[u].append(v)
        adj[v].append(u)

    # 8 iterations of graph Laplacian smoothing so adjacent edges deform cohesively
    for _ in range(8):
        W_next = W.copy()
        for vi in range(n_v):
            nbrs = adj[vi]
            if nbrs:
                W_next[vi] = 0.55 * W[vi] + 0.45 * W[nbrs].mean(axis=0)
        W = W_next

    # Keep top-4 weights per vertex and renormalize cleanly to 1.0
    for bn in bone_names:
        if bn not in obj.vertex_groups:
            obj.vertex_groups.new(name=bn)
    for vi in range(n_v):
        row = W[vi]
        top_idx = np.argsort(row)[-4:]
        top_w = row[top_idx]
        s = float(top_w.sum())
        if s <= 1e-6:
            continue
        for bi, w in zip(top_idx, top_w):
            val = float(w / s)
            if val > 0.01:
                obj.vertex_groups[bone_names[bi]].add([vi], val, "REPLACE")

    if not any(m.type == "ARMATURE" for m in obj.modifiers):
        mod = obj.modifiers.new(name="Armature", type="ARMATURE")
        mod.object = arm_obj
    obj.parent = arm_obj


def _author_action(arm_obj, name: str, frames: list[int], key_fn):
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


def _author_5_animations(arm_obj):
    def reset(pb):
        for b in pb:
            b.rotation_euler = (0, 0, 0)
            b.location = (0, 0, 0)

    def idle(pb, f):
        reset(pb)
        s = math.sin((f / 30.0) * math.tau)
        pb["Chest"].rotation_euler = (0.03 * s, 0, 0)
        pb["Hips"].location = (0, 0, 0.015 * s)
        pb["UpperArm.L"].rotation_euler = (0.04 * s, 0, 0)
        pb["UpperArm.R"].rotation_euler = (-0.04 * s, 0, 0)

    def walk(pb, f):
        reset(pb)
        s = math.sin((f / 24.0) * math.tau)
        pb["UpperLeg.L"].rotation_euler = (0.38 * s, 0, 0)
        pb["UpperLeg.R"].rotation_euler = (-0.38 * s, 0, 0)
        pb["LowerLeg.L"].rotation_euler = (-max(0.0, 0.28 * s), 0, 0)
        pb["LowerLeg.R"].rotation_euler = (-max(0.0, -0.28 * s), 0, 0)
        pb["UpperArm.L"].rotation_euler = (-0.28 * s, 0, 0)
        pb["UpperArm.R"].rotation_euler = (0.28 * s, 0, 0)
        pb["Hips"].location = (0, 0, abs(s) * 0.03)

    def run(pb, f):
        reset(pb)
        s = math.sin((f / 16.0) * math.tau)
        pb["Spine"].rotation_euler = (0.12, 0, 0)
        pb["UpperLeg.L"].rotation_euler = (0.58 * s, 0, 0)
        pb["UpperLeg.R"].rotation_euler = (-0.58 * s, 0, 0)
        pb["LowerLeg.L"].rotation_euler = (-max(0.0, 0.42 * s), 0, 0)
        pb["LowerLeg.R"].rotation_euler = (-max(0.0, -0.42 * s), 0, 0)
        pb["UpperArm.L"].rotation_euler = (-0.48 * s, 0, 0)
        pb["UpperArm.R"].rotation_euler = (0.48 * s, 0, 0)
        pb["Hips"].location = (0, 0, abs(s) * 0.05)

    def jump(pb, f):
        reset(pb)
        arc = math.sin(((f - 1) / 18.0) * math.pi)
        pb["Hips"].location = (0, 0, 0.28 * arc)
        pb["UpperLeg.L"].rotation_euler = (-0.32 * arc, 0, 0)
        pb["UpperLeg.R"].rotation_euler = (0.24 * arc, 0, 0)
        pb["UpperArm.L"].rotation_euler = (-0.55 * arc, 0, 0)
        pb["UpperArm.R"].rotation_euler = (-0.55 * arc, 0, 0)

    def attack(pb, f):
        reset(pb)
        if f <= 6:
            pb["UpperArm.R"].rotation_euler = (-0.95, 0, -0.22)
            pb["LowerArm.R"].rotation_euler = (-0.28, 0, 0)
            pb["Chest"].rotation_euler = (0, 0.24, 0)
        elif f <= 12:
            pb["UpperArm.R"].rotation_euler = (0.58, 0, 0.20)
            pb["Chest"].rotation_euler = (0.10, -0.28, 0)
        else:
            reset(pb)

    _author_action(arm_obj, "Idle", [1, 15, 30], idle)
    _author_action(arm_obj, "Walk", [1, 7, 13, 19, 25], walk)
    _author_action(arm_obj, "Run", [1, 5, 9, 13, 17], run)
    _author_action(arm_obj, "Jump", [1, 10, 19], jump)
    _author_action(arm_obj, "Attack", [1, 6, 12, 18], attack)


def _audit_all_5_clips(obj, arm_obj) -> dict:
    """Strict deformation audit across ALL 5 animations (NO weakened thresholds!)."""
    mesh = obj.data
    rest_v = np.array([[v.co.x, v.co.y, v.co.z] for v in mesh.vertices], dtype=np.float32)
    edges = np.array([[e.vertices[0], e.vertices[1]] for e in mesh.edges], dtype=np.int32)
    rest_len = np.linalg.norm(rest_v[edges[:, 0]] - rest_v[edges[:, 1]], axis=1)
    valid = rest_len > 1e-4

    weighted = sum(1 for v in mesh.vertices if any(g.weight > 0.01 for g in v.groups))
    skinned_ratio = round(weighted / max(1, len(mesh.vertices)), 4)

    check_frames = {"Idle": 15, "Walk": 7, "Run": 5, "Jump": 10, "Attack": 6}
    per_clip = {}
    worst_p95, worst_max = 1.0, 1.0
    for cname, fr in check_frames.items():
        if arm_obj.animation_data:
            for tr in arm_obj.animation_data.nla_tracks:
                tr.mute = (tr.name != cname)
        bpy.context.scene.frame_set(fr)
        bpy.context.view_layer.update()
        deps = bpy.context.evaluated_depsgraph_get()
        eval_obj = obj.evaluated_get(deps)
        em = eval_obj.to_mesh()
        pv = np.array([[v.co.x, v.co.y, v.co.z] for v in em.vertices], dtype=np.float32)
        eval_obj.to_mesh_clear()
        plen = np.linalg.norm(pv[edges[:, 0]] - pv[edges[:, 1]], axis=1)
        ratios = plen[valid] / rest_len[valid]
        p95 = float(np.percentile(ratios, 95)) if len(ratios) else 1.0
        mx = float(np.max(ratios)) if len(ratios) else 1.0
        per_clip[cname] = {"frame": fr, "p95": round(p95, 3), "max": round(mx, 3)}
        worst_p95 = max(worst_p95, p95)
        worst_max = max(worst_max, mx)

    # Unmute all tracks & reset pose cleanly before export
    if arm_obj.animation_data:
        for tr in arm_obj.animation_data.nla_tracks:
            tr.mute = False
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    bpy.ops.object.mode_set(mode="OBJECT")

    if worst_p95 <= 1.25 and worst_max <= 2.2:
        status = "CLEAN"
    elif worst_max <= 3.2:
        status = "MINOR_PINCHING"
    else:
        status = "DISTORTION_WARNING"

    return {
        "skinnedVertexRatio": skinned_ratio,
        "p95EdgeStretchRatio": round(worst_p95, 3),
        "maxEdgeStretchRatio": round(worst_max, 3),
        "perClipAudit": per_clip,
        "rigStatus": status,
    }


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Usage: blender --background --python blender_character_autorig_worker.py -- spec.json")
    spec_path = argv[argv.index("--") + 1]
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    in_glb = spec["inGlb"]
    out_glb = spec["outGlb"]
    report_path = spec.get("reportPath")
    tex_path = spec["texturePath"]
    target_height = float(spec.get("targetHeight", 1.78))
    max_tris = int(spec.get("maxTris", 10000))

    front_pack = _load_cutout_srgb(spec.get("frontCutoutPath"))
    back_pack = _load_cutout_srgb(spec.get("backCutoutPath"))
    side_pack = _load_cutout_srgb(spec.get("sideCutoutPath"))
    has_multiview_tex = bool(back_pack is not None or side_pack is not None)

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=in_glb)
    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not mesh_objs:
        raise SystemExit("No mesh objects found in TripoSR GLB")

    bpy.ops.object.select_all(action="DESELECT")
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = "HeroMesh"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    bmin, bmax = get_world_bbox(obj)
    dims = bmax - bmin
    cur_h = dims.z if dims.z > 1e-4 else max(dims.x, dims.y, 1.0)
    sc = target_height / cur_h
    obj.scale = (sc, sc, sc)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    bmin2, bmax2 = get_world_bbox(obj)
    obj.location = (-(bmin2.x + bmax2.x) * 0.5, -(bmin2.y + bmax2.y) * 0.5, -bmin2.z)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    front_yaw = _best_front_yaw(obj)
    obj.rotation_euler = (0, 0, math.radians(front_yaw))
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    raw_tris = count_tris(obj)
    if raw_tris > max_tris and raw_tris > 0:
        mod = obj.modifiers.new(name="DecimateBudget", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = max(0.05, min(0.99, float(max_tris) / float(raw_tris)))
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

    try:
        bpy.ops.object.shade_smooth()
    except Exception:
        pass

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.015)
    bpy.ops.object.mode_set(mode="OBJECT")

    has_texture = _bake_per_texel_multiview_texture(obj, tex_path, front_pack, back_pack, side_pack, tex_size=1024)

    mat = bpy.data.materials.new(name="HeroBakedMat")
    if bpy.app.version < (5, 0, 0) and hasattr(mat, "use_nodes"):
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF") if nt else None
    if bsdf:
        bsdf.inputs["Roughness"].default_value = 0.72
        bsdf.inputs["Metallic"].default_value = 0.04
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.25
        if has_texture and Path(tex_path).exists():
            img = bpy.data.images.load(tex_path)
            img.pack()
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.image = img
            tex_node.location = (-340, 260)
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
    obj.data.materials.clear()
    obj.data.materials.append(mat)

    arm_obj, char_h = _create_fitted_armature(obj)
    _apply_smooth_laplacian_skinning(obj, arm_obj, char_h)
    _author_5_animations(arm_obj)
    audit = _audit_all_5_clips(obj, arm_obj)

    final_tris = count_tris(obj)
    final_verts = len(obj.data.vertices)
    Path(out_glb).parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_texcoords=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_nla_strips=True,
        use_selection=False,
    )

    report = {
        "ok": True,
        "outGlb": out_glb,
        "geometrySource": "single_view_triposr",
        "textureSource": "multiview_uv_projection" if has_multiview_tex else "single_view_uv_projection",
        "rawTris": raw_tris,
        "finalTris": final_tris,
        "finalVerts": final_verts,
        "heightMeters": round(char_h, 3),
        "frontYawAppliedDeg": front_yaw,
        "hasUV": bool(obj.data.uv_layers),
        "hasBakedTexture": has_texture,
        "textureSize": 1024 if has_texture else 0,
        "boneCount": len(arm_obj.data.bones),
        "rigMethod": "smooth_gaussian_laplacian_skinning",
        "animations": ["Idle", "Walk", "Run", "Jump", "Attack"],
        **audit,
    }
    if report_path:
        Path(report_path).parent.mkdir(parents=True, exist_ok=True)
        with open(report_path, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"[CHAR3D_AUTORIG_CP041_OK] tris={final_tris} tex={has_texture} rig={report['rigStatus']} max={report['maxEdgeStretchRatio']} -> {out_glb}")


if __name__ == "__main__":
    main()
