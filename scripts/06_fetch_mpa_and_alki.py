"""Fetch official Indonesia ALKI (BIG) and Marine Protected Areas (UNEP-WCMC WDPCA) GeoJSONs."""

from pathlib import Path
import geopandas as gpd
import pandas as pd
import requests
from shapely.ops import unary_union
from shapely.validation import make_valid

BASE_DIR = Path(__file__).resolve().parent.parent
ALKI_OUT = BASE_DIR / "data" / "processed" / "indonesia_alki.geojson"
MPA_OUT = BASE_DIR / "data" / "processed" / "indonesia_mpa.geojson"

BIG_ALKI_URL = (
    "https://geoservices.big.go.id/gis/rest/services/PTRA/"
    "Atlas_Pulau_Terluar/MapServer/2/query"
)
WDPCA_MPA_URL = (
    "https://services5.arcgis.com/Mj0hjvkNtV7NRhA7/arcgis/rest/services/"
    "WDPCA_v5/FeatureServer/1/query"
)


def fetch_alki() -> None:
    print("Mengunduh data resmi ALKI dari BIG Geoservices...")
    params = {
        "where": "NAMAOBJ = 'Alur Laut Kepulauan Indonesia'",
        "outFields": "OBJECTID,NAMAOBJ",
        "outSR": "4326",
        "f": "geojson",
    }
    resp = requests.get(BIG_ALKI_URL, params=params, timeout=60)
    resp.raise_for_status()
    data = resp.json()
    features = data.get("features", [])
    if not features:
        raise RuntimeError("Data ALKI kosong dari server BIG.")

    gdf = gpd.GeoDataFrame.from_features(features, crs="EPSG:4326")
    ALKI_OUT.parent.mkdir(parents=True, exist_ok=True)
    gdf.to_file(ALKI_OUT, driver="GeoJSON")
    size_kb = ALKI_OUT.stat().st_size / 1024
    print(f"Berhasil! {len(gdf)} segmen ALKI tersimpan di {ALKI_OUT} ({size_kb:.1f} KB)")


def clean_polygon(geom):
    if geom is None or geom.is_empty:
        return geom
    if not geom.is_valid:
        geom = make_valid(geom)
    if geom.geom_type == "GeometryCollection":
        polys = [g for g in geom.geoms if g.geom_type in ("Polygon", "MultiPolygon")]
        if polys:
            geom = unary_union(polys)
    return geom


def fetch_mpa() -> None:
    print("Mengunduh data Kawasan Konservasi Laut (MPA) Indonesia dari WDPCA...")
    where = "iso3 = 'IDN' AND (realm IN ('Marine', 'Coastal') OR rep_m_area > 0)"
    all_features = []
    offset = 0
    page_size = 200

    while True:
        params = {
            "where": where,
            "outFields": "site_id,name,name_eng,desig_eng,iucn_cat,realm,rep_m_area,no_take,status",
            "outSR": "4326",
            "resultOffset": offset,
            "resultRecordCount": page_size,
            "f": "geojson",
        }
        resp = requests.get(WDPCA_MPA_URL, params=params, timeout=60)
        resp.raise_for_status()
        data = resp.json()
        batch = data.get("features", [])
        if not batch:
            break
        all_features.extend(batch)
        print(f"  - Mengambil {len(all_features)} kawasan konservasi...")
        if len(batch) < page_size and not data.get("exceededTransferLimit"):
            break
        offset += len(batch)

    if not all_features:
        raise RuntimeError("Data MPA Indonesia kosong dari WDPCA.")

    gdf = gpd.GeoDataFrame.from_features(all_features, crs="EPSG:4326")
    gdf["geometry"] = gdf["geometry"].apply(clean_polygon)
    # Sederhanakan sedikit (~500m) agar cepat dimuat di web GIS
    gdf["geometry"] = gdf["geometry"].simplify(tolerance=0.005, preserve_topology=True)
    gdf = gdf[~gdf["geometry"].is_empty].copy()

    MPA_OUT.parent.mkdir(parents=True, exist_ok=True)
    gdf.to_file(MPA_OUT, driver="GeoJSON")
    size_kb = MPA_OUT.stat().st_size / 1024
    print(f"Berhasil! {len(gdf)} kawasan MPA tersimpan di {MPA_OUT} ({size_kb:.1f} KB)")


def main() -> None:
    fetch_alki()
    fetch_mpa()


if __name__ == "__main__":
    main()
