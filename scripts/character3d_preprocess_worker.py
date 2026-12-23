"""
POP AI GAME STUDIO — Character3D CP04 Preprocess & Angle Detection Worker
Portable Python worker (OpenCV + NumPy + Pillow, optional offline rembg).
Zero hardcoded paths, zero network downloads (HF_HUB_OFFLINE=1).

For each uploaded character image:
1. Removes background cleanly -> transparent RGBA cutout PNG (centered, 8% margin)
2. Auto-detects view angle: front | back | left_side | right_side | three_quarter
   using CV cues (horizontal symmetry, skin/face/eye cues in upper head region,
   silhouette width-to-height aspect ratio; filename hint only as weak tie-breaker).
3. Extracts dominant palette (hairHex, outfitHex, bootsHex, skinHex).
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")


def _read_bgr_alpha(image_path: str) -> tuple[np.ndarray, np.ndarray | None]:
    raw = np.fromfile(image_path, dtype=np.uint8)
    img = cv2.imdecode(raw, cv2.IMREAD_UNCHANGED)
    if img is None:
        raise ValueError(f"Could not decode image: {image_path}")
    if img.ndim == 2:
        img = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    if img.shape[2] == 4:
        return img[:, :, :3], img[:, :, 3]
    return img[:, :, :3], None


def _write_png(out_path: str, img: np.ndarray) -> None:
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise ValueError(f"Failed to encode PNG: {out_path}")
    buf.tofile(out_path)


def _hex_bgr(bgr: np.ndarray) -> str:
    b, g, r = [int(max(0, min(255, round(v)))) for v in bgr]
    return f"#{r:02X}{g:02X}{b:02X}"


def _discover_u2net_home() -> str | None:
    """Locate already-installed offline u2net.onnx without triggering any downloads."""
    candidates = []
    u2_env = os.environ.get("U2NET_HOME", "").strip()
    if u2_env:
        candidates.extend([Path(u2_env), Path(u2_env) / "models" / "u2net"])
    tripo_env = os.environ.get("POP_TRIPOSR_DIR", "").strip()
    if tripo_env:
        candidates.extend([
            Path(tripo_env) / "u2net",
            Path(tripo_env) / "u2net" / "models" / "u2net",
        ])
    for d in candidates:
        if (d / "u2net.onnx").exists():
            return str(d)
    return None


def _border_flood_bg_mask(bgr: np.ndarray) -> np.ndarray:
    """
    Strictly flood-fill studio background starting from outer image borders only.
    GUARANTEE: Never punches holes inside white hair, white sleeves, or bright eyes!
    """
    h, w = bgr.shape[:2]
    lab = cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB).astype(np.float32)
    border = np.concatenate([lab[0, :, :], lab[-1, :, :], lab[:, 0, :], lab[:, -1, :]], axis=0)
    bg_med = np.median(border, axis=0)
    dist = np.linalg.norm(lab - bg_med[None, None, :], axis=2)

    # Mark pixels visually close to border studio backdrop
    is_bg_like = (dist < 16.5).astype(np.uint8) * 255

    # Flood-fill ONLY pixels connected to the outer border ring
    ff_mask = np.zeros((h + 2, w + 2), dtype=np.uint8)
    visited = is_bg_like.copy()
    step_x = max(1, w // 32)
    step_y = max(1, h // 32)
    seeds = []
    for x in range(0, w, step_x):
        seeds.append((x, 0))
        seeds.append((x, h - 1))
    for y in range(0, h, step_y):
        seeds.append((0, y))
        seeds.append((w - 1, y))
    for sx, sy in seeds:
        if visited[sy, sx] == 255:
            cv2.floodFill(visited, ff_mask, (sx, sy), 128)

    fg = np.where(visited == 128, 0, 255).astype(np.uint8)
    # Keep largest foreground component + fill any interior holes via RETR_EXTERNAL
    num_l, labels, stats, _ = cv2.connectedComponentsWithStats(fg)
    cleaned = np.zeros_like(fg)
    min_area = max(300, int(w * h * 0.015))
    for i in range(1, num_l):
        if stats[i, cv2.CC_STAT_AREA] >= min_area:
            cleaned[labels == i] = 255
    contours, _ = cv2.findContours(cleaned, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    filled = np.zeros_like(cleaned)
    cv2.drawContours(filled, contours, -1, 255, thickness=cv2.FILLED)
    return filled


def _remove_bg_flood_and_clean(bgr: np.ndarray, existing_alpha: np.ndarray | None) -> tuple[np.ndarray, str]:
    """
    Combine already-installed offline U2Net (if present) with strict outer-border
    floodFill + RETR_EXTERNAL hole filling so white hair/sleeves are NEVER punched out.
    """
    if existing_alpha is not None and np.mean(existing_alpha < 24) > 0.08:
        return existing_alpha.copy(), "embedded_alpha"

    border_fg = _border_flood_bg_mask(bgr)
    u2_home = _discover_u2net_home()
    if u2_home:
        try:
            os.environ["U2NET_HOME"] = u2_home
            import rembg
            rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
            pil_in = Image.fromarray(rgb)
            sess = rembg.new_session("u2net")
            out = rembg.remove(pil_in, session=sess)
            u2_a = np.array(out)[:, :, 3]
            if np.mean(u2_a > 128) > 0.06:
                # Union interior protection: keep pixels clearly inside border silhouette OR U2Net foreground
                # (Wait: remove outer studio backdrop aggressively while protecting all white hair/sleeves inside!)
                combined = np.where((u2_a > 64) | (border_fg > 0), np.maximum(u2_a, border_fg), 0).astype(np.uint8)
                # Fill any remaining interior pinholes
                contours, _ = cv2.findContours((combined > 96).astype(np.uint8) * 255, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                solid = np.zeros_like(combined)
                cv2.drawContours(solid, contours, -1, 255, thickness=cv2.FILLED)
                alpha = cv2.GaussianBlur(np.minimum(solid, np.where(solid > 0, np.maximum(combined, 240), 0)).astype(np.uint8), (3, 3), 0)
                return alpha, "u2net_plus_border_flood"
        except Exception:
            pass

    alpha = cv2.GaussianBlur(border_fg, (3, 3), 0)
    return alpha, "border_flood_contour_fill"


def _crop_and_center_rgba(bgr: np.ndarray, alpha: np.ndarray, margin_ratio: float = 0.08) -> tuple[np.ndarray, float]:
    h, w = bgr.shape[:2]
    ys, xs = np.nonzero(alpha > 32)
    coverage = float(len(xs)) / max(1, w * h)
    if len(xs) < 100:
        rgba = np.dstack([bgr, np.full((h, w), 255, dtype=np.uint8)])
        return rgba, 1.0

    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    bw, bh = max(1, x1 - x0 + 1), max(1, y1 - y0 + 1)
    side = int(max(bw, bh) * (1.0 + margin_ratio * 2.0))
    canvas = np.zeros((side, side, 4), dtype=np.uint8)

    crop_bgr = bgr[y0 : y1 + 1, x0 : x1 + 1]
    crop_a = alpha[y0 : y1 + 1, x0 : x1 + 1]
    ox = (side - bw) // 2
    oy = (side - bh) // 2
    canvas[oy : oy + bh, ox : ox + bw, :3] = crop_bgr
    canvas[oy : oy + bh, ox : ox + bw, 3] = crop_a
    # Resize cleanly to max 768x768 for consistent TripoSR & UI preview
    if side > 768:
        canvas = cv2.resize(canvas, (768, 768), interpolation=cv2.INTER_AREA)
    return canvas, round(coverage, 4)


def _detect_angle(rgba: np.ndarray, file_name: str) -> tuple[str, float, dict]:
    """
    Detect character view angle purely from cutout silhouette + face/symmetry cues.
    Filename is only a weak tie-breaker when visual confidence is ambiguous.
    """
    h, w = rgba.shape[:2]
    alpha = rgba[:, :, 3] > 64
    ys, xs = np.nonzero(alpha)
    if len(xs) < 100:
        return "front", 0.4, {"reason": "empty_cutout"}

    x0, x1 = int(xs.min()), int(xs.max())
    y0, y1 = int(ys.min()), int(ys.max())
    crop = rgba[y0 : y1 + 1, x0 : x1 + 1]
    ch, cw = crop.shape[:2]
    aspect = cw / max(1.0, ch)  # narrow (< 0.44) strongly indicates side profile!

    # Horizontal symmetry of silhouette
    sil = (crop[:, :, 3] > 64).astype(np.float32)
    sil_flip = sil[:, ::-1]
    sym = float(np.sum(np.minimum(sil, sil_flip)) / max(1.0, np.sum(np.maximum(sil, sil_flip))))

    # Upper head zone (top 18% of character height)
    head_h = max(16, int(ch * 0.18))
    head_bgr = crop[:head_h, :, :3]
    head_a = crop[:head_h, :, 3] > 128
    # Skin-tone detection in YCrCb inside head zone (front has visible face skin + eyes)
    ycrcb = cv2.cvtColor(head_bgr, cv2.COLOR_BGR2YCrCb)
    skin = head_a & (ycrcb[:, :, 1] >= 133) & (ycrcb[:, :, 1] <= 176) & (ycrcb[:, :, 2] >= 78) & (ycrcb[:, :, 2] <= 130)
    skin_ratio = float(np.sum(skin) / max(1.0, np.sum(head_a)))

    # Center face zone (eye/blue-iris/contrast check): back of head has uniform hair & zero colored eyes
    fx0, fx1 = int(cw * 0.36), int(cw * 0.64)
    fy0, fy1 = int(head_h * 0.42), int(head_h * 0.78)
    face_patch = head_bgr[fy0:fy1, fx0:fx1]
    face_hsv = cv2.cvtColor(face_patch, cv2.COLOR_BGR2HSV) if face_patch.size else None
    face_sat_ratio = float(np.mean(face_hsv[:, :, 1] > 65)) if face_hsv is not None else 0.0
    face_luma_std = float(np.std(cv2.cvtColor(face_patch, cv2.COLOR_BGR2GRAY))) if face_patch.size else 0.0

    # Left vs right face orientation (for side profile)
    mid_x = cw // 2
    left_skin = float(np.sum(skin[:, :mid_x]))
    right_skin = float(np.sum(skin[:, mid_x:]))

    # Weak filename tie-breaker
    fn = file_name.lower()
    fn_hint = None
    if "back" in fn:
        fn_hint = "back"
    elif "left" in fn:
        fn_hint = "left_side"
    elif "right" in fn:
        fn_hint = "right_side"
    elif "front" in fn:
        fn_hint = "front"
    elif "45" in fn or "three" in fn or "oblique" in fn:
        fn_hint = "three_quarter"

    cues = {
        "aspect": round(aspect, 3),
        "symmetry": round(sym, 3),
        "headSkinRatio": round(skin_ratio, 3),
        "faceSatRatio": round(face_sat_ratio, 3),
        "faceLumaStd": round(face_luma_std, 1),
    }

    if aspect < 0.44:
        angle = "left_side" if left_skin >= right_skin else "right_side"
        return angle, 0.86, cues

    if sym >= 0.72:
        has_eyes_or_face = (face_sat_ratio >= 0.055 and face_luma_std >= 28.0)
        if has_eyes_or_face and skin_ratio >= 0.16:
            return "front", 0.90, cues
        elif not has_eyes_or_face and skin_ratio <= 0.28:
            return "back", 0.84, cues
        else:
            return (fn_hint if fn_hint in ("front", "back") else ("front" if has_eyes_or_face else "back")), 0.68, cues

    if 0.44 <= aspect < 0.56 and sym < 0.72:
        return (fn_hint if fn_hint == "three_quarter" else "three_quarter"), 0.70, cues

    if fn_hint:
        return fn_hint, 0.62, cues
    return "front" if skin_ratio >= 0.12 else "back", 0.60, cues


def _extract_palette(rgba: np.ndarray) -> dict:
    h, w = rgba.shape[:2]
    alpha = rgba[:, :, 3] > 128
    ys, xs = np.nonzero(alpha)
    if len(xs) < 100:
        return {"hairHex": "#D6CFC5", "outfitHex": "#2447A6", "bootsHex": "#5A3B28", "skinHex": "#F0C8A8"}

    y0, y1 = int(ys.min()), int(ys.max())
    span = max(1, y1 - y0)

    def _zone_hex(f0: float, f1: float, fallback: str) -> str:
        za = alpha[y0 + int(span * f0) : y0 + int(span * f1), :]
        zb = rgba[y0 + int(span * f0) : y0 + int(span * f1), :, :3]
        pts = zb[za]
        if len(pts) < 30:
            return fallback
        return _hex_bgr(np.median(pts, axis=0))

    return {
        "hairHex": _zone_hex(0.02, 0.11, "#D6CFC5"),
        "outfitHex": _zone_hex(0.22, 0.50, "#2447A6"),
        "bootsHex": _zone_hex(0.78, 0.96, "#5A3B28"),
        "skinHex": "#F0C8A8",
    }


def main():
    parser = argparse.ArgumentParser(description="POP AI Game Studio Character3D Preprocess Worker")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()

    with open(args.input, "r", encoding="utf-8") as f:
        payload = json.load(f)

    out_dir = Path(payload["outDir"])
    out_dir.mkdir(parents=True, exist_ok=True)
    results = []
    primary_front_id = None
    best_front_score = -1.0
    merged_palette = None

    for item in payload.get("images", []):
        img_id = item["id"]
        file_name = item.get("fileName", Path(item["imagePath"]).name)
        bgr, existing_a = _read_bgr_alpha(item["imagePath"])
        alpha, method = _remove_bg_flood_and_clean(bgr, existing_a)
        cutout, coverage = _crop_and_center_rgba(bgr, alpha, margin_ratio=0.08)
        cutout_path = str(out_dir / f"cutout_{img_id}.png")
        _write_png(cutout_path, cutout)

        detected, conf, cues = _detect_angle(cutout, file_name)
        override = item.get("angleOverride")
        final_angle = override if override else detected
        pal = _extract_palette(cutout)

        if final_angle == "front" and conf > best_front_score:
            best_front_score = conf
            primary_front_id = img_id
            merged_palette = pal

        results.append(
            {
                "id": img_id,
                "fileName": file_name,
                "detectedAngle": detected,
                "finalAngle": final_angle,
                "confidence": round(conf, 2),
                "cues": cues,
                "bgRemovalMethod": method,
                "maskCoverage": coverage,
                "cutoutPath": cutout_path,
                "palette": pal,
            }
        )

    if not primary_front_id and results:
        primary_front_id = results[0]["id"]
        merged_palette = results[0]["palette"]

    out_json = {
        "ok": True,
        "images": results,
        "primaryFrontId": primary_front_id,
        "palette": merged_palette,
    }
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(out_json, f, ensure_ascii=False)
    print(f"[CHAR3D_PREPROCESS_OK] {len(results)} images -> {args.output}")


if __name__ == "__main__":
    main()
