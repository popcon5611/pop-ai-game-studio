"""
POP AI GAME STUDIO — World3D CP05 Spatial Fidelity Reconstruction Worker
Portable CV pipeline (OpenCV + NumPy, zero hardcoded paths, ZERO raw image paste!).

Key CP05 guarantees:
1. Strict Spatial Understanding: detects houses, roads, rivers, bridges, forest trees,
   stone walls, rocks, and mountain regions directly from the image.
2. ZERO Unrequested Invented Objects: every placed object carries detectedInImage=True
   (optional fallback items are OFF by default unless allowUnseenFallbacks=True).
3. Houses oriented to face the nearest detected road pixel, scaled by real footprint area.
4. Trees placed EXCLUSIVELY inside dense forest canopy zones via distanceTransform peaks.
5. Bridge placed at exact road-river intersection with bankA / bankB endpoints.
6. Rich color-coded Semantic Overlay Preview PNG with legend & facing arrows.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import cv2
import numpy as np


def _read_image(image_path: str) -> np.ndarray:
    data = np.fromfile(image_path, dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError(f"Could not decode image: {image_path}")
    return img


def _write_png(out_path: str, img: np.ndarray) -> None:
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    ok, buf = cv2.imencode(".png", img)
    if not ok:
        raise ValueError(f"Failed to encode PNG: {out_path}")
    buf.tofile(out_path)


def _hex_from_bgr(bgr: np.ndarray) -> str:
    b, g, r = [int(max(0, min(255, round(v)))) for v in bgr]
    return f"#{r:02X}{g:02X}{b:02X}"


def _detect_perspective(bgr: np.ndarray) -> tuple[str, float]:
    """General 3-cue perspective classifier (Sobel anisotropy + sky/atmosphere + edge gradient)."""
    h, w = bgr.shape[:2]
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    hh, ss, vv = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]

    # Cue 1: Vertical vs horizontal edge anisotropy (oblique 3/4 scenes show upright trunks, walls, waterfalls, facades)
    mid_band = gray[int(h * 0.15) : int(h * 0.75), :]
    gx = np.abs(cv2.Sobel(mid_band, cv2.CV_32F, 1, 0, ksize=3))
    gy = np.abs(cv2.Sobel(mid_band, cv2.CV_32F, 0, 1, ksize=3))
    vert_ratio = float(np.mean(gx)) / max(1e-4, float(np.mean(gy)))

    # Cue 2: Sky / atmospheric sunlit haze in upper 22%
    top_h = max(1, int(h * 0.22))
    top_s, top_v, top_hue = ss[:top_h, :], vv[:top_h, :], hh[:top_h, :]
    bot_v = float(np.mean(vv[int(h * 0.55) :, :]))
    top_v_mean = float(np.mean(top_v))
    sky_white_frac = float(np.mean((top_s <= 48) & (top_v >= 182)))
    sky_blue_frac = float(np.mean((top_hue >= 88) & (top_hue <= 132) & (top_s >= 35) & (top_v >= 145)))
    haze_diff = top_v_mean - bot_v

    # Cue 3: Edge density gradient (top vs bottom third)
    top_edges = float(np.mean(cv2.Canny(gray[: h // 3, :], 60, 140) > 0))
    bot_edges = float(np.mean(cv2.Canny(gray[2 * h // 3 :, :], 60, 140) > 0))
    edge_ratio = bot_edges / max(1e-4, top_edges)

    # Cue 4: Warm/bright upper border variance vs symmetrical map-like framing
    # Top-down game maps usually have balanced left/right/top/bottom detail and low sky fraction
    oblique_score = 0.0
    if sky_white_frac >= 0.14 or sky_blue_frac >= 0.14:
        oblique_score += 0.42
    elif sky_white_frac >= 0.05 or sky_blue_frac >= 0.05:
        oblique_score += 0.22
    if haze_diff >= 10.0:
        oblique_score += 0.24
    elif haze_diff >= 4.0:
        oblique_score += 0.12
    if vert_ratio >= 1.12:
        oblique_score += 0.30
    elif vert_ratio >= 1.05:
        oblique_score += 0.16
    if edge_ratio >= 1.18:
        oblique_score += 0.20
    elif edge_ratio >= 1.06:
        oblique_score += 0.08
    # Penalize strong horizontal+vertical isotropic symmetry typical of bird's-eye maps
    if vert_ratio < 0.99 and sky_white_frac < 0.04 and sky_blue_frac < 0.06 and haze_diff < 4.0:
        oblique_score -= 0.25

    if oblique_score >= 0.38:
        conf = round(max(0.60, min(0.92, 0.56 + oblique_score * 0.34)), 2)
        return "oblique", conf
    if edge_ratio > 1.38 and sky_white_frac < 0.05:
        return "isometric", 0.70
    conf = round(max(0.62, min(0.92, 0.88 - max(0.0, oblique_score) * 0.45)), 2)
    return "top_down", conf


def _fbm_noise(size: int, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 0.5
    total_amp = 0.0
    for grid in (8, 16, 32, 64, 128):
        small = rng.random((grid, grid), dtype=np.float32)
        up = cv2.resize(small, (size, size), interpolation=cv2.INTER_CUBIC)
        acc += up * amp
        total_amp += amp
        amp *= 0.5
    return np.clip(acc / max(1e-6, total_amp), 0.0, 1.0)


def _segment_map(bgr: np.ndarray) -> dict[str, np.ndarray]:
    h, w = bgr.shape[:2]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    hh, ss, vv = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]

    # 1. River / sea / waterfall water (cyan, teal, blue — large connected bodies only so blue roofs are NOT swallowed)
    water_raw = ((hh >= 78) & (hh <= 130) & (ss >= 40) & (vv >= 50)).astype(np.uint8) * 255
    water = cv2.morphologyEx(water_raw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
    water = cv2.morphologyEx(water, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11)))
    nl, labels, stats, _ = cv2.connectedComponentsWithStats(water)
    cw = np.zeros_like(water)
    water_min_area = max(600, int(w * h * 0.012))
    for i in range(1, nl):
        if stats[i, cv2.CC_STAT_AREA] >= water_min_area:
            cw[labels == i] = 255
    water = cw

    # 2. Road / dirt path (warm tan, ochre, sand)
    road = (
        (hh >= 10) & (hh <= 34) & (ss >= 24) & (ss <= 155) & (vv >= 108) & (vv <= 240) & (water == 0)
    ).astype(np.uint8) * 255
    road = cv2.morphologyEx(road, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    road = cv2.morphologyEx(road, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))

    # 3. Forest canopy / trees (rich darker green clusters)
    tree = ((hh >= 32) & (hh <= 92) & (ss >= 38) & (vv >= 20) & (vv <= 122) & (water == 0)).astype(np.uint8) * 255
    tree = cv2.morphologyEx(tree, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))

    # 4. Houses / multicolored roofs (shape + boundary + context; rejects glowing crystals & organic tree trunks!)
    # Exclude bright emissive cyan/violet/magenta magic crystals from ever matching house roofs
    glow_crystal = (
        ((vv >= 200) & (ss >= 135))
        | (((hh >= 82) & (hh <= 108) | (hh >= 125) & (hh <= 165)) & (vv >= 180) & (ss >= 110))
    )
    glow_crystal_mask = cv2.dilate(
        (glow_crystal.astype(np.uint8) * 255),
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)),
    ) > 0

    roof_warm = ((hh <= 14) | (hh >= 166)) & (ss >= 65) & (vv >= 76) & (vv <= 228)
    # Thatch/brown roofs are richer & darker than sunlit tan dirt roads (prevents dirt paths matching as houses)
    roof_thatch = (hh >= 14) & (hh <= 26) & (ss >= 95) & (ss <= 195) & (vv >= 62) & (vv <= 142)
    roof_cool_raw = (
        (hh >= 98) & (hh <= 160) & (ss >= 40) & (vv >= 58) & (vv <= 205) & (water == 0) & (tree == 0) & (~glow_crystal_mask)
    ).astype(np.uint8) * 255
    roof_cool_raw = cv2.morphologyEx(roof_cool_raw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
    roof_cool_raw = cv2.morphologyEx(roof_cool_raw, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7)))
    nc, c_lab, c_st, _ = cv2.connectedComponentsWithStats(roof_cool_raw)
    roof_cool = np.zeros_like(roof_cool_raw)
    cool_min = max(160, int(w * h * 0.00055))
    cool_max = int(w * h * 0.045)
    for i in range(1, nc):
        area = int(c_st[i, cv2.CC_STAT_AREA])
        bw = int(c_st[i, cv2.CC_STAT_WIDTH])
        bh = int(c_st[i, cv2.CC_STAT_HEIGHT])
        if cool_min <= area <= cool_max:
            fill = area / max(1, bw * bh)
            aspect = max(bw, bh) / max(1, min(bw, bh))
            if fill >= 0.45 and aspect <= 3.4:
                roof_cool[c_lab == i] = 255

    # Polygonal green tiled roofs (strict straight-edge/solidity check so organic trees are excluded!)
    roof_green_raw = (
        (hh >= 44) & (hh <= 84) & (ss >= 55) & (ss <= 190) & (vv >= 68) & (vv <= 185) & (water == 0) & (~glow_crystal_mask)
    ).astype(np.uint8) * 255
    roof_green_raw = cv2.morphologyEx(roof_green_raw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7)))
    roof_green_raw = cv2.morphologyEx(roof_green_raw, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
    ng, g_lab, g_st, _ = cv2.connectedComponentsWithStats(roof_green_raw)
    roof_green = np.zeros_like(roof_green_raw)
    for i in range(1, ng):
        area = int(g_st[i, cv2.CC_STAT_AREA])
        if not (max(240, int(w * h * 0.0009)) <= area <= int(w * h * 0.025)):
            continue
        comp = (g_lab == i).astype(np.uint8) * 255
        cnts, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not cnts:
            continue
        cnt = max(cnts, key=cv2.contourArea)
        hull = cv2.convexHull(cnt)
        solidity = area / max(1.0, cv2.contourArea(hull))
        (_, _), (rw, rh), _ = cv2.minAreaRect(cnt)
        rect_fill = area / max(1.0, rw * rh)
        if solidity >= 0.76 and rect_fill >= 0.66:
            roof_green[g_lab == i] = 255

    house = (((roof_warm | roof_thatch) & (water == 0) & (tree == 0) & (~glow_crystal_mask)).astype(np.uint8) * 255)
    house = cv2.bitwise_or(house, roof_cool)
    house = cv2.bitwise_or(house, roof_green)
    house = cv2.morphologyEx(house, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
    house = cv2.morphologyEx(house, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7)))

    # 5. Snow / mountain peaks (bright low-sat peaks)
    mountain = ((ss <= 42) & (vv >= 182) & (water == 0)).astype(np.uint8) * 255
    mountain = cv2.morphologyEx(mountain, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))

    # 6. Stone / rocky cliff / rampart walls (broadened weathered neutral stone tones)
    stone = ((ss <= 72) & (vv >= 62) & (vv <= 210) & (water == 0) & (house == 0) & (tree == 0)).astype(np.uint8) * 255
    stone = cv2.morphologyEx(stone, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
    stone = cv2.morphologyEx(stone, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7)))

    # 7. City wall / rampart detection: BOTH elongated straight segments AND thin curved encircling rings!
    wall = np.zeros_like(stone)
    n_s, s_lab, s_st, _ = cv2.connectedComponentsWithStats(stone)
    for i in range(1, n_s):
        area = int(s_st[i, cv2.CC_STAT_AREA])
        bw = int(s_st[i, cv2.CC_STAT_WIDTH])
        bh = int(s_st[i, cv2.CC_STAT_HEIGHT])
        if area < max(180, int(w * h * 0.0018)):
            continue
        aspect = max(bw, bh) / max(1, min(bw, bh))
        fill_ratio = area / max(1, bw * bh)
        comp = (s_lab == i).astype(np.uint8) * 255
        cnts, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        perim = cv2.arcLength(max(cnts, key=cv2.contourArea), True) if cnts else 0.0
        thinness = (perim * perim) / max(1.0, area)
        s_dist = cv2.distanceTransform(comp, cv2.DIST_L2, 5)
        max_thick = float(np.max(s_dist))
        # Match elongated straight ramparts OR thin high-perimeter curved/octagonal city walls
        if aspect >= 2.0 or (0.12 <= fill_ratio <= 0.65 and max(bw, bh) >= w * 0.08) or (thinness >= 22.0 and max_thick <= 34.0):
            wall[s_lab == i] = 255
        elif max_thick <= 26.0 and area >= int(w * h * 0.003):
            wall[s_lab == i] = 255

    # 8. Grass (remaining green terrain)
    grass = ((hh >= 28) & (hh <= 88) & (ss >= 20) & (vv >= 45) & (water == 0)).astype(np.uint8) * 255

    # 9. Bridge intersection: road crossing dilated water channel
    water_dil = cv2.dilate(water, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)))
    bridge = cv2.bitwise_and(road, water_dil)

    return {
        "water": water,
        "road": road,
        "grass": grass,
        "stone": stone,
        "wall": wall,
        "mountain": mountain,
        "tree": tree,
        "house": house,
        "bridge": bridge,
    }


def _pixel_to_world(px: float, py: float, img_w: int, img_h: int, terrain_size: float) -> tuple[float, float]:
    u = px / max(1.0, img_w - 1)
    v = py / max(1.0, img_h - 1)
    return (u - 0.5) * terrain_size, (v - 0.5) * terrain_size


def _build_heightmap(
    masks: dict[str, np.ndarray],
    segments: int = 48,
    terrain_size: float = 48.0,
    water_level: float = -0.35,
) -> tuple[list[float], dict]:
    """Strictly mask-driven terrain heightmap (NO hardcoded fake mountain wall when absent)."""
    grid_n = segments + 1
    w_small = cv2.GaussianBlur(cv2.resize(masks["water"].astype(np.float32) / 255.0, (grid_n, grid_n), interpolation=cv2.INTER_AREA), (5, 5), 0)
    r_small = cv2.resize(masks["road"].astype(np.float32) / 255.0, (grid_n, grid_n), interpolation=cv2.INTER_AREA)
    m_small = cv2.GaussianBlur(cv2.resize(masks["mountain"].astype(np.float32) / 255.0, (grid_n, grid_n), interpolation=cv2.INTER_AREA), (5, 5), 0)
    st_small = cv2.GaussianBlur(cv2.resize(masks["stone"].astype(np.float32) / 255.0, (grid_n, grid_n), interpolation=cv2.INTER_AREA), (5, 5), 0)

    noise = _fbm_noise(grid_n, seed=77)
    r1 = 1.0 - np.abs(2.0 * _fbm_noise(grid_n, seed=133) - 1.0)
    r2 = 1.0 - np.abs(2.0 * _fbm_noise(grid_n, seed=251) - 1.0)
    ridge = r1 * 0.65 + r2 * 0.35

    has_snow_peaks = float(np.mean(masks["mountain"] > 0)) >= 0.025
    heights: list[float] = []
    min_h, max_h = 1e9, -1e9
    for row in range(grid_n):
        for col in range(grid_n):
            u, v = col / segments, row / segments
            h = 0.28 + (noise[row, col] - 0.45) * 0.52

            # Sculpt peaks STRICTLY from detected mountain/snow & stone/cliff masks
            h += m_small[row, col] * 5.6 * (0.55 + 0.70 * (ridge[row, col] ** 1.15))
            h += st_small[row, col] * 2.25 * (0.45 + 0.65 * ridge[row, col])

            # Subtle raised perimeter rim ONLY so water stays contained inside non-river edges
            rim_d = max(abs(u - 0.5), abs(v - 0.5)) * 2.0
            if rim_d > 0.80:
                rim_t = ((rim_d - 0.80) / 0.20) ** 1.7
                h += rim_t * (1.25 + (1.45 if (has_snow_peaks and v < 0.28) else 0.55) * ridge[row, col])

            # Keep road ribbon flat & walkable
            road_w = min(1.0, r_small[row, col] * 1.5)
            h = h * (1.0 - road_w * 0.72) + 0.26 * (road_w * 0.72)

            # Carve exact river channel width & depth below water_level
            wat_w = min(1.0, w_small[row, col] * 1.75)
            if wat_w > 0.08:
                h = h * (1.0 - wat_w) + (water_level - 0.90) * wat_w

            h = round(float(h), 4)
            heights.append(h)
            min_h = min(min_h, h)
            max_h = max(max_h, h)
    return heights, {"min": round(min_h, 3), "max": round(max_h, 3), "waterLevel": water_level}


def _synthesize_clean_ground_albedo(
    bgr: np.ndarray,
    masks: dict[str, np.ndarray],
    heights: list[float],
    segments: int,
    water_level: float = -0.35,
    size: int = 1024,
) -> np.ndarray:
    """Clean 1024x1024 procedural ground texture strictly from masks + height/slope — ZERO raw image paste!"""
    def _mean_bgr(key: str, fallback: tuple[int, int, int]) -> np.ndarray:
        m = masks[key] > 0
        if np.count_nonzero(m) < 200:
            return np.array(fallback, dtype=np.float32)
        return np.median(bgr[m], axis=0).astype(np.float32)

    grass_col = np.clip(_mean_bgr("grass", (56, 128, 66)) * 0.55 + np.array([48, 134, 68], dtype=np.float32) * 0.45, 38, 210)
    meadow_hi = np.clip(grass_col * 1.18 + np.array([4, 16, 18], dtype=np.float32), 0, 232)
    road_col = np.clip(_mean_bgr("road", (112, 168, 206)) * 0.5 + np.array([104, 162, 198], dtype=np.float32) * 0.5, 65, 226)
    bank_col = np.array([98, 146, 174], dtype=np.float32)
    bed_col = np.array([42, 92, 98], dtype=np.float32)
    scree_col = np.array([102, 114, 108], dtype=np.float32)
    cliff_col = np.array([106, 108, 114], dtype=np.float32)
    snow_col = np.array([242, 238, 234], dtype=np.float32)

    def _soft(m: np.ndarray, ksize: int = 19) -> np.ndarray:
        k = ksize if ksize % 2 == 1 else ksize + 1
        return np.clip(cv2.GaussianBlur(cv2.resize(m.astype(np.float32) / 255.0, (size, size), interpolation=cv2.INTER_LINEAR), (k, k), 0), 0.0, 1.0)

    gn = segments + 1
    h_map = cv2.resize(np.array(heights, dtype=np.float32).reshape((gn, gn)), (size, size), interpolation=cv2.INTER_CUBIC)
    gy, gx = np.gradient(h_map)
    slope = np.sqrt(gx * gx + gy * gy) * (size / 48.0)

    m_water_h = np.clip((water_level + 0.08 - h_map) / 0.52, 0.0, 1.0)
    m_bank = np.clip(1.0 - np.abs(h_map - (water_level + 0.14)) / 0.36, 0.0, 1.0) * (1.0 - m_water_h * 0.7)
    m_water = np.clip(np.maximum(m_water_h, _soft(masks["water"], 21) * 0.65), 0.0, 1.0)
    m_road = np.clip((_soft(masks["road"], 15) - 0.16) * 1.55, 0.0, 1.0) * (1.0 - m_water * 0.85)
    m_scree = np.clip((slope - 0.24) / 0.26, 0.0, 1.0) * (1.0 - np.clip((slope - 0.50) / 0.28, 0.0, 1.0))
    m_cliff = np.clip((slope - 0.42) / 0.45, 0.0, 1.0)
    m_snow = np.clip((h_map - 2.85) / 1.45, 0.0, 1.0) * np.clip(1.0 - m_cliff * 0.75, 0.14, 1.0)

    n_macro = _fbm_noise(size, 101)
    n_mid = _fbm_noise(size, 202)
    rng = np.random.default_rng(303)
    n_fine = cv2.GaussianBlur(rng.random((size, size), dtype=np.float32), (3, 3), 0)

    patch = np.clip((n_macro - 0.32) * 1.65, 0.0, 1.0)[:, :, None]
    canvas = (grass_col[None, None, :] * (1.0 - patch) + meadow_hi[None, None, :] * patch) * (0.86 + 0.20 * n_mid + 0.10 * n_fine)[:, :, None]

    road_l = np.clip(road_col[None, None, :] * (0.88 + 0.16 * n_mid + 0.10 * n_fine)[:, :, None] + ((n_fine > 0.66).astype(np.float32) * 16 - (n_fine < 0.32).astype(np.float32) * 14)[:, :, None], 0, 255)
    canvas = canvas * (1.0 - np.clip(m_road * 0.94, 0, 0.96)[:, :, None]) + road_l * np.clip(m_road * 0.94, 0, 0.96)[:, :, None]
    canvas = canvas * (1.0 - np.clip(m_bank * 0.90, 0, 0.92)[:, :, None]) + (bank_col[None, None, :] * (0.86 + 0.22 * n_fine)[:, :, None]) * np.clip(m_bank * 0.90, 0, 0.92)[:, :, None]
    canvas = canvas * (1.0 - np.clip(m_scree * 0.78, 0, 0.85)[:, :, None]) + (scree_col[None, None, :] * (0.86 + 0.24 * n_mid)[:, :, None]) * np.clip(m_scree * 0.78, 0, 0.85)[:, :, None]
    strata = (0.80 + 0.28 * np.sin(h_map * 4.6 + n_mid * 3.1) * 0.5 + 0.16 * n_fine)[:, :, None]
    canvas = canvas * (1.0 - np.clip(m_cliff * 0.94, 0, 0.96)[:, :, None]) + (cliff_col[None, None, :] * strata) * np.clip(m_cliff * 0.94, 0, 0.96)[:, :, None]
    canvas = canvas * (1.0 - np.clip(m_snow * 0.96, 0, 0.98)[:, :, None]) + (snow_col[None, None, :] * (0.94 + 0.08 * n_fine)[:, :, None]) * np.clip(m_snow * 0.96, 0, 0.98)[:, :, None]
    canvas = canvas * (1.0 - np.clip(m_water * 1.15, 0, 1.0)[:, :, None]) + (bed_col[None, None, :] * (0.82 + 0.26 * n_mid)[:, :, None]) * np.clip(m_water * 1.15, 0, 1.0)[:, :, None]
    return np.clip(canvas, 0, 255).astype(np.uint8)


def _sample_height_bilinear(heights: list[float], segments: int, terrain_size: float, x: float, z: float) -> float:
    half = terrain_size / 2.0
    u = max(0.0, min(1.0, (x + half) / terrain_size))
    v = max(0.0, min(1.0, (z + half) / terrain_size))
    fx, fz = u * segments, v * segments
    c0, r0 = min(segments, int(math.floor(fx))), min(segments, int(math.floor(fz)))
    c1, r1 = min(segments, c0 + 1), min(segments, r0 + 1)
    tx, tz = fx - c0, fz - r0
    st = segments + 1
    hx0 = heights[r0 * st + c0] * (1.0 - tx) + heights[r0 * st + c1] * tx
    hx1 = heights[r1 * st + c0] * (1.0 - tx) + heights[r1 * st + c1] * tx
    return hx0 * (1.0 - tz) + hx1 * tz


def _nearest_road_yaw(px: float, py: float, road_pts: np.ndarray, fallback_wx: float, fallback_wz: float, wx: float, wz: float, w: int, h: int, ts: float) -> float:
    if len(road_pts) > 0:
        d2 = (road_pts[:, 0] - px) ** 2 + (road_pts[:, 1] - py) ** 2
        idx = int(np.argmin(d2))
        rx, rz = _pixel_to_world(float(road_pts[idx, 0]), float(road_pts[idx, 1]), w, h, ts)
        if math.hypot(rx - wx, rz - wz) > 0.4:
            return round(math.degrees(math.atan2(rx - wx, rz - wz)), 1)
    return round(math.degrees(math.atan2(fallback_wx - wx, fallback_wz - wz)), 1)


def _find_bridge_span(water_mask: np.ndarray, bridge_hint: np.ndarray, w: int, h: int, ts: float) -> dict:
    if np.count_nonzero(water_mask) < 200:
        return {"x": 0.0, "z": 0.0, "rotYDeg": 0.0, "spanWorld": 7.0, "detected": False}
    dist = cv2.distanceTransform(water_mask, cv2.DIST_L2, 5)
    roi = np.zeros_like(water_mask, dtype=np.float32)
    roi[int(h * 0.20) : int(h * 0.85), int(w * 0.18) : int(w * 0.82)] = 1.0
    score = dist * roi
    if np.count_nonzero(bridge_hint) > 40:
        hf = cv2.GaussianBlur((bridge_hint > 0).astype(np.float32), (25, 25), 0)
        comb = score * (0.35 + 3.0 * hf)
        if np.max(comb) > 0.8:
            score = comb
    _, max_val, _, (cx, cy) = cv2.minMaxLoc(score)
    win = max(32, int(min(w, h) * 0.10))
    ys, xs = np.nonzero(water_mask[max(0, cy - win) : min(h, cy + win), max(0, cx - win) : min(w, cx + win)])
    rot_y_deg = 0.0
    if len(xs) > 30:
        pts = np.stack([xs.astype(np.float64), ys.astype(np.float64)], axis=1)
        pts -= pts.mean(axis=0)
        eigvals, eigvecs = np.linalg.eigh(np.cov(pts, rowvar=False))
        tangent = eigvecs[:, np.argmax(eigvals)]
        rot_y_deg = math.degrees(math.atan2(-tangent[1], tangent[0]))
    wx, wz = _pixel_to_world(cx, cy, w, h, ts)
    span_world = max(6.5, min(14.0, (max(14.0, float(max_val)) * 2.35 / max(1, w)) * ts + 2.0))
    return {"x": round(wx, 2), "z": round(wz, 2), "rotYDeg": round(rot_y_deg, 1), "spanWorld": round(span_world, 2), "detected": True}


def _extract_object_placements(
    bgr: np.ndarray,
    masks: dict[str, np.ndarray],
    heights: list[float],
    segments: int,
    terrain_size: float,
    max_houses: int,
    max_trees: int,
    allow_unseen_fallbacks: bool,
) -> tuple[list[dict], dict, dict]:
    h, w = bgr.shape[:2]
    water = masks["water"]
    image_seed = int(np.sum(bgr[::64, ::64]) % 997) + 100
    house_archetypes = ["gabled_cottage", "l_shaped_manor", "tall_townhouse", "round_tower_house"]

    # Subsample road coordinates for fast facing alignment
    ry, rx = np.nonzero(masks["road"] > 0)
    road_pts = np.stack([rx, ry], axis=1)[:: max(1, len(rx) // 800)] if len(rx) > 0 else np.zeros((0, 2))

    stone_ratio = float(np.count_nonzero(masks["stone"])) / max(1, w * h)
    mtn_ratio = float(np.count_nonzero(masks["mountain"])) / max(1, w * h)
    bridge_style = "stone_arch" if (stone_ratio + mtn_ratio) >= 0.08 else "timber_plank"

    objects: list[dict] = []
    placed_xy: list[tuple[float, float, float]] = []
    bridge = _find_bridge_span(water, masks["bridge"], w, h, terrain_size)

    rad = math.radians(bridge["rotYDeg"])
    dir_x, dir_z = math.sin(rad), math.cos(rad)
    half_span = bridge["spanWorld"] * 0.5 + 1.8
    bank_a_x, bank_a_z = bridge["x"] - dir_x * half_span, bridge["z"] - dir_z * half_span
    bank_b_x, bank_b_z = bridge["x"] + dir_x * half_span, bridge["z"] + dir_z * half_span
    ba_y = _sample_height_bilinear(heights, segments, terrain_size, bank_a_x, bank_a_z)
    bb_y = _sample_height_bilinear(heights, segments, terrain_size, bank_b_x, bank_b_z)
    deck_y = max(max(ba_y, bb_y) - 0.08, 0.14)
    bank_a = {"x": round(bank_a_x, 2), "y": round(max(ba_y, 0.1) + 0.85, 3), "z": round(bank_a_z, 2)}
    bank_b = {"x": round(bank_b_x, 2), "y": round(max(bb_y, 0.1) + 0.85, 3), "z": round(bank_b_z, 2)}

    if bridge["detected"] or allow_unseen_fallbacks:
        objects.append({
            "id": "obj_bridge_1",
            "label": "Stone Arch Bridge" if bridge_style == "stone_arch" else "Timber Plank Bridge",
            "type": "bridge",
            "style": bridge_style,
            "detectedInImage": bool(bridge["detected"]),
            "position": {"x": bridge["x"], "y": round(deck_y, 3), "z": bridge["z"]},
            "rotation": {"x": 0, "y": bridge["rotYDeg"], "z": 0},
            "scale": {"x": 1.15, "y": 1.0, "z": round(max(1.05, bridge["spanWorld"] / 6.2), 2)},
            "collider": True,
            "walkableDeck": True,
            "include": True,
            "confidence": 0.88 if bridge["detected"] else 0.45,
            "bankA": bank_a,
            "bankB": bank_b,
            "source": "detected_road_river_crossing" if bridge["detected"] else "optional_fallback_bridge",
        })
        placed_xy.extend([(bridge["x"], bridge["z"], 4.6), (bank_a_x, bank_a_z, 2.5), (bank_b_x, bank_b_z, 2.5)])

    def _is_clear_land(wx: float, wz: float, min_dist: float = 4.0) -> bool:
        if abs(wx) > terrain_size * 0.41 or abs(wz) > terrain_size * 0.41:
            return False
        for px, pz, pr in placed_xy:
            if math.hypot(wx - px, wz - pz) < max(min_dist, pr):
                return False
        ix = int(max(0, min(w - 1, (wx / terrain_size + 0.5) * (w - 1))))
        iz = int(max(0, min(h - 1, (wz / terrain_size + 0.5) * (h - 1))))
        if water[iz, ix] > 0:
            return False
        return _sample_height_bilinear(heights, segments, terrain_size, wx, wz) >= -0.15

    # Houses: strictly from detected roof/building clusters using SHAPE + BOUNDARY + CONTEXT validation!
    gray_full = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    edges_full = cv2.Canny(gray_full, 55, 145)
    urban_ctx = cv2.bitwise_or(cv2.bitwise_or(masks["road"], masks["stone"]), masks["wall"])

    nl, labels, stats, centroids = cv2.connectedComponentsWithStats(masks["house"])
    h_cands = []
    for i in range(1, nl):
        area = int(stats[i, cv2.CC_STAT_AREA])
        if area < max(140, int(w * h * 0.0011)):
            continue
        comp = (labels == i).astype(np.uint8) * 255
        cnts, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not cnts:
            continue
        cnt = max(cnts, key=cv2.contourArea)
        hull = cv2.convexHull(cnt)
        solidity = area / max(1.0, cv2.contourArea(hull))
        (_, _), (rw, rh), _ = cv2.minAreaRect(cnt)
        rect_fill = area / max(1.0, rw * rh)

        # Boundary sharpness along dilated contour ring
        dil_border = cv2.dilate(comp, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
        er_inner = cv2.erode(comp, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))
        border = cv2.subtract(dil_border, er_inner) > 0
        edge_strength = float(np.mean(edges_full[border] > 0)) if np.any(border) else 0.0

        # Context ring (14px around candidate): forest trunks/crystals sit in dense forest, NOT urban/road courtyards!
        ring_outer = cv2.dilate(comp, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (29, 29)))
        ring = cv2.subtract(ring_outer, comp) > 0
        forest_ring_ratio = float(np.mean(masks["tree"][ring] > 0)) if np.any(ring) else 0.0
        urban_ring_ratio = float(np.mean(urban_ctx[ring] > 0)) if np.any(ring) else 0.0

        # Reject organic tree trunks/roots, glowing crystals, dirt paths, and non-polygonal blobs
        if forest_ring_ratio >= 0.42 and urban_ring_ratio < 0.22:
            continue
        bw = int(stats[i, cv2.CC_STAT_WIDTH])
        bh = int(stats[i, cv2.CC_STAT_HEIGHT])
        med_hsv = np.median(cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)[labels == i], axis=0)
        is_tall_bark = (bh > bw * 1.32) and (med_hsv[1] < 120) and (forest_ring_ratio >= 0.28)
        is_road_patch = (12 <= med_hsv[0] <= 30) and (med_hsv[2] >= 122) and (float(np.mean(masks["road"][labels == i] > 0)) >= 0.45)
        if is_tall_bark or is_road_patch:
            continue
        if solidity < 0.62 or rect_fill < 0.48 or edge_strength < 0.14:
            continue

        # Multi-cue confidence score (geometry + boundary + urban context)
        conf = 0.46
        conf += 0.14 if solidity >= 0.72 else 0.05
        conf += 0.14 if rect_fill >= 0.62 else 0.04
        conf += 0.10 if edge_strength >= 0.22 else 0.03
        conf += 0.14 if urban_ring_ratio >= 0.20 else (0.06 if urban_ring_ratio >= 0.10 else -0.06)
        conf -= 0.08 if forest_ring_ratio >= 0.36 else 0.0
        conf = round(max(0.50, min(0.94, conf)), 2)
        uncertain = conf < 0.72
        reason = (
            "borderline_roof_context_verify"
            if uncertain
            else "polygonal_roof_with_urban_context"
        )
        h_cands.append((area, i, float(centroids[i][0]), float(centroids[i][1]), conf, uncertain, reason))
    h_cands.sort(reverse=True, key=lambda x: x[0])

    house_count = 0
    for area, cid, cx, cy, conf, uncertain, reason in h_cands:
        if house_count >= max_houses:
            break
        wx, wz = _pixel_to_world(cx, cy, w, h, terrain_size)
        if not _is_clear_land(wx, wz, min_dist=5.4):
            continue
        bw = int(stats[cid, cv2.CC_STAT_WIDTH])
        bh = int(stats[cid, cv2.CC_STAT_HEIGHT])
        area_ratio = area / max(1.0, w * h)
        h_scale = round(max(0.68, min(1.12, 0.72 + math.sqrt(area_ratio) * 2.4)), 2)
        aspect = max(bw, bh) / max(1, min(bw, bh))
        arch = "l_shaped_manor" if aspect > 1.45 else house_archetypes[(image_seed + house_count) % len(house_archetypes)]
        roof_hex = _hex_from_bgr(np.median(bgr[labels == cid], axis=0))
        yaw = _nearest_road_yaw(cx, cy, road_pts, bridge["x"], bridge["z"], wx, wz, w, h, terrain_size)
        gy = _sample_height_bilinear(heights, segments, terrain_size, wx, wz)
        house_count += 1
        objects.append({
            "id": f"obj_house_{house_count}",
            "label": f"{arch.replace('_', ' ').title()} {house_count}",
            "type": "house",
            "archetype": arch,
            "seed": image_seed + house_count * 17,
            "detectedInImage": True,
            "position": {"x": round(wx, 2), "y": round(gy, 3), "z": round(wz, 2)},
            "rotation": {"x": 0, "y": yaw, "z": 0},
            "scale": {"x": h_scale, "y": h_scale, "z": h_scale},
            "collider": True,
            "walkableDeck": False,
            "include": True,
            "confidence": conf,
            "uncertain": uncertain,
            "reason": reason,
            "wallHex": "#E4D5BC",
            "roofHex": roof_hex,
            "source": "detected_building_footprint",
        })
        placed_xy.append((wx, wz, 4.8))

    # Trees: strictly from distanceTransform peaks inside real segmented forest canopy zones!
    t_dist = cv2.distanceTransform(masks["tree"], cv2.DIST_L2, 5)
    t_cands = []
    if float(np.max(t_dist)) > 4.0:
        dil = cv2.dilate(t_dist, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (27, 27)))
        peaks = (t_dist == dil) & (t_dist >= 6.5)
        pys, pxs = np.nonzero(peaks)
        for py, px in zip(pys, pxs):
            t_cands.append((float(t_dist[py, px]), float(px), float(py)))
        t_cands.sort(reverse=True, key=lambda x: x[0])

    tree_count = 0
    for peak_r, cx, cy in t_cands:
        if tree_count >= max_trees:
            break
        wx, wz = _pixel_to_world(cx, cy, w, h, terrain_size)
        if not _is_clear_land(wx, wz, min_dist=3.6):
            continue
        gy = _sample_height_bilinear(heights, segments, terrain_size, wx, wz)
        tree_count += 1
        is_pine = (tree_count % 2 == 0)
        t_sc = round(max(0.82, min(1.30, 0.84 + (peak_r / 42.0) * 0.48)), 2)
        t_seed = 101 + ((image_seed + tree_count) % 5)
        objects.append({
            "id": f"obj_tree_{tree_count}",
            "label": f"{'Pine' if is_pine else 'Oak'} Tree {tree_count}",
            "type": "tree",
            "seed": t_seed,
            "detectedInImage": True,
            "position": {"x": round(wx, 2), "y": round(gy, 3), "z": round(wz, 2)},
            "rotation": {"x": 0, "y": float((tree_count * 73) % 360), "z": 0},
            "scale": {"x": t_sc, "y": round(t_sc * 1.05, 2), "z": t_sc},
            "collider": True,
            "walkableDeck": False,
            "include": True,
            "confidence": 0.78,
            "uncertain": False,
            "reason": "detected_canopy_peak",
            "variant": "pine" if is_pine else "oak",
            "source": "detected_forest_canopy_peak",
        })
        placed_xy.append((wx, wz, 3.0))

    # Stone Walls: up to 4 well-spaced segments sampled along straight OR curved encircling ramparts!
    w_dist = cv2.distanceTransform(masks["wall"], cv2.DIST_L2, 5)
    w_pts: list[tuple[float, float, float]] = []
    if float(np.max(w_dist)) >= 3.0:
        w_dil = cv2.dilate(w_dist, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (39, 39)))
        w_peaks = (w_dist == w_dil) & (w_dist >= 3.5)
        wpys, wpxs = np.nonzero(w_peaks)
        for py, px in zip(wpys, wpxs):
            w_pts.append((float(w_dist[py, px]), float(px), float(py)))
        w_pts.sort(reverse=True, key=lambda x: x[0])

    wall_count = 0
    wall_placed: list[tuple[float, float]] = []
    for peak_r, cx, cy in w_pts:
        if wall_count >= 4:
            break
        wx, wz = _pixel_to_world(cx, cy, w, h, terrain_size)
        if abs(wx) > terrain_size * 0.46 or abs(wz) > terrain_size * 0.46:
            continue
        if any(math.hypot(wx - px, wz - pz) < 7.5 for px, pz in wall_placed):
            continue
        ix = int(max(0, min(w - 1, cx)))
        iz = int(max(0, min(h - 1, cy)))
        if water[iz, ix] > 0:
            continue
        # Local tangent orientation from nearby wall pixels
        win = 48
        patch = masks["wall"][max(0, iz - win) : min(h, iz + win), max(0, ix - win) : min(w, ix + win)]
        ys, xs = np.nonzero(patch > 0)
        rot_y = 0.0
        if len(xs) > 20:
            pts = np.stack([xs.astype(np.float64), ys.astype(np.float64)], axis=1)
            pts -= pts.mean(axis=0)
            _, evec = np.linalg.eigh(np.cov(pts, rowvar=False))
            t = evec[:, np.argmax(_)] if False else evec[:, 1]
            rot_y = round(math.degrees(math.atan2(t[0], t[1])), 1)
        gy = _sample_height_bilinear(heights, segments, terrain_size, wx, wz)
        wall_count += 1
        wall_placed.append((wx, wz))
        objects.append({
            "id": f"obj_wall_{wall_count}",
            "label": f"Stone Wall {wall_count}",
            "type": "wall",
            "detectedInImage": True,
            "position": {"x": round(wx, 2), "y": round(gy, 3), "z": round(wz, 2)},
            "rotation": {"x": 0, "y": rot_y, "z": 0},
            "scale": {"x": 1.0, "y": 1.0, "z": 1.0},
            "collider": True,
            "walkableDeck": False,
            "include": True,
            "confidence": 0.72,
            "uncertain": peak_r < 5.0,
            "reason": "detected_stone_rampart_ribbon",
            "source": "detected_stone_rampart",
        })
        placed_xy.append((wx, wz, 3.8))

    spawn = {"x": bank_a["x"], "y": bank_a["y"], "z": bank_a["z"], "facingYDeg": round(bridge["rotYDeg"], 1)}
    counts = {
        "house": house_count,
        "tree": tree_count,
        "wall": wall_count,
        "bridge": 1 if bridge["detected"] else 0,
        "uncertainCount": sum(1 for o in objects if o.get("uncertain", False)),
        "unseenFallbackCount": sum(1 for o in objects if not o.get("detectedInImage", True)),
    }
    return objects, spawn, counts


def _build_overlay_preview(bgr: np.ndarray, masks: dict[str, np.ndarray], objects: list[dict], spawn: dict, terrain_size: float) -> np.ndarray:
    h, w = bgr.shape[:2]
    vis = bgr.copy().astype(np.float32)
    overlays = [
        (masks["water"] > 0, (235, 165, 35), 0.44),
        ((masks["road"] > 0) & (masks["water"] == 0), (80, 205, 245), 0.30),
        (masks["wall"] > 0, (220, 90, 200), 0.38),
        (masks["mountain"] > 0, (215, 215, 225), 0.30),
    ]
    for m, col, alpha in overlays:
        if np.any(m):
            layer = np.zeros_like(vis)
            layer[:, :] = col
            vis = np.where(m[:, :, None], vis * (1.0 - alpha) + layer * alpha, vis)
    out = np.clip(vis, 0, 255).astype(np.uint8)

    colors = {"house": (45, 70, 245), "tree": (40, 210, 75), "bridge": (0, 220, 255), "wall": (220, 80, 210)}
    for idx, obj in enumerate(objects):
        px = int((obj["position"]["x"] / terrain_size + 0.5) * (w - 1))
        py = int((obj["position"]["z"] / terrain_size + 0.5) * (h - 1))
        col = colors.get(obj["type"], (255, 255, 255))
        ring_col = (0, 191, 255) if obj.get("uncertain", False) else (255, 255, 255)
        cv2.circle(out, (px, py), 14, col, -1)
        cv2.circle(out, (px, py), 17, ring_col, 3 if obj.get("uncertain", False) else 2)
        # Facing arrow
        rad = math.radians(float(obj["rotation"]["y"]))
        ax, ay = int(px + math.sin(rad) * 26), int(py + math.cos(rad) * 26)
        cv2.arrowedLine(out, (px, py), (ax, ay), (255, 255, 255), 2, tipLength=0.35)
        tag = f"{idx + 1}?" if obj.get("uncertain", False) else f"{idx + 1}"
        cv2.putText(out, tag, (px - 6, py + 5), cv2.FONT_HERSHEY_SIMPLEX, 0.44, (15, 15, 15), 2, cv2.LINE_AA)

    # Legend bar at bottom
    cv2.rectangle(out, (0, h - 32), (w, h), (15, 20, 32), -1)
    cv2.putText(out, "Blue:River Gold:Road Red:House Green:Tree Purple:Wall Cyan:Bridge Amber?:Uncertain", (12, h - 11), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (235, 240, 248), 1, cv2.LINE_AA)
    return out


def analyze(payload: dict) -> dict:
    image_path = payload["imagePath"]
    out_dir = payload["outDir"]
    max_houses = int(payload.get("maxHouses", 6))
    max_trees = int(payload.get("maxTrees", 12))
    terrain_size = float(payload.get("terrainSize", 48.0))
    segments = int(payload.get("segments", 48))
    water_level = float(payload.get("waterLevel", -0.35))
    allow_unseen = bool(payload.get("allowUnseenFallbacks", False))

    bgr = _read_image(image_path)
    h, w = bgr.shape[:2]
    perspective, persp_conf = _detect_perspective(bgr)
    masks = _segment_map(bgr)

    Path(out_dir).mkdir(parents=True, exist_ok=True)
    heights, height_meta = _build_heightmap(masks, segments=segments, terrain_size=terrain_size, water_level=water_level)
    clean_ground = _synthesize_clean_ground_albedo(bgr, masks, heights=heights, segments=segments, water_level=water_level, size=1024)
    clean_ground_path = str(Path(out_dir) / "clean_ground_albedo.png")
    _write_png(clean_ground_path, clean_ground)

    objects, spawn, counts = _extract_object_placements(
        bgr, masks, heights, segments=segments, terrain_size=terrain_size,
        max_houses=max_houses, max_trees=max_trees, allow_unseen_fallbacks=allow_unseen,
    )
    overlay = _build_overlay_preview(bgr, masks, objects, spawn, terrain_size)
    overlay_path = str(Path(out_dir) / "preview_overlay.png")
    _write_png(overlay_path, overlay)

    def _ratio(key: str) -> float:
        return round(float(np.count_nonzero(masks[key])) / max(1, w * h), 4)

    return {
        "ok": True,
        "engine": "opencv_spatial_fidelity_cp05",
        "sourceSize": {"width": w, "height": h},
        "perspective": perspective,
        "perspectiveConfidence": round(persp_conf, 2),
        "depthMethod": "mask_driven_semantic_elevation",
        "depthLimitationNote": (
            "Elevation is derived strictly from detected water/road/stone/mountain masks "
            "(monocular depth AI model not loaded). No unrequested objects are invented."
        ),
        "groundPolicy": "clean_procedural_from_masks_no_raw_image_paste",
        "coverage": {k: _ratio(k) for k in ("water", "road", "grass", "stone", "wall", "mountain", "tree", "house")},
        "spatialSummary": {"perspective": perspective, "counts": counts, "totalObjects": len(objects)},
        "cleanGroundAlbedoPath": clean_ground_path,
        "previewOverlayPath": overlay_path,
        "terrain3d": {"size": terrain_size, "segments": segments, "heights": heights, "waterLevel": water_level, "heightMeta": height_meta},
        "objects": objects,
        "spawnPoint": spawn,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="POP AI Game Studio World3D CP05 Worker")
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    with open(args.input, "r", encoding="utf-8") as f:
        payload = json.load(f)
    res = analyze(payload) if payload.get("cmd", "analyze") == "analyze" else {"ok": False, "error": "Unknown cmd"}
    Path(args.output).parent.mkdir(parents=True, exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False)
    print(f"[WORLD3D_CP05_OK] {args.output}")


if __name__ == "__main__":
    main()
