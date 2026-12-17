"""CFAR-inspired Sentinel-1 SAR Computer Vision detector for ships and oil spill candidates."""

from __future__ import annotations

import math
import uuid
from pathlib import Path
from typing import Any

import cv2
import geopandas as gpd
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.features import rasterize
from shapely.geometry import Polygon, box

BASE_DIR = Path(__file__).resolve().parent.parent.parent
PREVIEW_DIR = BASE_DIR / "data" / "processed" / "cv_previews"
LAND_MASK_PATH = BASE_DIR / "data" / "processed" / "regional_land_mask.geojson"
IDN_METRIC_CRS = "+proj=aeqd +lat_0=-2.0 +lon_0=118.0 +datum=WGS84 +units=m +no_defs"

_LAND_GDF_CACHE: gpd.GeoDataFrame | None = None


def _get_land_gdf() -> gpd.GeoDataFrame | None:
    global _LAND_GDF_CACHE
    if _LAND_GDF_CACHE is None and LAND_MASK_PATH.exists():
        _LAND_GDF_CACHE = gpd.read_file(LAND_MASK_PATH).to_crs("EPSG:4326")
    return _LAND_GDF_CACHE


def _build_vector_land_mask(
    shape_hw: tuple[int, int], transform: rasterio.Affine, crs: Any, buffer_m: float = 250.0
) -> np.ndarray:
    """Rasterize buffered land polygons onto the SAR grid (True = land, False = sea)."""
    land_gdf = _get_land_gdf()
    if land_gdf is None or land_gdf.empty:
        return np.zeros(shape_hw, dtype=bool)

    # Compute WGS84 bounds of the raster
    h, w = shape_hw
    corners_x = [0, w, w, 0]
    corners_y = [0, 0, h, h]
    xs, ys = rasterio.transform.xy(transform, corners_y, corners_x)
    if crs and str(crs).upper() != "EPSG:4326":
        tf = Transformer.from_crs(crs, "EPSG:4326", always_xy=True)
        xs, ys = tf.transform(xs, ys)
    bbox_wgs = box(min(xs) - 0.05, min(ys) - 0.05, max(xs) + 0.05, max(ys) + 0.05)

    local_land = land_gdf.clip(bbox_wgs)
    if local_land.empty:
        return np.zeros(shape_hw, dtype=bool)

    # Buffer coastline slightly in metric CRS to exclude piers and shoreline clutter
    local_land_m = local_land.to_crs(IDN_METRIC_CRS)
    local_land_m["geometry"] = local_land_m.geometry.buffer(buffer_m)
    target_crs = crs if crs else "EPSG:4326"
    local_land_raster = local_land_m.to_crs(target_crs)

    burned = rasterize(
        [(geom, 1) for geom in local_land_raster.geometry if geom and not geom.is_empty],
        out_shape=shape_hw,
        transform=transform,
        fill=0,
        dtype=np.uint8,
    )
    return burned == 1


def _pixel_size_meters(transform: rasterio.Affine, crs: Any, center_lat: float) -> float:
    px = abs(transform.a)
    py = abs(transform.e)
    if crs and crs.is_geographic:
        m_per_deg_lat = 111132.0
        m_per_deg_lon = 111320.0 * math.cos(math.radians(center_lat))
        return 0.5 * (px * m_per_deg_lon + py * m_per_deg_lat)
    return 0.5 * (px + py)


def analyze_sar_geotiff(
    tif_path: Path,
    ship_snr_db: float = 13.0,
    oil_drop_db: float = 5.5,
    max_ship_area_px: int = 120,
) -> dict[str, Any]:
    """Detect bright vessel targets and elongated dark oil-spill anomalies from a SAR GeoTIFF."""
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    scan_id = uuid.uuid4().hex[:10]

    with rasterio.open(tif_path) as src:
        band = src.read(1).astype(np.float32)
        transform = src.transform
        crs = src.crs
        bounds = src.bounds
        nodata = src.nodata

    valid_mask = np.isfinite(band) & (band > 0)
    if nodata is not None:
        valid_mask &= band != nodata

    if not np.any(valid_mask):
        raise ValueError("GeoTIFF tidak memiliki piksel backscatter valid (> 0).")

    # Coordinate transformer to WGS84 (EPSG:4326)
    to_wgs84 = None
    if crs and str(crs).upper() != "EPSG:4326":
        to_wgs84 = Transformer.from_crs(crs, "EPSG:4326", always_xy=True)

    def px_to_lonlat(col: float, row: float) -> tuple[float, float]:
        x, y = rasterio.transform.xy(transform, row, col, offset="center")
        if to_wgs84 is not None:
            x, y = to_wgs84.transform(x, y)
        return float(x), float(y)

    c_lon, c_lat = px_to_lonlat(band.shape[1] / 2.0, band.shape[0] / 2.0)
    px_m = _pixel_size_meters(transform, crs, c_lat)

    # Vector land mask (Natural Earth 1:10m + 250m coastal buffer) + radiometric fallback
    vector_land_mask = _build_vector_land_mask(band.shape, transform, crs, buffer_m=250.0)
    sea_valid_mask = valid_mask & (~vector_land_mask)
    if not np.any(sea_valid_mask):
        sea_valid_mask = valid_mask

    # 1. Convert linear VV to decibels (dB)
    safe_band = np.where(valid_mask, np.clip(band, 1e-6, None), 1e-6)
    db = 10.0 * np.log10(safe_band)
    sea_median_db = float(np.median(db[sea_valid_mask]))

    # Local adaptive background (CFAR-style clutter estimation)
    db_filled = np.where(valid_mask, db, sea_median_db).astype(np.float32)
    local_bg = cv2.GaussianBlur(db_filled, (31, 31), sigmaX=9.0)
    # Gabungkan Vector Land Mask + radiometric guard untuk membuang dermaga/daratan
    sea_only_mask = sea_valid_mask & (local_bg <= sea_median_db + 5.5)
    diff_bright = db_filled - local_bg
    diff_dark = local_bg - db_filled

    # 2. Ship candidate detection (bright metallic scatterers on open water)
    ship_mask = (
        sea_only_mask
        & (diff_bright >= ship_snr_db)
        & (db_filled >= sea_median_db + 9.0)
        & (band >= 0.25)
    ).astype(np.uint8)
    ship_mask = cv2.dilate(ship_mask, np.ones((2, 2), np.uint8), iterations=1)

    num_labels, _, stats, centroids = cv2.connectedComponentsWithStats(ship_mask, connectivity=8)
    ship_features = []
    ship_boxes = []

    for lbl in range(1, num_labels):
        x, y, w, h, area = [int(v) for v in stats[lbl]]
        est_length_m = round(max(w, h) * px_m, 1)
        if area < 2 or area > max_ship_area_px or est_length_m > 420.0:
            continue
        cx, cy = float(centroids[lbl][0]), float(centroids[lbl][1])
        lon, lat = px_to_lonlat(cx, cy)
        patch = diff_bright[y : y + h, x : x + w]
        peak_snr = float(np.max(patch)) if patch.size else 0.0

        ship_boxes.append((x, y, w, h, peak_snr))
        ship_features.append(
            {
                "type": "Feature",
                "properties": {
                    "kind": "ship_candidate",
                    "id": f"CV-SHIP-{len(ship_features)+1:03d}",
                    "area_px": area,
                    "est_length_m": est_length_m,
                    "snr_db": round(peak_snr, 2),
                    "lat": round(lat, 5),
                    "lon": round(lon, 5),
                },
                "geometry": {"type": "Point", "coordinates": [lon, lat]},
            }
        )

    # 3. Oil spill candidate detection (elongated dark backscatter damping on open water)
    dark_mask = (
        sea_only_mask
        & (diff_dark >= oil_drop_db)
        & (db_filled <= sea_median_db - 4.0)
    ).astype(np.uint8)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    dark_mask = cv2.morphologyEx(dark_mask, cv2.MORPH_CLOSE, kernel)
    dark_mask = cv2.morphologyEx(dark_mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))

    contours, _ = cv2.findContours(dark_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    oil_features = []
    oil_contours_draw = []

    for cnt in contours:
        area_px = cv2.contourArea(cnt)
        if area_px < 40:
            continue
        rect = cv2.minAreaRect(cnt)
        rw, rh = rect[1]
        if rw <= 0 or rh <= 0:
            continue
        elongation = max(rw, rh) / min(rw, rh)
        # Filter look-alikes: prefer elongated slicks (>= 1.5x) or sizable dark anomalies (>= 180 px)
        if elongation < 1.5 and area_px < 180:
            continue

        approx = cv2.approxPolyDP(cnt, epsilon=1.5, closed=True)
        if len(approx) < 3:
            continue
        ring = [px_to_lonlat(float(pt[0][0]), float(pt[0][1])) for pt in approx]
        ring.append(ring[0])
        poly = Polygon(ring)
        if not poly.is_valid or poly.is_empty:
            continue

        area_km2 = float(
            gpd.GeoSeries([poly], crs="EPSG:4326").to_crs(IDN_METRIC_CRS).area.iloc[0]
        ) / 1e6

        oil_contours_draw.append(cnt)
        oil_features.append(
            {
                "type": "Feature",
                "properties": {
                    "kind": "oil_spill_candidate",
                    "id": f"CV-OIL-{len(oil_features)+1:03d}",
                    "area_px": int(area_px),
                    "area_km2": round(area_km2, 3),
                    "elongation": round(elongation, 2),
                },
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[list(c) for c in poly.exterior.coords]],
                },
            }
        )

    # 4. Render high-contrast preview PNG with detections overlaid
    vmin, vmax = np.percentile(db_filled[valid_mask], [2, 99.2])
    norm = np.clip((db_filled - vmin) / max(vmax - vmin, 1e-3), 0.0, 1.0)
    gray_u8 = (norm * 255).astype(np.uint8)
    preview_bgr = cv2.cvtColor(gray_u8, cv2.COLOR_GRAY2BGR)

    for cnt in oil_contours_draw:
        cv2.drawContours(preview_bgr, [cnt], -1, (0, 165, 255), 2)

    for x, y, w, h, _ in ship_boxes:
        pad = 4
        cv2.rectangle(
            preview_bgr,
            (max(0, x - pad), max(0, y - pad)),
            (min(preview_bgr.shape[1] - 1, x + w + pad), min(preview_bgr.shape[0] - 1, y + h + pad)),
            (60, 76, 255),
            2,
        )

    preview_path = PREVIEW_DIR / f"scan_{scan_id}.png"
    cv2.imwrite(str(preview_path), preview_bgr)

    # Compute geographic bounding box in WGS84
    min_lon, min_lat = px_to_lonlat(0, band.shape[0] - 1)
    max_lon, max_lat = px_to_lonlat(band.shape[1] - 1, 0)

    return {
        "scan_id": scan_id,
        "filename": tif_path.name,
        "shape": [int(band.shape[0]), int(band.shape[1])],
        "pixel_resolution_m": round(px_m, 1),
        "sea_median_db": round(sea_median_db, 2),
        "bounds_wgs84": [
            [min(min_lat, max_lat), min(min_lon, max_lon)],
            [max(min_lat, max_lat), max(min_lon, max_lon)],
        ],
        "preview_url": f"/api/cv/previews/scan_{scan_id}.png",
        "counts": {
            "ship_candidates": len(ship_features),
            "oil_spill_candidates": len(oil_features),
        },
        "note": (
            "Deteksi menggunakan ambang adaptif lokal (CFAR-inspired) pada citra Sentinel-1 SAR (dB). "
            "Kandidat struktur darat permanen di tepi pantai disaring berdasarkan batas luas objek, dan "
            "kandidat oil spill disaring berdasarkan elongasi untuk mengurangi look-alike angin tenang."
        ),
        "geojson": {
            "type": "FeatureCollection",
            "features": ship_features + oil_features,
        },
    }
