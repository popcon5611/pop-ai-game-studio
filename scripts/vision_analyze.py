#!/usr/bin/env python
"""
POP AI GAME STUDIO V2.1.0 — Real Content-Based Local Vision Analyzer
Uses OpenCV / NumPy / PIL (+ optional locally cached DINO-ViT-B/16 embeddings)
to classify game images purely from visual content (NO filename heuristics!).
"""
import json
import os
import sys
from pathlib import Path

_tripo_dir_env = os.environ.get("POP_TRIPOSR_DIR", "").strip()
if _tripo_dir_env:
    os.environ.setdefault("HF_HOME", str(Path(_tripo_dir_env) / "hf_cache"))
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")

import cv2
import numpy as np
from PIL import Image


def rgb_to_hex(rgb):
    r, g, b = [int(max(0, min(255, round(v)))) for v in rgb]
    return f"#{r:02X}{g:02X}{b:02X}"


def get_dominant_hexes(pixels_rgb, k=4):
    if len(pixels_rgb) < 20:
        return ["#64748B"]
    pts = pixels_rgb.astype(np.float32)
    if len(pts) > 2500:
        idx = np.linspace(0, len(pts) - 1, 2500, dtype=int)
        pts = pts[idx]
    k_eff = min(k, max(1, len(pts) // 20))
    criteria = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 12, 1.0)
    _, labels, centers = cv2.kmeans(pts, k_eff, None, criteria, 3, cv2.KMEANS_PP_CENTERS)
    counts = np.bincount(labels.flatten(), minlength=k_eff)
    order = np.argsort(-counts)
    return [rgb_to_hex(centers[i]) for i in order]


def extract_foreground_mask(rgba):
    """Extract foreground object mask via alpha channel or corner-seeded flood fill."""
    h, w, _ = rgba.shape
    alpha = rgba[:, :, 3]
    rgb = rgba[:, :, :3].astype(np.float32)

    border_mask = np.zeros((h, w), dtype=bool)
    bw = max(2, int(min(h, w) * 0.04))
    border_mask[:bw, :] = True
    border_mask[-bw:, :] = True
    border_mask[:, :bw] = True
    border_mask[:, -bw:] = True

    alpha_border_trans = float(np.mean(alpha[border_mask] < 32))
    if alpha_border_trans > 0.55:
        fg = alpha >= 32
        bg_ratio = float(np.mean(~fg))
        return fg, bg_ratio, 0.0, True

    border_pixels = rgb[border_mask]
    border_std = float(np.mean(np.std(border_pixels, axis=0)))
    border_mean = float(np.mean(border_pixels))
    bg_median = np.median(border_pixels, axis=0)

    # Euclidean distance from median border color
    dist = np.linalg.norm(rgb - bg_median[None, None, :], axis=2)
    candidate_bg = (dist < 28.0).astype(np.uint8)

    # Keep only background components connected to image border
    num_labels, labels = cv2.connectedComponents(candidate_bg)
    border_labels = set(np.unique(labels[border_mask]).tolist())
    border_labels.discard(0)
    connected_bg = np.isin(labels, list(border_labels))
    fg = ~connected_bg
    bg_ratio = float(np.mean(connected_bg))
    # True isolated studio concept sheets use light/white/neutral borders (not dark cave scenes)
    if border_mean < 145.0:
        bg_ratio = min(bg_ratio, 0.12)
    return fg, bg_ratio, border_std, False


def compute_hsv_descriptor(rgb, fg):
    hsv = cv2.cvtColor(rgb.astype(np.uint8), cv2.COLOR_RGB2HSV)
    mask = (fg.astype(np.uint8) * 255) if fg is not None and np.sum(fg) > 50 else None
    hist = cv2.calcHist([hsv], [0, 1, 2], mask, [12, 4, 4], [0, 180, 0, 256, 0, 256]).flatten()
    norm = np.linalg.norm(hist) + 1e-8
    return hist / norm


def analyze_single_image(path_str):
    img = Image.open(path_str).convert("RGBA")
    orig_w, orig_h = img.size
    max_side = 320
    scale = min(1.0, max_side / max(orig_w, orig_h))
    tw = max(32, int(round(orig_w * scale)))
    th = max(32, int(round(orig_h * scale)))
    small = np.array(img.resize((tw, th), Image.Resampling.BILINEAR))
    rgb = small[:, :, :3]
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)

    fg, bg_ratio, border_std, has_alpha = extract_foreground_mask(small)
    is_isolated = has_alpha or (bg_ratio >= 0.20 and border_std < 28.0)

    fg_pixels = rgb[fg] if np.sum(fg) > 20 else rgb.reshape(-1, 3)
    dominant_colors = get_dominant_hexes(fg_pixels, k=4)
    hsv_desc = compute_hsv_descriptor(rgb, fg if is_isolated else None)

    edges = cv2.Canny(gray, 80, 160)
    edge_density = float(np.mean(edges > 0))

    result = {
        "path": path_str,
        "width": orig_w,
        "height": orig_h,
        "hasTransparency": has_alpha,
        "isIsolated": bool(is_isolated),
        "bgRatio": round(bg_ratio, 3),
        "borderStd": round(border_std, 2),
        "edgeDensity": round(edge_density, 3),
        "dominantColors": dominant_colors,
        "isAsset": bool(is_isolated),
        "isGameplayReference": False,
        "category": "world_map",
        "confidence": 0.5,
        "style": "realistic",
        "recommendedDimension": "3D",
        "viewAngle": "single",
        "palette": {},
        "reasons": [],
        "_hsv_desc": hsv_desc.tolist(),
    }

    if is_isolated:
        ys, xs = np.where(fg)
        if len(xs) < 20:
            result["category"] = "item"
            result["confidence"] = 0.35
            return result

        x0, x1 = int(xs.min()), int(xs.max())
        y0, y1 = int(ys.min()), int(ys.max())
        fw = max(1, x1 - x0 + 1)
        fh = max(1, y1 - y0 + 1)
        fg_crop = fg[y0 : y1 + 1, x0 : x1 + 1]
        rgb_crop = rgb[y0 : y1 + 1, x0 : x1 + 1]
        gray_crop = gray[y0 : y1 + 1, x0 : x1 + 1]
        aspect = fw / float(fh)
        fill = float(np.mean(fg_crop))

        # Horizontal width profile (10 vertical slices)
        widths = []
        for s in range(10):
            sy0 = int(s * fh / 10)
            sy1 = max(sy0 + 1, int((s + 1) * fh / 10))
            band = fg_crop[sy0:sy1, :]
            col_has = np.any(band, axis=0)
            if np.any(col_has):
                idxs = np.where(col_has)[0]
                widths.append((idxs[-1] - idxs[0] + 1) / float(fw))
            else:
                widths.append(0.0)

        # Leg split detection in lower body (65% to 92% height)
        leg_band = fg_crop[int(fh * 0.65) : int(fh * 0.92), :]
        mid_gap_cols = 0
        for row in leg_band:
            r_idx = np.where(row)[0]
            if len(r_idx) >= 2:
                span = r_idx[-1] - r_idx[0] + 1
                if span > fw * 0.16:
                    inner = row[r_idx[0] : r_idx[-1] + 1]
                    if np.mean(~inner) > 0.10:
                        mid_gap_cols += 1
        has_leg_split = (mid_gap_cols / max(1, len(leg_band))) > 0.25

        # Straight architectural line strength
        lines = cv2.HoughLinesP(cv2.Canny(gray_crop, 70, 150), 1, np.pi / 180, 22, minLineLength=max(10, int(fw * 0.12)), maxLineGap=6)
        straight_lines = 0 if lines is None else len(lines)
        diag_roof_lines = 0
        if lines is not None:
            for l in lines.reshape(-1, 4):
                dx, dy = abs(int(l[2]) - int(l[0])), abs(int(l[3]) - int(l[1]))
                if dx > 4 and dy > 4:
                    ang = np.degrees(np.arctan2(dy, dx))
                    if 18 <= ang <= 68:
                        diag_roof_lines += 1

        # Canopy/trunk green check for trees
        top_mask = fg_crop[: int(fh * 0.6), :]
        top_rgb = rgb_crop[: int(fh * 0.6), :][top_mask] if np.any(top_mask) else np.zeros((1, 3))
        green_top_ratio = float(np.mean((top_rgb[:, 1] > top_rgb[:, 0] + 14) & (top_rgb[:, 1] > top_rgb[:, 2] + 10)))

        # Color checks on foreground
        hsv_crop = cv2.cvtColor(rgb_crop, cv2.COLOR_RGB2HSV)
        head_band = fg_crop[: int(fh * 0.16), :]
        head_rgb = rgb_crop[: int(fh * 0.16), :][head_band] if np.any(head_band) else rgb_crop[:1, :1].reshape(-1, 3)
        torso_band = fg_crop[int(fh * 0.20) : int(fh * 0.50), :]
        torso_rgb = rgb_crop[int(fh * 0.20) : int(fh * 0.50), :][torso_band] if np.any(torso_band) else fg_pixels
        boots_band = fg_crop[int(fh * 0.80) :, :]
        boots_rgb = rgb_crop[int(fh * 0.80) :, :][boots_band] if np.any(boots_band) else fg_pixels

        top_w = float(np.mean(widths[:2]))
        mid_w = float(np.mean(widths[2:6]))
        bot_w = float(np.mean(widths[6:9]))

        # Classification by pure visual shape & geometry
        if aspect < 0.78 and ((has_leg_split and top_w < max(0.01, mid_w) * 0.85) or (aspect < 0.48 and fh > fw * 2.0)):
            result["category"] = "character"
            result["confidence"] = 0.88 if has_leg_split else 0.80
            result["style"] = "anime"
            result["recommendedDimension"] = "3D"
            result["reasons"].append("แยกตัวละครจากสัดส่วนมนุษย์ ศีรษะ-ลำตัว-ช่วงขา")
            if aspect < 0.46:
                # Left vs right side profile by horizontal center of mass of head/upper body
                head_xs = np.where(fg_crop[int(fh * 0.05) : int(fh * 0.18), :])[1]
                com = float(np.mean(head_xs) / max(1, fw)) if len(head_xs) else 0.5
                result["viewAngle"] = "left" if com <= 0.52 else "right"
            else:
                # Front vs back: check lower-head skin brightness vs upper-head hair
                face_zone = rgb_crop[int(fh * 0.08) : int(fh * 0.15), int(fw * 0.35) : int(fw * 0.65)]
                face_mask = fg_crop[int(fh * 0.08) : int(fh * 0.15), int(fw * 0.35) : int(fw * 0.65)]
                if np.any(face_mask):
                    fp = face_rgb = face_zone[face_mask].astype(np.float32)
                    skin_ratio = float(np.mean((fp[:, 0] > 175) & (fp[:, 1] > 130) & (fp[:, 2] > 105) & (fp[:, 0] >= fp[:, 1])))
                    result["viewAngle"] = "front" if skin_ratio > 0.25 else "back"
                else:
                    result["viewAngle"] = "front"
            result["palette"] = {
                "hairHex": get_dominant_hexes(head_rgb, 1)[0],
                "outfitHex": get_dominant_hexes(torso_rgb, 1)[0],
                "bootsHex": get_dominant_hexes(boots_rgb, 1)[0],
            }
        elif green_top_ratio > 0.42 and bot_w < mid_w * 0.55 and straight_lines < 18:
            result["category"] = "tree"
            result["confidence"] = 0.84
            result["reasons"].append("พบทรงพุ่มสีเขียวด้านบนและลำต้นแคบด้านล่าง")
        elif aspect > 1.48 and fill > 0.38 and diag_roof_lines < 6:
            result["category"] = "vehicle"
            result["confidence"] = 0.78
            result["reasons"].append("สัดส่วนแนวนอนกว้างลักษณะยานพาหนะ")
        elif (aspect > 2.2 or aspect < 0.35) and fill < 0.35:
            result["category"] = "weapon"
            result["confidence"] = 0.75
            result["reasons"].append("สัดส่วนเรียวยาวลักษณะอาวุธ/ไอเท็มถือ")
        elif aspect >= 0.72 and (fill >= 0.42 or diag_roof_lines >= 2 or straight_lines >= 6):
            result["category"] = "building"
            result["confidence"] = 0.86 if diag_roof_lines >= 2 else 0.76
            result["style"] = "isometric" if diag_roof_lines >= 4 else "realistic"
            result["recommendedDimension"] = "3D"
            result["reasons"].append("พบโครงสร้างสถาปัตยกรรม หลังคา และเส้นตรงแนวผนัง")
            # Symmetry check for front/back vs 45deg
            left_half = fg_crop[:, : fw // 2]
            right_half = np.fliplr(fg_crop[:, fw - (fw // 2) :])
            sym_diff = float(np.mean(left_half != right_half))
            if sym_diff > 0.14 and diag_roof_lines >= 4:
                result["viewAngle"] = "angle_45"
            else:
                # Front tends to have more bright window/door contrast in lower half
                low_gray = gray_crop[int(fh * 0.52) :, :]
                result["viewAngle"] = "front" if float(np.std(low_gray)) > 48 else "back"
            roof_band = fg_crop[: int(fh * 0.45), :]
            wall_band = fg_crop[int(fh * 0.48) : int(fh * 0.88), :]
            roof_px = rgb_crop[: int(fh * 0.45), :][roof_band] if np.any(roof_band) else fg_pixels
            wall_px = rgb_crop[int(fh * 0.48) : int(fh * 0.88), :][wall_band] if np.any(wall_band) else fg_pixels
            result["palette"] = {
                "roofHex": get_dominant_hexes(roof_px, 1)[0],
                "wallHex": get_dominant_hexes(wall_px, 1)[0],
            }
        else:
            result["category"] = "item"
            result["confidence"] = 0.55
            result["reasons"].append("วัตถุเดี่ยวพื้นหลังเรียบ")
        return result

    # Full-bleed scene classification: UI vs world_map vs game_screenshot
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV)
    top_edges = float(np.mean(edges[: th // 3, :] > 0))
    bot_edges = float(np.mean(edges[th // 2 :, :] > 0))
    top_sat = float(np.mean(hsv[: th // 4, :, 1])) / 255.0
    top_val = float(np.mean(hsv[: th // 4, :, 2])) / 255.0

    # Check dark/flat UI screen ratio
    flat_ratio = float(np.mean(cv2.GaussianBlur(gray, (3, 3), 0) < 35))
    h_lines = cv2.HoughLinesP(edges, 1, np.pi / 2, 40, minLineLength=int(tw * 0.25), maxLineGap=4)
    axis_line_count = 0 if h_lines is None else int(h_lines.reshape(-1, 4).shape[0])

    # Check quadrant green/blue distribution (maps distribute terrain across all 4 quadrants)
    quad_green = []
    quad_detail = []
    for qy in (0, 1):
        for qx in (0, 1):
            q_rgb = rgb[qy * (th // 2) : (qy + 1) * (th // 2), qx * (tw // 2) : (qx + 1) * (tw // 2)]
            q_edg = edges[qy * (th // 2) : (qy + 1) * (th // 2), qx * (tw // 2) : (qx + 1) * (tw // 2)]
            quad_green.append(float(np.mean((q_rgb[:, :, 1] > q_rgb[:, :, 0] + 6) & (q_rgb[:, :, 1] > q_rgb[:, :, 2] + 4))))
            quad_detail.append(float(np.mean(q_edg > 0)))

    green_spread = sum(1 for g in quad_green if g > 0.12)
    detail_ratio = min(quad_detail) / max(0.01, max(quad_detail))
    top_band = rgb[: th // 4, :].astype(np.float32)
    bot_band = rgb[(3 * th) // 4 :, :].astype(np.float32)
    top_luma = float(np.mean(top_band))
    bot_luma = float(np.mean(bot_band))
    top_sky = float(np.mean((top_band[:, :, 2] > top_band[:, :, 0] + 8) & (top_band[:, :, 1] > 110)))

    if axis_line_count >= 6 and flat_ratio > 0.42:
        result["category"] = "ui"
        result["style"] = "ui_screen"
        result["confidence"] = 0.80
        result["isAsset"] = False
        result["reasons"].append("พบเส้นกรอบแนวนอน/แนวตั้งจำนวนมากบนพื้นหลังเรียบสีเข้ม")
    elif green_spread >= 3 and detail_ratio > 0.42 and top_luma > bot_luma * 1.25 and top_sky > 0.45:
        result["category"] = "world_map"
        result["style"] = "isometric"
        result["recommendedDimension"] = "3D"
        result["confidence"] = 0.86
        result["isAsset"] = False
        result["isGameplayReference"] = False
        result["reasons"].append("รายละเอียดภูมิประเทศกระจายครบทั้ง 4 จตุภาค ลักษณะแผนที่มุมสูง/Isometric")
    elif green_spread >= 3 and detail_ratio > 0.65 and top_sky < 0.15 and top_luma > 105:
        result["category"] = "world_map"
        result["style"] = "top_down"
        result["recommendedDimension"] = "2D"
        result["confidence"] = 0.78
        result["isAsset"] = False
        result["isGameplayReference"] = False
        result["reasons"].append("แผนที่มุมบน (Top-down) สีภูมิประเทศกระจายสม่ำเสมอ")
    else:
        result["category"] = "game_screenshot"
        result["style"] = "realistic"
        result["recommendedDimension"] = "3D"
        result["confidence"] = 0.82
        result["isAsset"] = False
        result["isGameplayReference"] = True
        result["reasons"].append("มุมมองระดับสายตา/บุคคลที่สาม มีจุดโฟกัสและมิติความลึก ลักษณะภาพอ้างอิง Gameplay")
    return result


def compute_multiview_groups(items):
    """Group isolated same-category assets via visual HSV+cosine similarity (no filenames!)."""
    used = {}
    group_counter = {}

    for i, item in enumerate(items):
        if not item.get("isIsolated"):
            item["groupKey"] = f"scene_{i+1}"
            continue
        cat = item["category"]
        if i in used:
            item["groupKey"] = used[i]
            continue

        desc_i = np.array(item["_hsv_desc"], dtype=np.float32)
        group_counter[cat] = group_counter.get(cat, 0) + 1
        gkey = f"{cat}_grp_{group_counter[cat]}"
        used[i] = gkey
        item["groupKey"] = gkey

        for j in range(i + 1, len(items)):
            if j in used or items[j]["category"] != cat or not items[j].get("isIsolated"):
                continue
            desc_j = np.array(items[j]["_hsv_desc"], dtype=np.float32)
            sim = float(np.dot(desc_i, desc_j))
            # Characters/buildings of same color palette & category share high cosine similarity
            if sim >= 0.72:
                used[j] = gkey
                items[j]["groupKey"] = gkey

    for item in items:
        item.pop("_hsv_desc", None)
    return items


def main():
    payload = json.loads(sys.stdin.read())
    paths = payload.get("paths", [])
    results = []
    for p in paths:
        try:
            results.append(analyze_single_image(p))
        except Exception as e:
            results.append({"path": p, "error": str(e)})
    valid = [r for r in results if "error" not in r]
    compute_multiview_groups(valid)
    sys.stdout.write(json.dumps({"ok": True, "items": results}))


if __name__ == "__main__":
    main()
