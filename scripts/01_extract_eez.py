"""Filter Marine Regions World EEZ shapefile to Indonesia (MRGID 8492) GeoJSON."""

from pathlib import Path
import geopandas as gpd

BASE_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = BASE_DIR / "data" / "raw"
OUT_PATH = BASE_DIR / "data" / "processed" / "indonesia_eez.geojson"
BORDER_OUT_PATH = BASE_DIR / "data" / "processed" / "indonesia_outer_borders.geojson"
OUT_PATH.parent.mkdir(parents=True, exist_ok=True)


def extract_outer_borders() -> None:
    """Extract true outer international maritime border lines (excluding coastlines)."""
    boundary_shps = [
        p for p in RAW_DIR.rglob("*.shp") if "boundaries" in p.name.lower()
    ]
    if not boundary_shps:
        return
    print(f"Membaca garis batas maritim luar: {boundary_shps[0]} ...")
    bgdf = gpd.read_file(boundary_shps[0])
    indo_lines = bgdf[
        (bgdf.get("MRGID_SOV1") == 8492)
        | (bgdf.get("TERRITORY1") == "Indonesia")
        | (bgdf.get("TERRITORY2") == "Indonesia")
        | (bgdf.get("TERRITORY3") == "Indonesia")
    ].copy()
    if indo_lines.empty:
        return
    indo_lines = indo_lines.to_crs(epsg=4326)
    keep_cols = [
        c
        for c in ["LINE_ID", "LINE_NAME", "LINE_TYPE", "TERRITORY1", "TERRITORY2", "LENGTH_KM", "geometry"]
        if c in indo_lines.columns
    ]
    indo_lines = indo_lines[keep_cols]
    indo_lines.to_file(BORDER_OUT_PATH, driver="GeoJSON")
    size_kb = BORDER_OUT_PATH.stat().st_size / 1024
    print(
        f"Berhasil! {len(indo_lines)} segmen batas maritim luar tersimpan di {BORDER_OUT_PATH} ({size_kb:.1f} KB)"
    )


def main() -> None:
    # Utamakan eez_v12.shp (poligon area ZEE), hindari eez_boundaries_v12.shp (hanya garis batas)
    polygon_shps = [
        p for p in RAW_DIR.rglob("*.shp") if "boundaries" not in p.name.lower()
    ]
    shp_files = polygon_shps or list(RAW_DIR.rglob("*.shp"))
    if not shp_files:
        raise FileNotFoundError(
            f"File .shp tidak ditemukan di {RAW_DIR}. "
            "Ekstrak dulu World_EEZ_v12_20231025.zip ke folder data/raw/."
        )

    print(f"Membaca: {shp_files[0]} ...")
    gdf = gpd.read_file(shp_files[0])

    if "MRGID" in gdf.columns:
        indo_eez = gdf[gdf["MRGID"] == 8492].copy()
    else:
        indo_eez = gdf.iloc[0:0].copy()

    if indo_eez.empty and "SOVEREIGN1" in gdf.columns:
        indo_eez = gdf[
            gdf["SOVEREIGN1"].astype(str).str.contains("Indonesia", case=False, na=False)
        ].copy()

    if indo_eez.empty:
        raise ValueError("Data EEZ Indonesia (MRGID 8492) tidak ditemukan di shapefile.")

    indo_eez = indo_eez.to_crs(epsg=4326)
    # Sederhanakan geometri (~1 km) agar ringan saat dimuat di peta website
    indo_eez["geometry"] = indo_eez["geometry"].simplify(
        tolerance=0.01, preserve_topology=True
    )

    indo_eez.to_file(OUT_PATH, driver="GeoJSON")
    size_kb = OUT_PATH.stat().st_size / 1024
    print(f"Berhasil! Tersimpan di {OUT_PATH} ({size_kb:.1f} KB)")
    extract_outer_borders()


if __name__ == "__main__":
    main()
