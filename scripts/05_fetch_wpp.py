"""Fetch real WPP-NRI (571-718) GeoJSON boundaries from jalesveva/jayamahe GitHub archive."""

import csv
import io
import json
import zipfile
from pathlib import Path
import geopandas as gpd
import requests
from shapely.geometry import Polygon, shape
from shapely.ops import unary_union
from shapely.validation import make_valid

BASE_DIR = Path(__file__).resolve().parent.parent
OUT_PATH = BASE_DIR / "data" / "processed" / "indonesia_wpp.geojson"
ZIP_URL = "https://github.com/jalesveva/jayamahe/archive/refs/heads/master.zip"

WPP_NAMES = {
    "571": "Selat Malaka dan Laut Andaman",
    "572": "Samudera Hindia sebelah Barat Sumatera dan Selat Sunda",
    "573": "Samudera Hindia sebelah Selatan Jawa hingga Selatan Nusa Tenggara, Laut Sawu, dan Laut Timor bagian Barat",
    "711": "Selat Karimata, Laut Natuna, dan Laut China Selatan",
    "712": "Laut Jawa",
    "713": "Selat Makassar, Teluk Bone, Laut Flores, dan Laut Bali",
    "714": "Teluk Tolo dan Laut Banda",
    "715": "Teluk Tomini, Laut Maluku, Laut Halmahera, Laut Seram, dan Teluk Berau",
    "716": "Laut Sulawesi dan sebelah Utara Pulau Halmahera",
    "717": "Teluk Cenderawasih dan Samudera Pasifik",
    "718": "Laut Aru, Laut Arafuru, dan Laut Timor bagian Timur",
}


def parse_geojson_geometry(data: dict):
    gtype = data.get("type")
    if gtype == "FeatureCollection":
        geoms = [shape(f["geometry"]) for f in data.get("features", []) if f.get("geometry")]
        return unary_union(geoms)
    if gtype == "Feature":
        return shape(data["geometry"])
    if gtype == "GeometryCollection":
        geoms = [shape(g) for g in data.get("geometries", [])]
        return unary_union(geoms)
    return shape(data)


def dms_to_dd(deg: str, minute: str, sec: str, hemi: str) -> float:
    val = float(deg) + float(minute) / 60.0 + float(sec) / 3600.0
    if hemi.strip().upper() in ("LS", "S", "BB", "W"):
        val = -val
    return val


def parse_wpp_csv(csv_text: str) -> Polygon:
    coords = []
    for row in csv.reader(io.StringIO(csv_text)):
        if len(row) < 11:
            continue
        lat = dms_to_dd(row[3], row[4], row[5], row[6])
        lon = dms_to_dd(row[7], row[8], row[9], row[10])
        coords.append((lon, lat))
    if coords and coords[0] != coords[-1]:
        coords.append(coords[0])
    return Polygon(coords)


def main() -> None:
    print("Mengunduh arsip repositori jalesveva/jayamahe...")
    resp = requests.get(ZIP_URL, timeout=60)
    resp.raise_for_status()

    rows = []
    with zipfile.ZipFile(io.BytesIO(resp.content)) as zf:
        geojson_names = sorted(
            n
            for n in zf.namelist()
            if "/data/wpp/geojson/" in n.lower() and n.lower().endswith(".geojson")
        )
        if not geojson_names:
            raise RuntimeError("Folder data/wpp/geojson/ tidak ditemukan dalam arsip.")

        for name in geojson_names:
            short_name = Path(name).name
            wpp_code = short_name.replace("wppnri-", "").replace(".geojson", "")
            data = json.loads(zf.read(name).decode("utf-8"))
            geom = parse_geojson_geometry(data)
            if geom is None or geom.is_empty:
                csv_name = f"jayamahe-master/data/wpp/csv/wppnri-{wpp_code}.csv"
                if csv_name in zf.namelist():
                    geom = parse_wpp_csv(zf.read(csv_name).decode("utf-8"))
            if not geom.is_valid:
                geom = make_valid(geom)
            if geom.geom_type == "GeometryCollection":
                polys = [g for g in geom.geoms if g.geom_type in ("Polygon", "MultiPolygon")]
                if polys:
                    geom = unary_union(polys)
            rows.append(
                {
                    "wpp_code": f"WPP-NRI {wpp_code}",
                    "wpp_id": wpp_code,
                    "region_name": WPP_NAMES.get(wpp_code, "Wilayah Pengelolaan Perikanan RI"),
                    "geometry": geom,
                }
            )
            print(f"  - WPP-NRI {wpp_code}: {geom.geom_type} (valid={geom.is_valid}, empty={geom.is_empty})")

    gdf = gpd.GeoDataFrame(rows, crs="EPSG:4326")
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    gdf.to_file(OUT_PATH, driver="GeoJSON")
    size_kb = OUT_PATH.stat().st_size / 1024
    print(f"\nBerhasil! {len(gdf)} wilayah WPP-NRI tersimpan di {OUT_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
