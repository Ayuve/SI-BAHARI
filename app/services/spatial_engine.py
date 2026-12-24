"""Competition-grade Spatial Analysis, DBSCAN Hotspot & Isolation Forest Risk Engine for SI-BAHARI."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import geopandas as gpd
import numpy as np
import pandas as pd
from pyproj import Geod
from shapely.geometry import LineString, Point
from sklearn.cluster import DBSCAN
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

BASE_DIR = Path(__file__).resolve().parent.parent.parent
PROCESSED_DIR = BASE_DIR / "data" / "processed"

# Proyeksi Azimuthal Equidistant berpusat di Indonesia untuk perhitungan jarak metrik akurat
IDN_METRIC_CRS = "+proj=aeqd +lat_0=-2.0 +lon_0=118.0 +datum=WGS84 +units=m +no_defs"
GEOD = Geod(ellps="WGS84")
METERS_PER_NM = 1852.0
PATROL_SPEED_KNOTS = 22.0
ALKI_HALF_WIDTH_NM = 25.0  # Sesuai PP No. 37 Tahun 2002 (25 mil laut dari garis sumbu)


def _load_sar_records(path: Path, is_dark: bool) -> pd.DataFrame:
    if not path.exists():
        return pd.DataFrame()
    raw = json.loads(path.read_text(encoding="utf-8"))
    entries = raw.get("entries", [])
    if not entries:
        return pd.DataFrame()
    dataset_key = next(iter(entries[0].keys()))
    rows = entries[0].get(dataset_key, [])
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows)
    df["is_dark"] = is_dark
    return df


def _load_events(path: Path, expected_type: str) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    raw = json.loads(path.read_text(encoding="utf-8"))
    entries = raw.get("entries", [])
    out = []
    for e in entries:
        pos = e.get("position") or {}
        lat, lon = pos.get("lat"), pos.get("lon")
        if lat is None or lon is None:
            continue
        vessel = e.get("vessel") or {}
        ev_type = e.get("type") or expected_type
        details = e.get(ev_type) or e.get("loitering") or e.get("encounter") or {}
        out.append(
            {
                "event_id": e.get("id"),
                "event_type": ev_type,
                "start": e.get("start"),
                "end": e.get("end"),
                "lat": float(lat),
                "lon": float(lon),
                "vessel_name": vessel.get("name") or "Unknown",
                "ssvid": vessel.get("ssvid") or "-",
                "flag": vessel.get("flag") or "UNKNOWN",
                "vessel_type": vessel.get("type") or "unknown",
                "duration_hours": round(float(details.get("totalTimeHours") or 0.0), 1),
                "avg_speed_knots": round(float(details.get("averageSpeedKnots") or 0.0), 2),
                "shore_km": round(float((e.get("distances") or {}).get("startDistanceFromShoreKm") or 0.0), 1),
                "in_mpa_gfw": bool((e.get("regions") or {}).get("mpa")),
            }
        )
    return out


def _nearest_patrol_base(
    lons: np.ndarray, lats: np.ndarray, bases_gdf: gpd.GeoDataFrame
) -> tuple[list[str], list[float], list[float]]:
    base_names = bases_gdf["name"].tolist()
    base_lons = bases_gdf.geometry.x.to_numpy()
    base_lats = bases_gdf.geometry.y.to_numpy()

    nearest_names: list[str] = []
    nearest_nms: list[float] = []
    etas: list[float] = []

    for lon, lat in zip(lons, lats):
        _, _, dist_m = GEOD.inv(
            np.full_like(base_lons, lon),
            np.full_like(base_lats, lat),
            base_lons,
            base_lats,
        )
        idx = int(np.argmin(dist_m))
        nm = float(dist_m[idx]) / METERS_PER_NM
        nearest_names.append(base_names[idx])
        nearest_nms.append(round(nm, 1))
        etas.append(round(nm / PATROL_SPEED_KNOTS, 1))

    return nearest_names, nearest_nms, etas


def _risk_level(score: int) -> str:
    if score >= 75:
        return "KRITIS"
    if score >= 55:
        return "Tinggi"
    if score >= 35:
        return "Sedang"
    return "Rendah"


def _compute_local_dark_ratio(
    dark_xy: np.ndarray, matched_xy: np.ndarray, radius_m: float = 25000.0
) -> np.ndarray:
    """Compute fraction of unmatched SAR points within 25 km radius vs total SAR traffic."""
    r2 = radius_m**2
    ratios = np.ones(len(dark_xy), dtype=float)
    has_matched = len(matched_xy) > 0
    for i in range(len(dark_xy)):
        d_dark = int(np.sum(np.sum((dark_xy - dark_xy[i]) ** 2, axis=1) <= r2))
        d_match = (
            int(np.sum(np.sum((matched_xy - dark_xy[i]) ** 2, axis=1) <= r2))
            if has_matched
            else 0
        )
        ratios[i] = d_dark / max(d_dark + d_match, 1)
    return ratios


def _compute_nearest_event_km(dark_xy: np.ndarray, event_xy: np.ndarray) -> np.ndarray:
    if len(event_xy) == 0:
        return np.full(len(dark_xy), 100.0)
    dists = np.empty(len(dark_xy), dtype=float)
    for i in range(len(dark_xy)):
        d_km = np.sqrt(np.min(np.sum((event_xy - dark_xy[i]) ** 2, axis=1))) / 1000.0
        dists[i] = min(float(d_km), 150.0)
    return dists


def build_spatial_analytics(period_label: str | None = None) -> dict[str, Any]:
    """Run spatial enrichment, coastline filtering, DBSCAN hotspots, and Isolation Forest scoring."""
    eez = gpd.read_file(PROCESSED_DIR / "indonesia_eez.geojson").to_crs(epsg=4326)
    outer_borders_path = PROCESSED_DIR / "indonesia_outer_borders.geojson"
    wpp = gpd.read_file(PROCESSED_DIR / "indonesia_wpp.geojson").to_crs(epsg=4326)
    mpa = gpd.read_file(PROCESSED_DIR / "indonesia_mpa.geojson").to_crs(epsg=4326)
    alki = gpd.read_file(PROCESSED_DIR / "indonesia_alki.geojson").to_crs(epsg=4326)
    bases = gpd.read_file(PROCESSED_DIR / "patrol_bases.geojson").to_crs(epsg=4326)

    # Ekstrak 6.150+ kontur garis pantai pulau Indonesia dari interior rings EEZ untuk jarak pesisir
    eez_poly = eez.geometry.iloc[0]
    shore_lines = [LineString(ring) for ring in getattr(eez_poly, "interiors", [])]
    shores_metric = (
        gpd.GeoDataFrame(geometry=shore_lines, crs="EPSG:4326").to_crs(IDN_METRIC_CRS)
        if shore_lines
        else gpd.GeoDataFrame(geometry=[], crs=IDN_METRIC_CRS)
    )

    if outer_borders_path.exists():
        outer_borders = gpd.read_file(outer_borders_path).to_crs(IDN_METRIC_CRS)
        eez_metric_boundary = outer_borders.geometry.union_all()
    else:
        eez_metric_boundary = eez.to_crs(IDN_METRIC_CRS).geometry.boundary.union_all()

    alki_metric_union = alki.to_crs(IDN_METRIC_CRS).geometry.union_all()
    wpp_clean = wpp[["wpp_code", "wpp_id", "region_name", "geometry"]].copy()
    mpa_clean = mpa[["name", "desig_eng", "no_take", "geometry"]].rename(
        columns={"name": "mpa_name"}
    )

    # 1. Load SAR Dark (unmatched) & Matched (AIS)
    df_dark = _load_sar_records(PROCESSED_DIR / "sample_sar_indonesia.json", is_dark=True)
    df_matched = _load_sar_records(
        PROCESSED_DIR / "sample_sar_matched_indonesia.json", is_dark=False
    )

    # 2. Load Events (Loitering & Encounters)
    loitering_list = _load_events(PROCESSED_DIR / "sample_events_indonesia.json", "loitering")
    encounter_list = _load_events(
        PROCESSED_DIR / "sample_encounters_indonesia.json", "encounter"
    )
    all_events = loitering_list + encounter_list
    events_gdf = (
        gpd.GeoDataFrame(
            all_events,
            geometry=[Point(e["lon"], e["lat"]) for e in all_events],
            crs="EPSG:4326",
        )
        if all_events
        else gpd.GeoDataFrame(columns=["geometry"], crs="EPSG:4326")
    )

    matched_wpp_counts: dict[str, int] = {}
    matched_xy = np.empty((0, 2), dtype=float)
    if not df_matched.empty:
        matched_gdf = gpd.GeoDataFrame(
            df_matched,
            geometry=gpd.points_from_xy(df_matched["lon"], df_matched["lat"]),
            crs="EPSG:4326",
        )
        matched_metric = matched_gdf.to_crs(IDN_METRIC_CRS)
        matched_xy = np.column_stack(
            [matched_metric.geometry.x.to_numpy(), matched_metric.geometry.y.to_numpy()]
        )
        matched_joined = gpd.sjoin(matched_gdf, wpp_clean, how="left", predicate="within")
        matched_joined = matched_joined[~matched_joined.index.duplicated(keep="first")]
        matched_wpp_counts = (
            matched_joined.groupby("wpp_code")["detections"].sum().astype(int).to_dict()
        )

    # 3. Spatial Enrichment untuk Dark Vessels
    dark_gdf = gpd.GeoDataFrame(
        df_dark,
        geometry=gpd.points_from_xy(df_dark["lon"], df_dark["lat"]),
        crs="EPSG:4326",
    ).reset_index(drop=True)

    dark_gdf = gpd.sjoin(dark_gdf, wpp_clean, how="left", predicate="within")
    dark_gdf = dark_gdf[~dark_gdf.index.duplicated(keep="first")].drop(
        columns=["index_right"], errors="ignore"
    )
    dark_gdf = gpd.sjoin(dark_gdf, mpa_clean, how="left", predicate="within")
    dark_gdf = dark_gdf[~dark_gdf.index.duplicated(keep="first")].drop(
        columns=["index_right"], errors="ignore"
    )

    dark_metric = dark_gdf.to_crs(IDN_METRIC_CRS)
    dist_eez_nm = (dark_metric.geometry.distance(eez_metric_boundary) / METERS_PER_NM).to_numpy()
    dist_alki_nm = (dark_metric.geometry.distance(alki_metric_union) / METERS_PER_NM).to_numpy()

    # Jarak ke garis pantai / pulau terdekat (R-tree sjoin_nearest)
    if not shores_metric.empty:
        shore_join = gpd.sjoin_nearest(
            dark_metric[["geometry"]], shores_metric, how="left", distance_col="shore_m"
        )
        shore_join = shore_join[~shore_join.index.duplicated(keep="first")]
        dist_shore_nm = (shore_join["shore_m"].to_numpy()) / METERS_PER_NM
    else:
        dist_shore_nm = np.full(len(dark_gdf), 30.0)

    dark_xy = np.column_stack(
        [dark_metric.geometry.x.to_numpy(), dark_metric.geometry.y.to_numpy()]
    )
    event_xy = (
        np.column_stack(
            [
                events_gdf.to_crs(IDN_METRIC_CRS).geometry.x.to_numpy(),
                events_gdf.to_crs(IDN_METRIC_CRS).geometry.y.to_numpy(),
            ]
        )
        if not events_gdf.empty
        else np.empty((0, 2), dtype=float)
    )

    local_dark_ratio = _compute_local_dark_ratio(dark_xy, matched_xy, radius_m=25000.0)
    nearest_event_km = _compute_nearest_event_km(dark_xy, event_xy)

    # 4. DBSCAN Spatial Hotspot Clustering khusus perairan lepas pantai (> 12 NM)
    offshore_mask = dist_shore_nm > 12.0
    dbscan_labels = np.full(len(dark_gdf), -1, dtype=int)
    if int(np.sum(offshore_mask)) >= 5:
        offshore_labels = DBSCAN(eps=18520.0, min_samples=5).fit_predict(dark_xy[offshore_mask])
        dbscan_labels[offshore_mask] = offshore_labels

    # 5. Unsupervised ML Anomaly Detection (Isolation Forest)
    in_mpa_arr = (
        dark_gdf["mpa_name"].fillna("").str.len().to_numpy() > 0
    ).astype(float)
    det_arr = dark_gdf["detections"].fillna(1).to_numpy(dtype=float)

    features_matrix = np.column_stack(
        [
            dist_shore_nm,
            dist_eez_nm,
            dist_alki_nm,
            local_dark_ratio,
            det_arr,
            nearest_event_km,
            in_mpa_arr,
        ]
    )
    scaler = StandardScaler()
    x_scaled = scaler.fit_transform(features_matrix)
    iso = IsolationForest(n_estimators=200, contamination=0.12, random_state=42)
    iso.fit(x_scaled)
    # decision_function: nilai lebih kecil (negatif) = lebih anomali -> balik & normalisasi ke 0..100
    raw_anom = -iso.decision_function(x_scaled)
    p5, p99 = np.percentile(raw_anom, [2, 99])
    ml_anomaly_scores = np.clip((raw_anom - p5) / max(p99 - p5, 1e-6) * 100.0, 0.0, 100.0)

    base_names, base_nms, base_etas = _nearest_patrol_base(
        dark_gdf["lon"].to_numpy(), dark_gdf["lat"].to_numpy(), bases
    )

    # 6. Gabungkan Rule-Based Domain Score (70%) + ML Isolation Forest Score (30%)
    rule_scores: list[int] = []
    hybrid_scores: list[int] = []
    risk_levels: list[str] = []
    risk_reasons: list[str] = []
    outside_alki_flags: list[bool] = []
    in_mpa_flags: list[bool] = []
    frontier_flags: list[bool] = []
    coastal_flags: list[bool] = []
    hotspot_flags: list[bool] = []

    for idx, row in enumerate(dark_gdf.itertuples()):
        r_score = 25
        reasons = ["Terdeteksi satelit SAR tanpa sinyal AIS (+25)"]

        d_shore = float(dist_shore_nm[idx])
        is_coastal = d_shore <= 12.0
        coastal_flags.append(is_coastal)

        in_mpa = bool(in_mpa_arr[idx] > 0)
        in_mpa_flags.append(in_mpa)
        if in_mpa:
            no_take = str(getattr(row, "no_take", "")).lower() in ("all", "part")
            pts = 30 if no_take else 25
            r_score += pts
            reasons.append(f"Masuk Kawasan Konservasi Laut: {row.mpa_name} (+{pts})")

        if is_coastal and not in_mpa:
            r_score -= 20
            reasons.append(
                f"Zona pesisir ({d_shore:.1f} NM dari pantai, indikasi kapal lokal non-AIS) (-20)"
            )
        elif d_shore > 24.0:
            r_score += 15
            reasons.append(f"Perairan lepas pantai ({d_shore:.1f} NM dari garis pantai) (+15)")

        d_eez = float(dist_eez_nm[idx])
        is_frontier = d_eez <= 60.0 and not is_coastal
        frontier_flags.append(is_frontier)
        if is_frontier:
            r_score += 25
            reasons.append(f"Zona perbatasan terluar ZEE ({d_eez:.1f} NM dari batas) (+25)")

        d_alki = float(dist_alki_nm[idx])
        outside_alki = d_alki > ALKI_HALF_WIDTH_NM
        outside_alki_flags.append(outside_alki)
        if outside_alki and not is_coastal:
            r_score += 10
            reasons.append(f"Di luar koridor resmi ALKI ({d_alki:.1f} NM dari sumbu) (+10)")

        is_hotspot = int(dbscan_labels[idx]) >= 0
        hotspot_flags.append(is_hotspot)
        near_ev = float(nearest_event_km[idx]) <= 15.0
        if is_hotspot or near_ev:
            r_score += 15
            tag = "Hotspot DBSCAN lepas pantai" if is_hotspot else "Dekat Event Loitering/Encounter"
            reasons.append(f"{tag} (rasio dark lokal {local_dark_ratio[idx]*100:.0f}%) (+15)")

        r_score = max(0, min(100, r_score))
        ml_s = float(ml_anomaly_scores[idx])
        final_s = int(round(0.70 * r_score + 0.30 * ml_s))
        final_s = max(0, min(100, final_s))

        reasons.append(f"Skor Anomali Isolation Forest: {ml_s:.0f}/100 (bobot 30%)")

        rule_scores.append(r_score)
        hybrid_scores.append(final_s)
        risk_levels.append(_risk_level(final_s))
        risk_reasons.append(" • ".join(reasons))

    dark_gdf["alert_id"] = [f"DV-{i+1:04d}" for i in range(len(dark_gdf))]
    dark_gdf["wpp_code"] = dark_gdf["wpp_code"].fillna("Luar/Perbatasan WPP")
    dark_gdf["wpp_id"] = dark_gdf["wpp_id"].fillna("-")
    dark_gdf["region_name"] = dark_gdf["region_name"].fillna("Perairan ZEE Indonesia")
    dark_gdf["mpa_name"] = dark_gdf["mpa_name"].fillna("")
    dark_gdf["in_mpa"] = in_mpa_flags
    dark_gdf["outside_alki"] = outside_alki_flags
    dark_gdf["is_frontier"] = frontier_flags
    dark_gdf["is_coastal"] = coastal_flags
    dark_gdf["is_hotspot"] = hotspot_flags
    dark_gdf["dbscan_cluster"] = dbscan_labels.astype(int)
    dark_gdf["dist_shore_nm"] = np.round(dist_shore_nm, 1)
    dark_gdf["dist_eez_nm"] = np.round(dist_eez_nm, 1)
    dark_gdf["dist_alki_nm"] = np.round(dist_alki_nm, 1)
    dark_gdf["local_dark_ratio_pct"] = np.round(local_dark_ratio * 100.0, 1)
    dark_gdf["nearest_event_km"] = np.round(nearest_event_km, 1)
    dark_gdf["nearest_base"] = base_names
    dark_gdf["nearest_base_nm"] = base_nms
    dark_gdf["patrol_eta_hours"] = base_etas
    dark_gdf["rule_score"] = rule_scores
    dark_gdf["ml_anomaly_score"] = np.round(ml_anomaly_scores, 1)
    dark_gdf["risk_score"] = hybrid_scores
    dark_gdf["risk_level"] = risk_levels
    dark_gdf["risk_reasons"] = risk_reasons
    dark_gdf["status"] = "Baru"

    dark_sorted = dark_gdf.sort_values(
        by=["risk_score", "ml_anomaly_score", "dist_eez_nm"], ascending=[False, False, True]
    ).copy()

    dark_out_cols = [
        "alert_id", "date", "detections", "lat", "lon", "wpp_code", "wpp_id", "region_name",
        "in_mpa", "mpa_name", "outside_alki", "is_frontier", "is_coastal", "is_hotspot",
        "dbscan_cluster", "dist_shore_nm", "dist_eez_nm", "dist_alki_nm",
        "local_dark_ratio_pct", "nearest_event_km", "nearest_base", "nearest_base_nm",
        "patrol_eta_hours", "rule_score", "ml_anomaly_score", "risk_score",
        "risk_level", "risk_reasons", "status", "geometry",
    ]
    dark_sorted[dark_out_cols].to_file(
        PROCESSED_DIR / "alerts_dark_vessels.geojson", driver="GeoJSON"
    )

    # 7. Enrich Events (Loitering & Encounters)
    if not events_gdf.empty:
        ev_j = gpd.sjoin(events_gdf, wpp_clean, how="left", predicate="within")
        ev_j = ev_j[~ev_j.index.duplicated(keep="first")].drop(
            columns=["index_right"], errors="ignore"
        )
        ev_j = gpd.sjoin(ev_j, mpa_clean, how="left", predicate="within")
        ev_j = ev_j[~ev_j.index.duplicated(keep="first")].drop(
            columns=["index_right"], errors="ignore"
        )
        ev_metric = ev_j.to_crs(IDN_METRIC_CRS)
        ev_dist_alki = ev_metric.geometry.distance(alki_metric_union) / METERS_PER_NM
        ev_bases, ev_nms, ev_etas = _nearest_patrol_base(
            ev_j["lon"].to_numpy(), ev_j["lat"].to_numpy(), bases
        )

        ev_scores, ev_levels, ev_reasons = [], [], []
        for idx, row in enumerate(ev_j.itertuples()):
            is_foreign = row.flag not in ("IDN", "UNKNOWN", None)
            s = 35 if row.event_type == "encounter" else 25
            rs = [f"Event {row.event_type.upper()} ({row.duration_hours} jam) (+{s})"]
            if is_foreign:
                s += 25
                rs.append(f"Kapal berbendera asing: {row.flag} (+25)")
            elif row.flag == "UNKNOWN":
                s += 20
                rs.append("Identitas bendera tidak diketahui (+20)")
            if isinstance(row.mpa_name, str) and row.mpa_name:
                s += 25
                rs.append(f"Di dalam MPA: {row.mpa_name} (+25)")
            if float(ev_dist_alki.iloc[idx]) > ALKI_HALF_WIDTH_NM:
                s += 15
                rs.append("Di luar koridor resmi ALKI (+15)")
            s = min(100, s)
            ev_scores.append(s)
            ev_levels.append(_risk_level(s))
            ev_reasons.append(" • ".join(rs))

        ev_j["wpp_code"] = ev_j["wpp_code"].fillna("Luar/Perbatasan WPP")
        ev_j["mpa_name"] = ev_j["mpa_name"].fillna("")
        ev_j["in_mpa"] = ev_j["mpa_name"].str.len() > 0
        ev_j["dist_alki_nm"] = np.round(ev_dist_alki.to_numpy(), 1)
        ev_j["nearest_base"] = ev_bases
        ev_j["nearest_base_nm"] = ev_nms
        ev_j["patrol_eta_hours"] = ev_etas
        ev_j["risk_score"] = ev_scores
        ev_j["risk_level"] = ev_levels
        ev_j["risk_reasons"] = ev_reasons
        ev_j["status"] = "Baru"
        ev_j = ev_j.sort_values(by="risk_score", ascending=False)
        ev_j.to_file(PROCESSED_DIR / "alerts_events.geojson", driver="GeoJSON")
    else:
        ev_j = gpd.GeoDataFrame()

    # 8. Build Summary & Model Diagnostics
    wpp_stats = []
    for _, wrow in wpp_clean.iterrows():
        code = wrow["wpp_code"]
        sub_d = dark_sorted[dark_sorted["wpp_code"] == code]
        dark_det = int(sub_d["detections"].sum()) if not sub_d.empty else 0
        matched_det = int(matched_wpp_counts.get(code, 0))
        total_det = dark_det + matched_det
        dark_ratio = round((dark_det / total_det * 100.0), 1) if total_det > 0 else 0.0
        sub_ev = ev_j[ev_j["wpp_code"] == code] if not ev_j.empty else gpd.GeoDataFrame()
        wpp_stats.append(
            {
                "wpp_code": code,
                "wpp_id": wrow["wpp_id"],
                "region_name": wrow["region_name"],
                "dark_vessels": int(len(sub_d)),
                "dark_detections": dark_det,
                "ais_matched_detections": matched_det,
                "dark_ratio_pct": dark_ratio,
                "mpa_intrusions": int(sub_d["in_mpa"].sum()) if not sub_d.empty else 0,
                "critical_or_high": int(
                    sub_d["risk_level"].isin(["KRITIS", "Tinggi"]).sum()
                )
                if not sub_d.empty
                else 0,
                "avg_risk_score": round(float(sub_d["risk_score"].mean()), 1)
                if not sub_d.empty
                else 0.0,
                "events_count": int(len(sub_ev)),
            }
        )

    wpp_stats.sort(key=lambda x: (x["critical_or_high"], x["dark_vessels"]), reverse=True)

    daily_trend = (
        dark_sorted.groupby("date")["detections"]
        .agg(points="count", detections="sum")
        .reset_index()
        .sort_values("date")
        .to_dict(orient="records")
    )

    flag_breakdown = (
        ev_j.groupby("flag")
        .size()
        .reset_index(name="count")
        .sort_values("count", ascending=False)
        .head(10)
        .to_dict(orient="records")
        if not ev_j.empty
        else []
    )

    total_dark_pts = int(len(dark_sorted))
    total_matched_det = int(df_matched["detections"].sum()) if not df_matched.empty else 0
    total_dark_det = int(dark_sorted["detections"].sum()) if not dark_sorted.empty else 0
    overall_dark_ratio = (
        round(total_dark_det / (total_dark_det + total_matched_det) * 100.0, 1)
        if (total_dark_det + total_matched_det) > 0
        else 0.0
    )
    n_clusters = int(len(set(dbscan_labels) - {-1}))
    if period_label:
        computed_period = period_label
    else:
        sar_dates = dark_sorted["date"].dropna().astype(str) if not dark_sorted.empty else pd.Series(dtype=str)
        sar_period = (
            f"{sar_dates.min()} s.d. {sar_dates.max()} (SAR)"
            if not sar_dates.empty
            else "- (SAR)"
        )
        ev_ends = (
            ev_j["end"].dropna().astype(str).str.slice(0, 10)
            if not ev_j.empty and "end" in ev_j.columns
            else pd.Series(dtype=str)
        )
        if not ev_ends.empty:
            ev_max = ev_ends.max()
            ev_starts = ev_j["start"].dropna().astype(str).str.slice(0, 10)
            recent_starts = ev_starts[ev_starts >= f"{int(ev_max[:4]) - 1}-01-01"]
            ev_min = recent_starts.min() if not recent_starts.empty else ev_max
            ev_period = f"{ev_min} s.d. {ev_max} (Events)"
        else:
            ev_period = "- (Events)"
        computed_period = f"{sar_period} & {ev_period}"

    summary = {
        "period": computed_period,
        "model_info": {
            "scoring_formula": "0.70 * Rule-Based Domain Score + 0.30 * Isolation Forest Anomaly Score",
            "dbscan_offshore_hotspots": n_clusters,
            "coastal_points_exempted_lt12nm": int(dark_sorted["is_coastal"].sum()),
        },
        "totals": {
            "dark_vessel_points": total_dark_pts,
            "dark_detections": total_dark_det,
            "ais_matched_detections": total_matched_det,
            "overall_dark_ratio_pct": overall_dark_ratio,
            "critical_alerts": int((dark_sorted["risk_level"] == "KRITIS").sum()),
            "high_alerts": int((dark_sorted["risk_level"] == "Tinggi").sum()),
            "medium_alerts": int((dark_sorted["risk_level"] == "Sedang").sum()),
            "low_alerts": int((dark_sorted["risk_level"] == "Rendah").sum()),
            "mpa_intrusions": int(dark_sorted["in_mpa"].sum()),
            "outside_alki": int(dark_sorted["outside_alki"].sum()),
            "frontier_alerts": int(dark_sorted["is_frontier"].sum()),
            "events_total": int(len(ev_j)) if not ev_j.empty else 0,
            "encounters_count": int((ev_j["event_type"] == "encounter").sum())
            if not ev_j.empty
            else 0,
            "loitering_count": int((ev_j["event_type"] == "loitering").sum())
            if not ev_j.empty
            else 0,
        },
        "wpp_ranking": wpp_stats,
        "daily_trend": daily_trend,
        "event_flags_top10": flag_breakdown,
    }

    (PROCESSED_DIR / "analytics_summary.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return summary
