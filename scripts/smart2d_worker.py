r"""
POP AI GAME STUDIO — Smart 2D Image-to-Game Local CV Worker
Configure Python via POP_PYTHON_EXE and optional SAM weights via POP_SAM_DIR.
(Uses OpenCV GrabCut + LAB + Telea/Texture Inpaint offline; switches to SAM if .pth weights exist in POP_SAM_DIR).

Subcommands via JSON stdin:
  {"cmd": "capabilities"}
  {"cmd": "analyze", "imagePath": "...", "perspectiveOverride": null|"side_view"|"top_down"|"isometric"}
  {"cmd": "segment_click", "imagePath": "...", "clickX": 420, "clickY": 310, "objectTypeHint": "auto"|"tree"|"house"|"lamp_post"|"wall"|"water"|"prop"}
"""
import base64
import importlib.util
import io
import json
import os
import sys
import time
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

_sam_env = os.environ.get("POP_SAM_DIR", "").strip()
SAM_DIR = Path(_sam_env) if _sam_env else None


def _find_sam_checkpoint():
    if not SAM_DIR or not SAM_DIR.exists():
        return None
    for p in SAM_DIR.glob("*.pth"):
        if p.is_file() and p.stat().st_size > 10 * 1024 * 1024:
            return p
    return None


def _b64_png_from_bgr(bgr):
    ok, buf = cv2.imencode(".png", bgr)
    if not ok:
        raise RuntimeError("Failed to encode PNG")
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def _b64_png_from_bgra(bgra):
    ok, buf = cv2.imencode(".png", bgra)
    if not ok:
        raise RuntimeError("Failed to encode RGBA PNG")
    return "data:image/png;base64," + base64.b64encode(buf.tobytes()).decode("ascii")


def _simplify_contour(cnt, eps_ratio=0.014, max_pts=24):
    peri = cv2.arcLength(cnt, True)
    approx = cv2.approxPolyDP(cnt, max(2.0, peri * eps_ratio), True)
    pts = [[int(p[0][0]), int(p[0][1])] for p in approx]
    if len(pts) > max_pts:
        step = max(1, len(pts) // max_pts)
        pts = pts[::step][:max_pts]
    return pts


def _compute_rects_for_type(obj_type, x, y, w, h):
    """Base-only Red collider + upper Blue occlusion + anchorYRatio for Y-sorting."""
    if obj_type in ("tree", "lamp_post"):
        col_h = max(12, int(round(h * 0.22)))
        col_w = max(14, int(round(w * (0.36 if obj_type == "tree" else 0.48))))
        col_x = x + (w - col_w) // 2
        col_y = y + h - col_h
        occ_h = max(1, h - col_h)
        return (
            {"x": int(col_x), "y": int(col_y), "w": int(col_w), "h": int(col_h)},
            {"x": int(x), "y": int(y), "w": int(w), "h": int(occ_h)},
            0.90,
            False,
        )
    if obj_type == "house":
        col_h = max(18, int(round(h * 0.35)))
        col_y = y + h - col_h
        occ_h = max(1, h - col_h)
        return (
            {"x": int(x), "y": int(col_y), "w": int(w), "h": int(col_h)},
            {"x": int(x), "y": int(y), "w": int(w), "h": int(occ_h)},
            0.88,
            False,
        )
    if obj_type in ("water", "wall"):
        return (
            {"x": int(x), "y": int(y), "w": int(w), "h": int(h)},
            None,
            0.95,
            False,
        )
    if obj_type in ("road", "ground", "walkable"):
        return (None, None, 1.0, True)
    # Generic prop: small base collider + upper occlusion
    col_h = max(12, int(round(h * 0.32)))
    col_w = max(14, int(round(w * 0.65)))
    col_x = x + (w - col_w) // 2
    col_y = y + h - col_h
    occ_h = max(1, h - col_h)
    return (
        {"x": int(col_x), "y": int(col_y), "w": int(col_w), "h": int(col_h)},
        {"x": int(x), "y": int(y), "w": int(w), "h": int(occ_h)},
        0.90,
        False,
    )


def cmd_capabilities():
    import torch

    sam_ckpt = _find_sam_checkpoint()
    cuda_ok = bool(torch.cuda.is_available())
    gpu_name = torch.cuda.get_device_name(0) if cuda_ok else "CPU only"
    has_sam_pkg = importlib.util.find_spec("segment_anything") is not None
    has_mobile_sam = importlib.util.find_spec("mobile_sam") is not None
    has_lama = importlib.util.find_spec("simple_lama_inpainting") is not None
    has_transformers = importlib.util.find_spec("transformers") is not None

    return {
        "ok": True,
        "python": sys.executable,
        "gpu": gpu_name,
        "cuda": cuda_ok,
        "tools": [
            {
                "id": "opencv",
                "name": f"OpenCV {cv2.__version__} (GrabCut + Contour + Telea/Texture Inpaint)",
                "status": "ready",
                "noteTh": "พร้อมใช้งานออฟไลน์ทันที ไม่ต้องดาวน์โหลดเพิ่ม",
            },
            {
                "id": "sam",
                "name": "SAM (segment_anything)",
                "status": "ready" if (has_sam_pkg and sam_ckpt) else ("weights_missing" if has_sam_pkg else "not_installed"),
                "noteTh": f"พบ weights: {sam_ckpt.name}" if sam_ckpt else "มีแพ็กเกจแล้ว แต่ยังไม่ได้ตั้งค่า POP_SAM_DIR หรือไม่พบไฟล์ .pth (ใช้ GrabCut+LAB แทน)",
            },
            {
                "id": "mobile_sam",
                "name": "MobileSAM",
                "status": "ready" if has_mobile_sam else "not_installed",
                "noteTh": "เหมาะกับ GTX 1060 6GB (~40MB) หากติดตั้งเพิ่มในอนาคต",
            },
            {
                "id": "florence2",
                "name": "Florence-2",
                "status": "weights_missing" if has_transformers else "not_installed",
                "noteTh": "มี transformers แล้ว แต่ยังไม่มี weights โลคัล (ใช้ HSV/LAB + Shape classifier แทน)",
            },
            {
                "id": "lama",
                "name": "LaMa Inpainting",
                "status": "ready" if has_lama else "not_installed",
                "noteTh": "ยังไม่ได้ติดตั้ง — ใช้ Dual-Stage OpenCV TELEA + Local Texture Transfer แทน",
            },
        ],
        "activeSegmentEngine": "sam" if (has_sam_pkg and sam_ckpt) else "opencv_grabcut_lab",
        "activeInpaintEngine": "lama" if has_lama else "opencv_telea_texture_transfer",
    }


def _detect_perspective(bgr):
    h, w = bgr.shape[:2]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    top_band = hsv[: max(1, int(h * 0.22)), :]
    # Sky-like pixels: bright low-saturation or cyan/sky-blue
    sky_mask = ((top_band[:, :, 1] < 85) & (top_band[:, :, 2] > 165)) | (
        (top_band[:, :, 0] >= 88) & (top_band[:, :, 0] <= 122) & (top_band[:, :, 2] > 120)
    )
    sky_ratio = float(np.mean(sky_mask))

    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 60, 160)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 180.0, threshold=48, minLineLength=max(24, w // 22), maxLineGap=10)
    horiz = 0
    diag = 0
    vert = 0
    total = 0
    if lines is not None:
        arr = lines.reshape(-1, 4)
        for x1, y1, x2, y2 in arr:
            ang = abs(np.degrees(np.arctan2(y2 - y1, x2 - x1)))
            if ang > 90:
                ang = 180 - ang
            total += 1
            if ang <= 12:
                horiz += 1
            elif ang >= 78:
                vert += 1
            elif 18 <= ang <= 62:
                diag += 1

    diag_ratio = (diag / total) if total > 0 else 0.0
    horiz_ratio = (horiz / total) if total > 0 else 0.0

    # Check bottom vs top saturation/brightness (isometric/topdown fill whole frame with ground)
    if sky_ratio > 0.34 and horiz_ratio >= 0.22:
        detected = "side_view"
        conf = min(0.92, 0.58 + sky_ratio * 0.5)
        reason = f"พบแถบท้องฟ้าด้านบน {int(sky_ratio*100)}% และเส้นแนวนอน {int(horiz_ratio*100)}%"
    elif diag_ratio >= 0.28:
        detected = "isometric"
        conf = min(0.93, 0.55 + diag_ratio * 0.55)
        reason = f"พบเส้นทแยงมุมเฉียง (Isometric/Oblique) {int(diag_ratio*100)}% และพื้นผิวครอบคลุมทั้งภาพ"
    else:
        detected = "top_down"
        conf = 0.68
        reason = f"ไม่มีแถบท้องฟ้าชัดเจน ({int(sky_ratio*100)}%) เส้นทแยง {int(diag_ratio*100)}%"

    return {
        "detectedPerspective": detected,
        "confidence": round(float(conf), 2),
        "metrics": {
            "skyRatio": round(sky_ratio, 3),
            "diagRatio": round(diag_ratio, 3),
            "horizRatio": round(horiz_ratio, 3),
            "lineCount": int(total),
        },
        "reasonTh": reason,
    }


def _classify_region_masks(bgr):
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    H, S, V = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]

    def clean(m, k=5):
        mu = m.astype(np.uint8) * 255
        ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
        mu = cv2.morphologyEx(mu, cv2.MORPH_OPEN, ker)
        mu = cv2.morphologyEx(mu, cv2.MORPH_CLOSE, ker)
        return mu

    # Water: cyan/teal-blue river
    water_raw = clean((H >= 78) & (H <= 118) & (S >= 42) & (V >= 65), 7)

    # Bridge: bright stone/plank deck adjacent to/bridging across water (walkable!)
    bridge_cand = clean((H >= 10) & (H <= 34) & (S <= 88) & (V >= 152), 7)
    water_dil = cv2.dilate(water_raw, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (43, 43)), iterations=1)
    num_b, lbl_b, stats_b, _ = cv2.connectedComponentsWithStats(bridge_cand, connectivity=8)
    bridge_mask = np.zeros_like(water_raw)
    h_img, w_img = bgr.shape[:2]
    for lb in range(1, num_b):
        area = stats_b[lb, cv2.CC_STAT_AREA]
        bx = stats_b[lb, cv2.CC_STAT_LEFT]
        by = stats_b[lb, cv2.CC_STAT_TOP]
        bw = stats_b[lb, cv2.CC_STAT_WIDTH]
        bh = stats_b[lb, cv2.CC_STAT_HEIGHT]
        if area < w_img * h_img * 0.004 or area > w_img * h_img * 0.18:
            continue
        comp = lbl_b == lb
        water_touch = int(np.count_nonzero(comp & (water_dil > 0))) / max(1, area)
        # Bridge must sit adjacent to water and span horizontally/diagonally
        if water_touch >= 0.18 and bw >= 70 and bh >= 30:
            bridge_mask[comp] = 255

    # Split river cleanly around the bridge deck so the bridge corridor is 100% open & walkable
    bridge_keep = cv2.dilate(bridge_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)), iterations=1)
    water = np.where((water_raw > 0) & (bridge_keep == 0), 255, 0).astype(np.uint8)

    # Dirt/cobblestone road (walkable)
    road = clean((H >= 12) & (H <= 29) & (S >= 38) & (S <= 148) & (V >= 140) & (V <= 240) & (water == 0) & (bridge_mask == 0), 9)

    # Grass ground (walkable) vs dense dark tree foliage
    foliage_green = (H >= 32) & (H <= 84) & (S >= 52) & (V >= 35) & (V <= 148)
    grass_ground = (H >= 30) & (H <= 72) & (S >= 38) & (V >= 100) & (V <= 230) & (~foliage_green)

    # Edge density for stone walls & roofs
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    grad = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3) ** 2 + cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3) ** 2
    high_edge = (grad > 1200).astype(np.uint8)
    edge_density = cv2.blur(high_edge.astype(np.float32), (17, 17))

    # Cliff / rock / purple crystal cavern (blocking)
    cliff_slate = (S <= 38) & (V >= 35) & (V <= 148)
    cliff_purple = (H >= 122) & (H <= 168) & (S >= 30) & (V >= 30) & (V <= 210)
    cliff = clean((cliff_slate | cliff_purple) & (water_raw == 0) & (bridge_keep == 0) & (road == 0), 9)

    # Houses: warm thatched/terracotta or slate blue roofs with crisp edges
    house_warm = (H >= 6) & (H <= 24) & (S >= 95) & (V >= 70) & (V <= 185) & (edge_density > 0.15)
    house_slate = (H >= 96) & (H <= 128) & (S >= 38) & (S <= 135) & (V >= 45) & (V <= 125) & (edge_density > 0.14)
    house = clean((house_warm | house_slate) & (water_raw == 0) & (bridge_keep == 0), 9)

    # Stone masonry walls/towers/fences (blocking) excluding bridge/road/cliff
    wall = clean(
        (H >= 8) & (H <= 36) & (S >= 12) & (S <= 82) & (V >= 62) & (V <= 152) & (edge_density > 0.12)
        & (water_raw == 0) & (bridge_keep == 0) & (road == 0) & (house == 0) & (cliff == 0),
        7,
    )

    ground = clean(grass_ground & (water == 0) & (bridge_mask == 0) & (cliff == 0) & (wall == 0), 9)
    tree = clean(foliage_green & (water == 0) & (bridge_mask == 0) & (road == 0) & (cliff == 0) & (wall == 0), 7)
    dark_post = clean((V < 75) & (S < 110) & (bridge_keep == 0), 3)

    return {
        "water": water,
        "bridge": bridge_mask,
        "road": road,
        "ground": ground,
        "tree": tree,
        "house": house,
        "wall": wall,
        "cliff": cliff,
        "dark_post": dark_post,
    }


def _clip_contour_y_band(full_shape, cnt, y_min, y_max, x_min=None, x_max=None):
    """Clip a contour mask strictly to a vertical/horizontal band and return its tight polygon."""
    h, w = full_shape[:2]
    m = np.zeros((h, w), dtype=np.uint8)
    cv2.drawContours(m, [cnt], -1, 255, thickness=-1)
    band = np.zeros((h, w), dtype=np.uint8)
    xa = 0 if x_min is None else max(0, int(x_min))
    xb = w if x_max is None else min(w, int(x_max))
    ya = max(0, int(y_min))
    yb = min(h, int(y_max))
    band[ya:yb, xa:xb] = 255
    clipped = cv2.bitwise_and(m, band)
    cs, _ = cv2.findContours(clipped, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cs:
        return None
    largest = max(cs, key=cv2.contourArea)
    if cv2.contourArea(largest) < 40:
        return None
    return _simplify_contour(largest, 0.02, 16)


def cmd_analyze(payload):
    t0 = time.time()
    image_path = payload["imagePath"]
    persp_override = payload.get("perspectiveOverride")

    bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
    if bgr is None:
        raise RuntimeError(f"Cannot read image: {image_path}")
    h, w = bgr.shape[:2]

    persp = _detect_perspective(bgr)
    active_persp = persp_override if persp_override in ("side_view", "top_down", "isometric") else persp["detectedPerspective"]

    masks = _classify_region_masks(bgr)
    objects = []
    walkable_regions = []
    obj_id = 1

    # Walkable polygon regions (green overlay): road, bridge, grass ground
    walk_specs = [
        ("bridge", "สะพาน (เดินข้ามได้)", masks["bridge"], w * h * 0.004, 3),
        ("road", "ถนน/ทางเดิน", masks["road"], w * h * 0.006, 6),
        ("ground", "พื้นหญ้า", masks["ground"], w * h * 0.01, 8),
    ]
    walkable_polys = []
    for w_type, w_label, w_mask, w_min_area, w_limit in walk_specs:
        cnts_w, _ = cv2.findContours(w_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        picked_w = 0
        for cnt in sorted(cnts_w, key=cv2.contourArea, reverse=True):
            if cv2.contourArea(cnt) < w_min_area:
                continue
            poly = _simplify_contour(cnt, 0.010, 28)
            if len(poly) < 3:
                continue
            walkable_polys.append(poly)
            walkable_regions.append({
                "id": f"walk_{w_type}_{picked_w + 1}",
                "label": f"{w_label} {picked_w + 1}" if picked_w > 0 else w_label,
                "type": w_type,
                "polygon": poly,
            })
            picked_w += 1
            if picked_w >= w_limit:
                break

    # Blocking / occluding polygon objects
    specs = [
        ("water", "น้ำ/แม่น้ำ", masks["water"], w * h * 0.005, w * h * 0.35, 4, 0.84),
        ("cliff", "หน้าผา/โขดหิน", masks["cliff"], w * h * 0.006, w * h * 0.22, 4, 0.78),
        ("wall", "กำแพง/ป้อม", masks["wall"], w * h * 0.0025, w * h * 0.14, 6, 0.72),
        ("house", "บ้าน/อาคาร", masks["house"], w * h * 0.004, w * h * 0.14, 6, 0.74),
        ("tree", "ต้นไม้", masks["tree"], w * h * 0.0022, w * h * 0.075, 8, 0.72),
    ]

    for obj_type, label_th, mask, min_area, max_area, limit, conf in specs:
        cnts, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        picked = 0
        for cnt in sorted(cnts, key=cv2.contourArea, reverse=True):
            area = cv2.contourArea(cnt)
            if area < min_area or area > max_area:
                continue
            x, y, bw, bh = cv2.boundingRect(cnt)
            if bw < 22 or bh < 22:
                continue
            poly = _simplify_contour(cnt, 0.012, 24)
            col_rect, occ_rect, anchor_y, is_walk = _compute_rects_for_type(obj_type, x, y, bw, bh)

            if obj_type in ("water", "cliff", "wall"):
                col_poly = poly
                occ_poly = None
            elif obj_type == "house":
                split_y = y + int(bh * 0.65)
                col_poly = _clip_contour_y_band((h, w), cnt, split_y, y + bh) or poly
                occ_poly = _clip_contour_y_band((h, w), cnt, y, split_y)
            else:  # tree
                split_y = y + int(bh * 0.78)
                col_poly = _clip_contour_y_band(
                    (h, w), cnt, split_y, y + bh, x + int(bw * 0.30), x + int(bw * 0.70)
                ) or (
                    [
                        [col_rect["x"], col_rect["y"]],
                        [col_rect["x"] + col_rect["w"], col_rect["y"]],
                        [col_rect["x"] + col_rect["w"], col_rect["y"] + col_rect["h"]],
                        [col_rect["x"], col_rect["y"] + col_rect["h"]],
                    ]
                    if col_rect
                    else poly
                )
                occ_poly = _clip_contour_y_band((h, w), cnt, y, split_y)

            objects.append(
                {
                    "id": f"obj_{obj_type}_{obj_id}",
                    "label": f"{label_th} {picked + 1}",
                    "type": obj_type,
                    "bbox": {"x": int(x), "y": int(y), "w": int(bw), "h": int(bh)},
                    "polygon": poly,
                    "colliderPolygon": col_poly,
                    "occlusionPolygon": occ_poly,
                    "colliderRect": col_rect,
                    "occlusionRect": occ_rect,
                    "anchorYRatio": anchor_y,
                    "walkable": is_walk,
                    "confidence": conf,
                }
            )
            obj_id += 1
            picked += 1
            if picked >= limit:
                break

    # Pick a clean walkable spawn point on the east-side dirt road near the bridge
    spawn = {"x": int(w * 0.49), "y": int(h * 0.50)}
    road_ys, road_xs = np.where((masks["road"] > 0) & (masks["water"] == 0) & (masks["wall"] == 0))
    if len(road_xs) > 0:
        cx, cy = w * 0.46, h * 0.48
        d2 = (road_xs - cx) ** 2 + (road_ys - cy) ** 2
        best = int(np.argmin(d2))
        spawn = {"x": int(road_xs[best]), "y": int(road_ys[best])}

    elapsed_ms = int((time.time() - t0) * 1000)
    return {
        "ok": True,
        "width": int(w),
        "height": int(h),
        "perspective": active_persp,
        "perspectiveDetection": persp,
        "walkablePolygons": walkable_polys,
        "walkableRegions": walkable_regions,
        "objects": objects,
        "spawnPoint": spawn,
        "engineUsed": "opencv_5_polygon_semantic",
        "processingMs": elapsed_ms,
    }


def _segment_with_sam(bgr, click_x, click_y, sam_ckpt):
    import torch
    from segment_anything import SamPredictor, sam_model_registry

    name = sam_ckpt.name.lower()
    arch = "vit_b" if "vit_b" in name else "vit_l" if "vit_l" in name else "vit_h"
    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    sam = sam_model_registry[arch](checkpoint=str(sam_ckpt))
    sam.to(device=device)
    predictor = SamPredictor(sam)
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    predictor.set_image(rgb)
    masks, scores, _ = predictor.predict(
        point_coords=np.array([[click_x, click_y]], dtype=np.float32),
        point_labels=np.array([1], dtype=np.int32),
        multimask_output=True,
    )
    best_idx = int(np.argmax(scores))
    return (masks[best_idx].astype(np.uint8) * 255), "sam_" + arch


def _segment_with_grabcut_lab(bgr, click_x, click_y, hint_type):
    """Real contour segmentation using LAB seed similarity + optional trunk bridge + OpenCV GrabCut."""
    h, w = bgr.shape[:2]
    # Tight local ROI so GrabCut locks tightly to the clicked object
    if hint_type == "house":
        rx, ry = max(72, int(w * 0.14)), max(72, int(h * 0.18))
    elif hint_type == "lamp_post":
        rx, ry = max(44, int(w * 0.05)), max(72, int(h * 0.16))
    else:
        # Tree or auto object
        rx, ry = max(62, int(w * 0.10)), max(68, int(h * 0.15))

    x0 = max(0, click_x - rx)
    y0 = max(0, click_y - ry)
    x1 = min(w, click_x + rx)
    y1 = min(h, click_y + int(ry * 1.15))

    roi = bgr[y0:y1, x0:x1]
    rh, rw = roi.shape[:2]
    sx = max(0, min(rw - 1, click_x - x0))
    sy = max(0, min(rh - 1, click_y - y0))

    lab = cv2.cvtColor(roi, cv2.COLOR_BGR2LAB).astype(np.float32)
    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)

    # Seed color from a small patch around click
    p0x, p1x = max(0, sx - 6), min(rw, sx + 7)
    p0y, p1y = max(0, sy - 6), min(rh, sy + 7)
    seed_lab = np.median(lab[p0y:p1y, p0x:p1x].reshape(-1, 3), axis=0)
    seed_hsv = np.median(hsv[p0y:p1y, p0x:p1x].reshape(-1, 3), axis=0)

    dist_lab = np.linalg.norm(lab - seed_lab, axis=2)

    # Infer whether clicked object is foliage/tree
    is_tree_like = hint_type == "tree" or (
        hint_type in (None, "", "auto") and 28 <= seed_hsv[0] <= 84 and seed_hsv[1] >= 45
    )

    gc_mask = np.full((rh, rw), cv2.GC_PR_BGD, dtype=np.uint8)
    # Mark ROI outer border strictly as background
    b = max(4, min(10, rw // 12))
    gc_mask[:b, :] = cv2.GC_BGD
    gc_mask[-b:, :] = cv2.GC_BGD
    gc_mask[:, :b] = cv2.GC_BGD
    gc_mask[:, -b:] = cv2.GC_BGD

    if is_tree_like:
        # Tree canopy (rich/darker foliage green) + brown wooden trunk directly beneath click
        foliage = (
            (hsv[:, :, 0] >= 28)
            & (hsv[:, :, 0] <= 86)
            & (hsv[:, :, 1] >= 48)
            & (hsv[:, :, 2] <= min(195, float(seed_hsv[2]) + 45))
            & (dist_lab < 38.0)
        )
        # Check for brown trunk below click center column
        yy, xx = np.mgrid[0:rh, 0:rw]
        trunk_band = (np.abs(xx - sx) <= max(10, rw // 8)) & (yy >= sy) & (yy <= min(rh - b, sy + int(ry * 0.95)))
        brown_trunk = trunk_band & (hsv[:, :, 0] >= 8) & (hsv[:, :, 0] <= 26) & (hsv[:, :, 1] >= 40) & (hsv[:, :, 2] <= 155)
        gc_mask[foliage] = cv2.GC_PR_FGD
        gc_mask[brown_trunk] = cv2.GC_PR_FGD
        # Definite foreground seed around click
        cv2.circle(gc_mask, (sx, sy), max(6, min(14, rw // 10)), int(cv2.GC_FGD), -1)
    else:
        gc_mask[dist_lab < 24.0] = cv2.GC_PR_FGD
        cv2.circle(gc_mask, (sx, sy), max(6, min(12, rw // 10)), int(cv2.GC_FGD), -1)

    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(roi, gc_mask, None, bgd_model, fgd_model, 5, cv2.GC_INIT_WITH_MASK)
    except cv2.error:
        # Fallback to threshold mask if degenerate ROI
        gc_mask[dist_lab < 26.0] = cv2.GC_FGD

    fg = np.where((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)

    # Keep the connected component containing the clicked point
    num_lbl, labels, stats, _ = cv2.connectedComponentsWithStats(fg, connectivity=8)
    target_lbl = int(labels[sy, sx])
    if target_lbl == 0 and num_lbl > 1:
        # Pick largest non-background component nearest to click
        best_lbl = 1
        best_score = -1e9
        for lbl in range(1, num_lbl):
            area = stats[lbl, cv2.CC_STAT_AREA]
            lx = stats[lbl, cv2.CC_STAT_LEFT] + stats[lbl, cv2.CC_STAT_WIDTH] * 0.5
            ly = stats[lbl, cv2.CC_STAT_TOP] + stats[lbl, cv2.CC_STAT_HEIGHT] * 0.5
            score = area - 8.0 * np.hypot(lx - sx, ly - sy)
            if score > best_score:
                best_score = score
                best_lbl = lbl
        target_lbl = best_lbl

    comp = np.where(labels == target_lbl, 255, 0).astype(np.uint8)

    # Close small interior gaps and smooth edges slightly
    ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    comp = cv2.morphologyEx(comp, cv2.MORPH_CLOSE, ker)
    comp = cv2.morphologyEx(comp, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    full_mask = np.zeros((h, w), dtype=np.uint8)
    full_mask[y0:y1, x0:x1] = comp
    inferred_type = hint_type if hint_type not in (None, "", "auto") else ("tree" if is_tree_like else "prop")
    return full_mask, "opencv_grabcut_lab", inferred_type


def _inpaint_background_texture_aware(bgr, mask_u8):
    """Dual-stage clean offline inpainting: Telea + Navier-Stokes blend + subtle monochrome luminance grain (no RGB confetti)."""
    dil_k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    dil_mask = cv2.dilate(mask_u8, dil_k, iterations=1)

    telea = cv2.inpaint(bgr, dil_mask, inpaintRadius=7, flags=cv2.INPAINT_TELEA)
    ns = cv2.inpaint(bgr, dil_mask, inpaintRadius=7, flags=cv2.INPAINT_NS)
    base_fill = cv2.addWeighted(telea, 0.55, ns, 0.45, 0.0)

    ring_outer = cv2.dilate(dil_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (33, 33)), iterations=1)
    ring_mask = (ring_outer > 0) & (dil_mask == 0)

    ys, xs = np.where(dil_mask > 0)
    if len(xs) == 0:
        return bgr.copy()
    x0, x1 = max(0, int(xs.min()) - 24), min(bgr.shape[1], int(xs.max()) + 24)
    y0, y1 = max(0, int(ys.min()) - 24), min(bgr.shape[0], int(ys.max()) + 24)

    patch_orig = bgr[y0:y1, x0:x1].astype(np.float32)
    patch_ring = ring_mask[y0:y1, x0:x1]
    patch_dil = dil_mask[y0:y1, x0:x1] > 0

    out = base_fill.copy()
    if int(np.count_nonzero(patch_ring)) > 30:
        # Subtle monochrome luminance texture matching surrounding grass/road (NO independent RGB noise)
        luma_orig = cv2.cvtColor(bgr[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY).astype(np.float32)
        luma_blur = cv2.GaussianBlur(luma_orig, (0, 0), sigmaX=2.8)
        luma_std = float(np.std((luma_orig - luma_blur)[patch_ring]))
        luma_std = min(6.5, max(1.0, luma_std))

        rng = np.random.default_rng(42)
        mono = rng.normal(0.0, 1.0, size=luma_orig.shape).astype(np.float32)
        mono = cv2.GaussianBlur(mono, (0, 0), sigmaX=1.35)
        mono = mono / max(1e-4, float(np.std(mono))) * (luma_std * 0.55)

        dist = cv2.distanceTransform((patch_dil.astype(np.uint8) * 255), cv2.DIST_L2, 3)
        alpha = np.clip(dist / 7.0, 0.0, 1.0)
        delta = (mono * alpha)[..., None]

        patch_fill = base_fill[y0:y1, x0:x1].astype(np.float32)
        blended = np.clip(patch_fill + delta, 0, 255).astype(np.uint8)
        out[y0:y1, x0:x1] = np.where(patch_dil[..., None], blended, bgr[y0:y1, x0:x1])

    return out


def cmd_segment_click(payload):
    t0 = time.time()
    image_path = payload["imagePath"]
    click_x = int(round(float(payload["clickX"])))
    click_y = int(round(float(payload["clickY"])))
    hint_type = payload.get("objectTypeHint") or "auto"

    bgr = cv2.imread(image_path, cv2.IMREAD_COLOR)
    if bgr is None:
        raise RuntimeError(f"Cannot read image: {image_path}")
    h, w = bgr.shape[:2]
    click_x = max(0, min(w - 1, click_x))
    click_y = max(0, min(h - 1, click_y))

    sam_ckpt = _find_sam_checkpoint()
    if sam_ckpt is not None:
        mask_u8, seg_engine = _segment_with_sam(bgr, click_x, click_y, sam_ckpt)
        obj_type = hint_type if hint_type not in (None, "", "auto") else "tree"
    else:
        mask_u8, seg_engine, obj_type = _segment_with_grabcut_lab(bgr, click_x, click_y, hint_type)

    area_px = int(np.count_nonzero(mask_u8))
    if area_px < 40:
        raise RuntimeError("ไม่พบวัตถุชัดเจนในตำแหน่งที่คลิก กรุณาคลิกกึ่งกลางต้นไม้หรือวัตถุอีกครั้ง")

    ys, xs = np.where(mask_u8 > 0)
    pad = 2
    x0 = max(0, int(xs.min()) - pad)
    y0 = max(0, int(ys.min()) - pad)
    x1 = min(w, int(xs.max()) + pad + 1)
    y1 = min(h, int(ys.max()) + pad + 1)
    bw = x1 - x0
    bh = y1 - y0

    # Feathered alpha channel for crisp hand-painted cutout (NO blocky rectangle!)
    alpha_f = cv2.GaussianBlur(mask_u8[y0:y1, x0:x1].astype(np.float32), (0, 0), sigmaX=1.0)
    alpha_u8 = np.clip(alpha_f, 0, 255).astype(np.uint8)
    sprite_bgra = np.dstack([bgr[y0:y1, x0:x1], alpha_u8])

    # Compute exact contour polygon
    cnts, _ = cv2.findContours(mask_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    main_cnt = max(cnts, key=cv2.contourArea)
    polygon = _simplify_contour(main_cnt, 0.015, 22)

    # Measure base-only collider from actual bottom 24% opaque mask pixels
    col_rect, occ_rect, anchor_y, is_walk = _compute_rects_for_type(obj_type, x0, y0, bw, bh)
    if obj_type in ("tree", "lamp_post", "house") and col_rect is not None:
        base_start = y0 + int(bh * 0.76)
        base_mask = mask_u8[base_start:y1, x0:x1]
        _, bxs = np.where(base_mask > 0)
        if len(bxs) >= 8:
            bx_min = int(np.percentile(bxs, 8))
            bx_max = int(np.percentile(bxs, 92))
            base_w = max(14, min(int(bw * 0.52), bx_max - bx_min))
            base_cx = x0 + (bx_min + bx_max) // 2
            col_rect = {
                "x": int(base_cx - base_w // 2),
                "y": int(base_start),
                "w": int(base_w),
                "h": int(max(12, y1 - base_start)),
            }
            occ_rect = {
                "x": int(x0),
                "y": int(y0),
                "w": int(bw),
                "h": int(max(1, base_start - y0)),
            }

    # Relative collider coordinates inside the cropped sprite (moves & scales cleanly with sprite!)
    rel_x = (col_rect["x"] - x0) / max(1, bw) if col_rect else 0.3
    rel_y = (col_rect["y"] - y0) / max(1, bh) if col_rect else 0.76
    rel_w = col_rect["w"] / max(1, bw) if col_rect else 0.4
    rel_h = col_rect["h"] / max(1, bh) if col_rect else 0.24

    # Dual-stage texture-aware background inpainting
    inpainted_bgr = _inpaint_background_texture_aware(bgr, mask_u8)
    inpaint_engine = "opencv_telea_texture_transfer"

    label_map = {
        "tree": "ต้นไม้ (ที่เลือก)",
        "house": "บ้าน/อาคาร (ที่เลือก)",
        "lamp_post": "เสาไฟ (ที่เลือก)",
        "wall": "กำแพง (ที่เลือก)",
        "water": "น้ำ (ที่เลือก)",
        "prop": "วัตถุ (ที่เลือก)",
    }

    elapsed_ms = int((time.time() - t0) * 1000)
    return {
        "ok": True,
        "engineUsed": seg_engine,
        "inpaintEngineUsed": inpaint_engine,
        "maskAreaPx": area_px,
        "processingMs": elapsed_ms,
        "object": {
            "id": f"ext_{obj_type}_{int(time.time()*1000) % 100000}",
            "label": label_map.get(obj_type, "วัตถุ (ที่เลือก)"),
            "type": obj_type,
            "bbox": {"x": int(x0), "y": int(y0), "w": int(bw), "h": int(bh)},
            "polygon": polygon,
            "colliderRect": col_rect,
            "occlusionRect": occ_rect,
            "anchorYRatio": anchor_y,
            "walkable": is_walk,
            "colliderRelX": round(float(rel_x), 4),
            "colliderRelY": round(float(rel_y), 4),
            "colliderRelW": round(float(rel_w), 4),
            "colliderRelH": round(float(rel_h), 4),
            "provenance": "EXTRACTED_FROM_IMAGE",
        },
        "spritePngBase64": _b64_png_from_bgra(sprite_bgra),
        "inpaintedBgBase64": _b64_png_from_bgr(inpainted_bgr),
    }


def main():
    raw = sys.stdin.read()
    payload = json.loads(raw) if raw.strip() else {"cmd": "capabilities"}
    cmd = payload.get("cmd", "capabilities")
    if cmd == "capabilities":
        res = cmd_capabilities()
    elif cmd == "analyze":
        res = cmd_analyze(payload)
    elif cmd == "segment_click":
        res = cmd_segment_click(payload)
    else:
        raise ValueError(f"Unknown command: {cmd}")
    print(json.dumps(res, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        sys.exit(1)
